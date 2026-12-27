param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[A-Za-z0-9_-]+$')]
    [string] $RunId,
    [string] $Serial,
    [string] $Adb,
    [switch] $SkipBuild
)

$ErrorActionPreference = 'Stop'
$experimentRoot = Split-Path $PSScriptRoot
$appRoot = [IO.Path]::GetFullPath((Join-Path $experimentRoot '../..'))
$resultFolder = Join-Path $experimentRoot "results/$RunId"
$testPackage = 'expo.modules.labelocr.test'

function Invoke-Adb {
    param([string[]] $Arguments)
    $output = & $Adb @deviceArguments @Arguments
    if ($LASTEXITCODE -ne 0) { throw "adb failed: $($Arguments[0])" }
    return $output
}

if (-not $Adb) {
    $sdkPath = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android/Sdk' }
    $Adb = Join-Path $sdkPath 'platform-tools/adb.exe'
}
if (-not (Test-Path -LiteralPath $Adb)) { throw 'adb bulunamadı. -Adb ile yolunu verin.' }
if (Test-Path -LiteralPath $resultFolder) { throw 'Bu RunId için sonuç klasörü zaten var. Yeni bir RunId kullanın.' }
$deviceArguments = if ($Serial) { @('-s', $Serial) } else { @() }
if ((Invoke-Adb -Arguments @('get-state')) -ne 'device') { throw 'Yetkilendirilmiş bir Android telefon bağlayın.' }
if ((Invoke-Adb -Arguments @('shell', 'getprop', 'ro.kernel.qemu')) -contains '1') {
    throw 'Bu ölçüm gerçek telefon ister; emülatör sonucu telefon ölçümü olarak kaydedilmez.'
}
$deviceAbi = ((Invoke-Adb -Arguments @('shell', 'getprop', 'ro.product.cpu.abi')) -join '').Trim()
if ($deviceAbi -notin @('arm64-v8a', 'armeabi-v7a', 'x86_64', 'x86')) { throw 'Telefon işlemci mimarisi tanınamadı.' }

if (-not $SkipBuild) {
    Push-Location (Join-Path $appRoot 'android')
    try {
        & ./gradlew.bat ':label-ocr:assembleDebugAndroidTest' '--console=plain' "-PreactNativeArchitectures=$deviceAbi"
        if ($LASTEXITCODE -ne 0) { throw 'Ölçüm APK derlemesi başarısız.' }
    } finally { Pop-Location }
}
$apk = Join-Path $appRoot 'modules/label-ocr/android/build/outputs/apk/androidTest/debug/label-ocr-debug-androidTest.apk'
if (-not (Test-Path -LiteralPath $apk)) { throw "Ölçüm APK bulunamadı: $apk" }
Invoke-Adb -Arguments @('install', '-r', '-t', $apk)

# This is the library's test APK. The normal NutriScan application is not installed or opened here.
$instrumentation = Invoke-Adb -Arguments @(
    'shell', 'am', 'instrument', '-w', '-r', '-e', 'measure', 'true', '-e', 'runId', $RunId,
    '-e', 'class', 'expo.modules.labelocr.PhotoLoaderTest,expo.modules.labelocr.BatchReadingTest',
    "$testPackage/androidx.test.runner.AndroidJUnitRunner"
)
$instrumentation | Write-Output
if (($instrumentation -join "`n") -notmatch 'OK \(\d+ tests?\)') {
    throw 'Telefon testleri tamamlanmadı. Kısmi kayıtlar cihazda korunur; bu koşuyu tamamlanmış saymayın.'
}

New-Item -ItemType Directory -Path $resultFolder | Out-Null
$names = @('device.json', 'complete.json')
foreach ($number in 1..20) { $names += "resim_${number}_whole.json", "resim_${number}_tiled.json" }
foreach ($name in $names) {
    $rawText = (Invoke-Adb -Arguments @('exec-out', 'run-as', $testPackage, 'cat', "files/mlkit-measurement/$RunId/$name")) -join "`n"
    $record = $rawText | ConvertFrom-Json
    if ($name -like 'resim_*') {
        $originalPath = Join-Path $appRoot "experiments/resimler/$($record.file)"
        $expectedHash = (Get-FileHash -LiteralPath $originalPath -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($record.sha256 -ne $expectedHash) { throw "Fotoğraf özeti eşleşmiyor: $name" }
        if ($record.unreadDetectionAvailable -ne $false) { throw "Okuma kapsamı bilgisi eksik: $name" }
    }
    [IO.File]::WriteAllText((Join-Path $resultFolder $name), $rawText + "`n", [Text.UTF8Encoding]::new($false))
}
Write-Output "40 ham okuma ve cihaz bilgisi kaydedildi: $resultFolder"
Write-Output 'Bu kayıtlar doğruluk kararı değildir. Sonraki adım sabitlenmiş referansla ayıklama ve servis karşılaştırmasıdır.'
