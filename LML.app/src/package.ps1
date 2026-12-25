# Builds the installer, release/LML-Setup-<version>.exe, from LML.exe and Android/LML.apk.
$ErrorActionPreference='Stop'
Push-Location "$PSScriptRoot/../.."
try{
 $dir=Join-Path $PWD ('LML.app/build/'+[guid]::NewGuid().ToString('N'))
 $zip="$dir.zip"
 New-Item -ItemType Directory -Path "$dir/LML.app/ui","$dir/Music/Audio","$dir/Android" | Out-Null
 Copy-Item LML.exe $dir
 # Licence texts install beside LML.exe, as the third-party licences require.
 Copy-Item LICENSE,TERMS.md,THIRD_PARTY_LICENSES.md $dir
 Copy-Item licenses "$dir/licenses" -Recurse
 Copy-Item LML.app/*.dll,LML.app/src/WebView2-*.txt "$dir/LML.app"
 Copy-Item LML.app/src/LML.ico "$dir/LML.app/LML-2-7.ico"
 Copy-Item LML.app/ui/* "$dir/LML.app/ui"
 Copy-Item Android/LML.apk,Android/version.json "$dir/Android"
 $demo=Get-Content docs/sample/album.json -Raw|ConvertFrom-Json
 $tracks=foreach($t in $demo.tracks){
    $file="docs/sample/"+$t.file
    if((Get-FileHash -LiteralPath $file).Hash -ne $t.sha256){throw "Sample checksum failed"}
    Copy-Item -LiteralPath $file -Destination "$dir/Music/Audio"
    @{id=$t.id;title=$t.title;name=$t.title;file=$t.file;artist=$t.artist;seconds=$t.seconds;hash=$t.hash;sourceHash=$t.hash;videos=@($t.file.Split('.')[0])}
 }
 $i=0
 $entries=foreach($t in $tracks){@{trackId=$t.id;number=++$i}}
 $album=@{id='lml_preview';title=$demo.title;artist=$demo.artist;entries=$entries}
 @{version=1;tracks=$tracks;albums=@($album);playlists=@();artistCovers=@{};singles=@();modified=0}|ConvertTo-Json -Depth 8|Set-Content "$dir/Music/library.json" -Encoding utf8NoBOM
 Copy-Item docs/sample/album.json "$dir/Music/credits.json"
 [IO.Compression.ZipFile]::CreateFromDirectory($dir,$zip)
 $version=(Get-Item LML.exe).VersionInfo.ProductVersion
 New-Item -ItemType Directory release -Force | Out-Null
 & "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /win32icon:LML.app\src\LML.ico "/out:release\LML-Setup-$version.exe" /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "/resource:$zip,LML.zip" LML.app\src\Setup.cs LML.app\src\Version.cs
 if($LASTEXITCODE){throw 'Setup build failed'}
} finally {
 $dir,$zip | Where-Object {$_ -and (Test-Path -LiteralPath $_)} | Remove-Item -Recurse -Force
 Pop-Location
}
