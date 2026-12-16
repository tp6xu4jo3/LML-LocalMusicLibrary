#!/bin/bash
set -eo pipefail
export RUNNER_TEMP="$(mktemp -d)"
export HOMEBREW_NO_AUTO_UPDATE=1
command -v xcodegen || brew install xcodegen
python3 prepare.py
curl --retry 3 -fLsS https://github.com/beeware/Python-Apple-support/releases/download/3.13-b19/Python-3.13-iOS-support.b19.tar.gz -o "$RUNNER_TEMP/python.tgz"
echo "f1d27dc103e12726381d23e564dca490ebd5ded1ef3d207dce8cdd2deff1dbb7  $RUNNER_TEMP/python.tgz" | shasum -a 256 -c -
tar -xzf "$RUNNER_TEMP/python.tgz"
curl -fLsS --retry 3 https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.12/yt-dlp -o "$RUNNER_TEMP/yt.zip"
echo "64dc23fcd1838b1c085d20b4e60c63add7d8847f93348f58f28dc91ddf9a07cf  $RUNNER_TEMP/yt.zip" | shasum -a 256 -c -
python3 -m zipfile -e "$RUNNER_TEMP/yt.zip" packages
cp downloader.py packages/
xcodegen generate
xcodebuild -quiet -project LML.xcodeproj -scheme LML -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath build CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
mkdir -p Payload
ditto build/Build/Products/Release-iphoneos/LML.app Payload/LML.app
test -f Payload/LML.app/python/lib/python3.13/yt_dlp/__init__.py
test -f Payload/LML.app/Frameworks/Python.framework/Python
test -f Payload/LML.app/Web/catalog.sql
test -f Payload/LML.app/Frameworks/_ssl.framework/_ssl || { find Payload/LML.app -iname "*ssl*"; exit 1; }
plutil -lint Payload/LML.app/Info.plist
ditto -c -k --keepParent Payload LML.ipa
