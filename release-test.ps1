#Requires -Version 7.3
# Build local desktop and Android packages from the same revision.
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
Push-Location $PSScriptRoot
try {
    & ./LML.app/src/usb.cmd
    & ./LML.app/src/build.ps1
    & ./Android/build.ps1
    $manifest = [xml](Get-Content Android/AndroidManifest.xml -Raw)
    $version = (Get-Item LML.exe).VersionInfo.ProductVersion
    if ($manifest.manifest.versionName -ne "v$version") { throw 'Version mismatch' }
    & ./LML.app/src/package.ps1
    # The files for Releases are in release/ and carry the version: the installed LML.exe and the
    # Android/LML.apk that USB sync sends to phones keep their fixed names.
    Get-FileHash "release/LML-Setup-$version.exe", "release/LML-$version.apk"
} finally { Pop-Location }
