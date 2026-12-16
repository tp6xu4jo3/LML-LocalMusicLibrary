# Run from an existing Windows clone with the original Android signing key and toolchain.
# pwsh -File .\release-test.ps1          # build only
# pwsh -File .\release-test.ps1 -Publish # build and publish GitHub prerelease
param([switch]$Publish)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
Push-Location $PSScriptRoot
try {
    $repo = 'tp6xu4jo3/LML-LocalMusicLibrary'
    $tag = 'v2.1.0-beta.1'
    $branch = (git branch --show-current).Trim()
    if ($branch -ne 'feature/v2.1') { throw 'Check out feature/v2.1 before building.' }
    if (git status --porcelain) { throw 'Working tree must be clean. Use a dedicated checkout; do not discard your changes.' }
    $head = (git rev-parse HEAD).Trim()
    if ($Publish) {
        Get-Command gh -ErrorAction Stop | Out-Null
        gh auth status
        $remote = (git ls-remote "https://github.com/$repo.git" refs/heads/feature/v2.1).Split()[0]
        if ($head -ne $remote) { throw 'Local HEAD does not match the remote development branch.' }
    }
    foreach ($file in @('Android/signing/lml.p12','Android/signing/key.dpapi','Android/toolchain/sdk/android-14/lib/apksigner.jar','Android/toolchain/sdk/android-35/android.jar','Android/LML.apk')) {
        if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing $file. Restore the original signing key and SDK; do not generate a new key." }
    }
    $signer = 'Android/toolchain/sdk/android-14/lib/apksigner.jar'
    function Get-SignerDigest([string]$apk) {
        $output = java -jar $signer verify --print-certs $apk | Out-String
        $m = [regex]::Match($output, '(?im)^Signer #1 certificate SHA-256 digest:\s*([a-f0-9]{64})\s*$')
        if (!$m.Success) { throw "Cannot verify signing certificate: $apk" }
        return $m.Groups[1].Value.ToLowerInvariant()
    }
    $originalSigner = Get-SignerDigest 'Android/LML.apk'
    & './LML.app/src/build.ps1'
    & './Android/build.ps1'
    if ((Get-SignerDigest 'Android/LML.apk') -ne $originalSigner) { throw 'APK certificate mismatch. Do not publish or install.' }
    if ((Get-Content 'Android/version.json' -Raw | ConvertFrom-Json).code -ne 9) { throw 'Unexpected Android version.' }
    & './LML.app/src/package.ps1'
    $setup = 'Android/build/LML-Setup.exe'
    if (!(Test-Path $setup -PathType Leaf)) { throw 'Setup executable missing.' }
    $out = Join-Path $PWD 'Android/build/v2.1.0-beta.1'
    New-Item -ItemType Directory -Force $out | Out-Null
    Copy-Item $setup "$out/LML-Setup.exe" -Force
    Copy-Item 'Android/LML.apk' "$out/LML.apk" -Force
    $notes = @'
Early testing build of LML v2.1.0, based on the development branch.
Back up the entire Music library on both devices before testing.
USB sync and deletion require real-device regression testing.
SQLite migration, independent lyric files, and iOS are not included.
Do not use this build as a production update; stable v2.0.1 remains latest.
'@
    $notes | Set-Content "$out/RELEASE-NOTES.txt" -Encoding utf8NoBOM
    Get-FileHash "$out/LML-Setup.exe","$out/LML.apk" -Algorithm SHA256 | ForEach-Object {
        "$($_.Hash.ToLowerInvariant())  $(Split-Path $_.Path -Leaf)"
    } | Set-Content "$out/SHA256SUMS.txt" -Encoding utf8NoBOM
    if ($Publish) {
        gh release create $tag "$out/LML-Setup.exe" "$out/LML.apk" "$out/SHA256SUMS.txt" --repo $repo --target $head --title 'LML v2.1.0-beta.1 (Test)' --prerelease --latest=false --notes-file "$out/RELEASE-NOTES.txt"
    }
    Write-Host "Test binaries: $out"
} finally {
    Pop-Location
}
