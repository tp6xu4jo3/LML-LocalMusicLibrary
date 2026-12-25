#Requires -Version 7.3
param([switch]$NewSigningKey)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
$PSNativeCommandUseErrorActionPreference=$true
$tools='toolchain/sdk/android-14'
$api='toolchain/sdk/android-35/android.jar'
$dir=Join-Path $PSScriptRoot ('build/'+[guid]::NewGuid().ToString('N'))
try {
    New-Item -ItemType Directory "$dir/classes" | Out-Null
    & "$PSScriptRoot/share.ps1" "$dir/assets"
    & "$tools/aapt2.exe" compile --dir res -o "$dir/res.zip"
    & "$tools/aapt2.exe" link -A "$dir/assets" -I $api --manifest AndroidManifest.xml -o "$dir/base.apk" "$dir/res.zip"
    javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$tools/core-lambda-stubs.jar;$api" -d "$dir/classes" (Get-ChildItem src/*.java).FullName
    jar cf "$dir/java.jar" -C "$dir/classes" .
    java -cp "$tools/lib/d8.jar" com.android.tools.r8.D8 --lib $api --min-api 30 --output $dir "$dir/java.jar"
    & "$PSScriptRoot/runtime.ps1" $dir
    jar uf "$dir/base.apk" -C $dir classes.dex -C $dir lib
    & "$tools/zipalign.exe" -f 4 "$dir/base.apk" "$dir/aligned.apk"
    $ks='signing/lml.p12'
    if(!(Test-Path $ks)){
     if((Test-Path 'LML.apk') -and !$NewSigningKey){throw 'Restore signing key before updating'}
     New-Item -ItemType Directory signing -Force | Out-Null
     $env:LML_PASS=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
     ConvertFrom-SecureString (ConvertTo-SecureString $env:LML_PASS -AsPlainText -Force) | Set-Content signing/key.dpapi
     keytool -genkeypair -alias lml -keystore $ks -storepass:env LML_PASS -keyalg RSA -keysize 3072 -validity 18000 -dname 'CN=Local Music Library'
    }
     $env:LML_PASS=[Net.NetworkCredential]::new('',(Get-Content signing/key.dpapi | ConvertTo-SecureString)).Password
     java -jar "$tools/lib/apksigner.jar" sign --ks $ks --ks-pass env:LML_PASS --out "$dir/LML.apk" "$dir/aligned.apk"
     java -jar "$tools/lib/apksigner.jar" verify --verbose "$dir/LML.apk"
     # Never replace the installer with a package missing its code, resources or runtime.
     $apk=[IO.Compression.ZipFile]::OpenRead("$dir/LML.apk")
     try{
      $names=$apk.Entries.FullName
      foreach($need in 'classes.dex','resources.arsc','AndroidManifest.xml','assets/index.html','assets/catalog.sql','lib/arm64-v8a/libpython.so'){
       if($names -notcontains $need){throw "APK missing $need"}
      }
     }finally{$apk.Dispose()}
     # LML.apk is what the desktop's USB update sends to phones; the other one is for the release.
     $about=([xml](Get-Content AndroidManifest.xml -Raw)).manifest
     Copy-Item "$dir/LML.apk" LML.apk -Force
     New-Item -ItemType Directory ../release -Force | Out-Null
     Copy-Item "$dir/LML.apk" "../release/LML-$($about.versionName.TrimStart('v')).apk" -Force
     @{code=[int]$about.versionCode} | ConvertTo-Json | Set-Content version.json
} finally {
    Remove-Item Env:LML_PASS -ErrorAction SilentlyContinue
    Pop-Location
    $root=Join-Path $PSScriptRoot 'build'
    if ((Test-Path -LiteralPath $dir) -and !(Get-Item -LiteralPath $root).LinkType -and
        !(Get-Item -LiteralPath $dir).LinkType -and (Split-Path (Resolve-Path -LiteralPath $dir).Path) -eq $root -and
        (Split-Path $dir -Leaf) -match '^[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $dir -Recurse -Force
    }
}
