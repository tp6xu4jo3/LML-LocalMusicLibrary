param([string]$target)
$desktop=Join-Path $PSScriptRoot '../LML.app/ui'
$html=Get-Content "$desktop/index.html" -Raw
$logo=[regex]::Match($html,'<div class="brand".*?</div>').Value
if(!$logo){throw 'LML logo missing'}
New-Item -ItemType Directory -Force $target | Out-Null
Copy-Item "$PSScriptRoot/../Storage/catalog.sql" $target
Copy-Item "$desktop/variants.js","$desktop/shared.js","$desktop/lyrics.js","$desktop/download.js","$desktop/history.js","$desktop/licenses.js","$desktop/tour.js","$desktop/backups.js" $target
Copy-Item "$desktop/style.css" "$target/desktop.css"
Copy-Item "$PSScriptRoot/ui/*" $target
(Get-Content "$target/index.html" -Raw).Replace('<!--brand-->',$logo) | Set-Content "$target/index.html" -Encoding utf8NoBOM
Copy-Item "$desktop/mark.png" $target
