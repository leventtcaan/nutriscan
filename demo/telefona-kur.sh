#!/bin/zsh
# Uygulamayı kabloyla bağlı iPhone'a kurar. İlk seferde imza için Xcode'da bir adım gerekir (demo/README.md).
cd "${0:A:h}/../app" || exit 1
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8          # CocoaPods UTF-8 olmayan kabukta durur
PORT="${1:-8000}"
AD="$(scutil --get LocalHostName | tr '[:upper:]' '[:lower:]').local"
BOS=$(df -g . | awk 'END{print $4}')
[ "$BOS" -ge 5 ] || { echo "Diskte $BOS GB boş yer var, derleme için en az 5 GB gerekiyor."; exit 1; }
xcrun devicectl list devices 2>/dev/null | grep -qE "connected|available \(paired\)" || { echo "iPhone görünmüyor. Kabloyla bağlayın, kilidini açın, 'Bu bilgisayara güven' deyin."; exit 1; }
[ -d node_modules ] || npm ci || exit 1
[ -d ios ] || npx expo prebuild -p ios || exit 1
if ! grep -q "DEVELOPMENT_TEAM" ios/NutriScan.xcodeproj/project.pbxproj; then
  echo "İmza seçilmemiş. Açılan Xcode'da NutriScan → Signing & Capabilities → Team: kendi adınız. Sonra bu komutu yeniden çalıştırın."
  open ios/NutriScan.xcworkspace; exit 1
fi
echo "Uygulama servisi şu adreste arayacak: http://$AD:$PORT"
EXPO_PUBLIC_API_URL="http://$AD:$PORT" EXPO_PUBLIC_TEST_RULES=1 npx expo run:ios --device --configuration Release
