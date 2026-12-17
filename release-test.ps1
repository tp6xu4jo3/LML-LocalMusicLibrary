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
    Get-FileHash Android/LML.apk, Android/build/LML-Setup.exe
} finally { Pop-Location }
