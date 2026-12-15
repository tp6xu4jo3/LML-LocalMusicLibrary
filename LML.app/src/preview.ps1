$ui=Join-Path $PSScriptRoot '../ui'
$docs=Join-Path $PSScriptRoot '../../docs'
Copy-Item "$ui/*.js","$ui/style.css","$ui/mark.png" $docs -Force
$html=Get-Content "$ui/index.html" -Raw
$html.TrimEnd().Replace('<title>LML</title>','<title>LML Preview</title><link rel="icon" href="favicon.ico"><script src="preview.js"></script>') | Set-Content "$docs/index.html" -Encoding utf8NoBOM
