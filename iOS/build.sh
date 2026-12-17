#!/bin/bash
set -eo pipefail
export RUNNER_TEMP="$(mktemp -d)"
curl --retry 3 -fLsS https://github.com/yonaskolb/XcodeGen/releases/download/2.49.0/xcodegen.zip -o "$RUNNER_TEMP/xcodegen.zip"
echo "ae5598b33a19ad1e23e775d6648f97375c3529c970905f489358a21055b65e53  $RUNNER_TEMP/xcodegen.zip" | shasum -a 256 -c -
ditto -x -k "$RUNNER_TEMP/xcodegen.zip" "$RUNNER_TEMP"
python3 prepare.py
curl --retry 3 -fLsS https://github.com/beeware/Python-Apple-support/releases/download/3.13-b19/Python-3.13-iOS-support.b19.tar.gz -o "$RUNNER_TEMP/python.tgz"
echo "f1d27dc103e12726381d23e564dca490ebd5ded1ef3d207dce8cdd2deff1dbb7  $RUNNER_TEMP/python.tgz" | shasum -a 256 -c -
tar -xzf "$RUNNER_TEMP/python.tgz"
curl -fLsS --retry 3 https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.12/yt-dlp -o "$RUNNER_TEMP/yt.zip"
echo "64dc23fcd1838b1c085d20b4e60c63add7d8847f93348f58f28dc91ddf9a07cf  $RUNNER_TEMP/yt.zip" | shasum -a 256 -c -
python3 -m zipfile -e "$RUNNER_TEMP/yt.zip" packages
curl -fLsS --retry 3 https://files.pythonhosted.org/packages/6d/39/5eec3296860b94ac20bb8ed807725b88f6adfab3f343df592afd975f5f86/certifi-2026.11.20-py3-none-any.whl -o "$RUNNER_TEMP/ca.whl"
echo "7422df25243767b9877031a2248cb14d09ddac9beee846f4cef3d5c9191d488f  $RUNNER_TEMP/ca.whl" | shasum -a 256 -c -
python3 -m zipfile -e "$RUNNER_TEMP/ca.whl" packages
cp downloader.py packages/
mkdir -p Web/sample
cp ../docs/sample/album.json Web/sample/
# Pinned wheels for Intel and Apple silicon build hosts.
echo 'imageio-ffmpeg==0.6.0 --hash=sha256:9d2baaf867088508d4a3458e61eeb30e945c4ad8016025545f66c4b5aaef0a61 --hash=sha256:b1ae3173414b5fc5f538a726c4e48ea97edc0d2cdc11f103afee655c463fa742' > "$RUNNER_TEMP/encoder.txt"
python3 -m pip install --target "$RUNNER_TEMP/encoder" --only-binary=:all: --no-deps --require-hashes -r "$RUNNER_TEMP/encoder.txt"
encoder=$(find "$RUNNER_TEMP/encoder" -type f -name 'ffmpeg-macos*' | head -1)
chmod +x "$encoder"
for song in ../docs/sample/*.opus; do
  "$encoder" -nostdin -loglevel error -y -i "$song" -vn -c:a aac -b:a 160k "Web/sample/$(basename "$song" .opus).m4a"
done
sips -z 120 120 ../Android/res/drawable/symbol.png --out LMLIcon@2x.png
sips -z 180 180 ../Android/res/drawable/symbol.png --out LMLIcon@3x.png
"$RUNNER_TEMP/xcodegen/bin/xcodegen" generate
xcodebuild -quiet -project LML.xcodeproj -scheme LML -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath build CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
mkdir -p Payload
ditto build/Build/Products/Release-iphoneos/LML.app Payload/LML.app
test -f Payload/LML.app/python/lib/python3.13/yt_dlp/__init__.py
test -f Payload/LML.app/Frameworks/Python.framework/Python
test -f Payload/LML.app/Web/catalog.sql
test -f Payload/LML.app/Frameworks/_ssl.framework/_ssl || { find Payload/LML.app -iname "*ssl*"; exit 1; }
plutil -lint Payload/LML.app/Info.plist
ditto -c -k --keepParent Payload LML.ipa
