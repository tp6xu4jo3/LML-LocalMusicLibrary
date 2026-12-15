param([string]$dir)
$ErrorActionPreference='Stop'
$hashes=@{
 library='579B5FB480892B1ABC2B218C2089699D52759CC8D7BA256BF876453F0365FAEF'
 ffmpeg='0A87FFA6CF912B0FE76C1A99B9107F543EE2F247935FAE2C71F0822EB7BC5F49'
}
foreach($kind in $hashes.Keys){
 $file=Join-Path $PSScriptRoot "build/$kind.zip"
 if(!(Test-Path $file)){
  Invoke-WebRequest "https://repo.maven.apache.org/maven2/io/github/junkfood02/youtubedl-android/$kind/0.18.1/$kind-0.18.1.aar" -OutFile $file
 }
 if((Get-FileHash $file).Hash -ne $hashes[$kind]){throw "Invalid $kind archive"}
 $archive=[IO.Compression.ZipFile]::OpenRead($file)
 try{
  foreach($entry in $archive.Entries){
   if($entry.FullName -match '^jni/(arm64-v8a|armeabi-v7a|x86_64|x86)/(libpython|libqjs|libffmpeg)\.so$'){
    $folder=Join-Path $dir "lib/$($Matches[1])"
    New-Item -ItemType Directory -Force $folder | Out-Null
    [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,(Join-Path $folder $entry.Name))
   }
  }
 }finally{$archive.Dispose()}
}
