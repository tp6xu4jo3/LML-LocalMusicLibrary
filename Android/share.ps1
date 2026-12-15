param([string]$target)
$desktop=Join-Path $PSScriptRoot '../LML.app/ui'
$html=Get-Content "$desktop/index.html" -Raw
$logo=[regex]::Match($html,'<div class="brand".*?</div>').Value
if(!$logo){throw 'LML logo missing'}
New-Item -ItemType Directory -Force $target | Out-Null
Copy-Item "$desktop/shared.js" $target
Copy-Item "$desktop/style.css" "$target/desktop.css"
Copy-Item "$PSScriptRoot/ui/*" $target
(Get-Content "$target/index.html" -Raw).Replace('<!--brand-->',$logo) | Set-Content "$target/index.html" -Encoding utf8NoBOM
# Center the desktop mark inside the Android adaptive icon safe area.
$paths=foreach($p in [regex]::Matches($logo,'<polygon points="([^"]+)"')){
 'M'+$p.Groups[1].Value.Replace(' ','L')+'Z'
}
if($paths.Count -ne 3){throw 'Unexpected LML mark geometry'}
@"
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="600" android:viewportHeight="600">
 <group android:translateX="120" android:translateY="220">
  <path android:fillColor="#88ecde" android:pathData="$($paths -join ' ')"/>
 </group>
</vector>
"@ | Set-Content "$PSScriptRoot/res/drawable/symbol.xml" -Encoding utf8NoBOM
