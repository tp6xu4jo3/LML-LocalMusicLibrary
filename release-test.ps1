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
    # Only the files published on Releases carry the version: the installed LML.exe and the
    # Android/LML.apk that USB sync sends to phones keep their fixed names.
    Copy-Item Android/build/LML-Setup.exe "Android/build/LML-Setup-$version.exe" -Force
    Copy-Item Android/LML.apk "Android/build/LML-$version.apk" -Force
    Get-FileHash "Android/build/LML-Setup-$version.exe", "Android/build/LML-$version.apk"
} finally { Pop-Location }
