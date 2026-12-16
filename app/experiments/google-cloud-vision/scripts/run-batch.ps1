$ErrorActionPreference = 'Stop'
$previousVisionKey = $env:GOOGLE_CLOUD_VISION_API_KEY
try {
    if ([string]::IsNullOrWhiteSpace($previousVisionKey)) {
        $visionKeyInput = Read-Host 'Cloud Vision API anahtarını yapıştır (gizli giriş)' -AsSecureString
        $env:GOOGLE_CLOUD_VISION_API_KEY = [System.Net.NetworkCredential]::new('', $visionKeyInput).Password
        Remove-Variable visionKeyInput
    }
    & node (Join-Path $PSScriptRoot 'recognize-batch.mjs')
    $batchExitCode = $LASTEXITCODE
} finally {
    $env:GOOGLE_CLOUD_VISION_API_KEY = $previousVisionKey
    Remove-Variable previousVisionKey
}
exit $batchExitCode
