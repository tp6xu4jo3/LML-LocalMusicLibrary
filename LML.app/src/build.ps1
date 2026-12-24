#Requires -Version 7.3
$ErrorActionPreference='Stop'
Push-Location "$PSScriptRoot\..\.."
try {
Add-Type -AssemblyName System.Drawing
# Each grid step is square. The two chevrons repeat at a pitch of 132,
# leaving (132 - 96) / sqrt(2) between every pair of facing edges.
$header=Get-Content 'LML.app/ui/index.html' -Raw
$tiles=foreach($offset in 0,132){
 $pairs=foreach($pair in '0,112 112,0 160,48 96,112 144,160 48,160'.Split(' ')){
  $x,$y=$pair.Split(',')
  '{0},{1}' -f ([int]$x+$offset),$y
 }
 '<polygon points="'+($pairs -join ' ')+'"/>'
}
$tiles+='<polygon points="264,112 312,64 360,112 312,160"/>'
$symbol='<svg class="symbol" viewBox="0 0 360 160" fill="currentColor" aria-hidden="true">'+($tiles -join '')+'</svg>'
$mark=[xml]$symbol
$ink=[Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Point]::new(28,48),[Drawing.Point]::new(213,200),[Drawing.Color]::Aqua,[Drawing.Color]::Blue)
$blend=[Drawing.Drawing2D.ColorBlend]::new(5)
$blend.Colors=[Drawing.Color[]]@('#4651c4','#37a9d3','#74ffdf','#40c5d7','#a892ff'|ForEach-Object{[Drawing.ColorTranslator]::FromHtml($_)})
$blend.Positions=[single[]]@(0,.24,.54,.77,1)
$ink.InterpolationColors=$blend
function Draw-Mark($g){
 $mask=[Drawing.Drawing2D.GraphicsPath]::new()
 foreach($shape in $mark.svg.polygon){
  $poly=foreach($pair in $shape.points.Split(' ')){$x,$y=$pair.Split(','); [Drawing.PointF]::new((20+0.6*[double]$x),(80+0.6*[double]$y))}
  $mask.AddPolygon([Drawing.PointF[]]$poly)
 }
 $g.FillPath($ink,$mask)
 $g.SetClip($mask)
 $pen=[Drawing.Pen]::new([Drawing.Color]::FromArgb(152,5,21,44),1.6)
 for($i=-10;$i -le 33;$i++){
  $y=62+$i*4.65
  $g.DrawBezier($pen,5,$y,80,($y-42+$i*4),165,($y+70-$i*5),256,($y-10))
 }
 $pen.Dispose();$mask.Dispose();$g.ResetClip()
}
$front=[Drawing.Bitmap]::new(1200,1200)
$ctx=[Drawing.Graphics]::FromImage($front)
$ctx.SmoothingMode='AntiAlias'
$ctx.TranslateTransform(173,173)
$ctx.ScaleTransform(3.33333,3.33333)
Draw-Mark $ctx
$front.Save("$PWD\Android\res\drawable\symbol.png",[Drawing.Imaging.ImageFormat]::Png)
$ctx.Dispose();$front.Dispose()
# iPhone icon: the desktop icon's black square and mark size, opaque, without corners (iOS rounds them).
$phone=[Drawing.Bitmap]::new(1024,1024,[Drawing.Imaging.PixelFormat]::Format24bppRgb)
$ctx=[Drawing.Graphics]::FromImage($phone)
$ctx.SmoothingMode='AntiAlias'
$ctx.Clear([Drawing.Color]::Black)
$ctx.ScaleTransform(4,4)
Draw-Mark $ctx
$phone.Save("$PWD\iOS\icon.png",[Drawing.Imaging.ImageFormat]::Png)
$ctx.Dispose();$phone.Dispose()
$logo=[Drawing.Bitmap]::new(1080,480)
$ctx=[Drawing.Graphics]::FromImage($logo)
$ctx.SmoothingMode='AntiAlias'
$ctx.TranslateTransform(-100,-400)
$ctx.ScaleTransform(5,5)
Draw-Mark $ctx
$logo.Save("$PWD\LML.app\ui\mark.png",[Drawing.Imaging.ImageFormat]::Png)
$ctx.Dispose();$logo.Dispose()
$sizes=16,20,24,32,40,48,64,96,128,256
$images=foreach($size in $sizes){
$b=[Drawing.Bitmap]::new($size*4,$size*4)
$g=[Drawing.Graphics]::FromImage($b)
$g.SmoothingMode='AntiAlias'
$g.ScaleTransform($size/64.0,$size/64.0)
$bg=[Drawing.Drawing2D.GraphicsPath]::new()
foreach($a in @(@(0,0,180),@(152,0,270),@(152,152,0),@(0,152,90))){$bg.AddArc($a[0],$a[1],104,104,$a[2],90)}
$bg.CloseFigure()
$g.FillPath([Drawing.Brushes]::Black,$bg)
Draw-Mark $g
$ms=[IO.MemoryStream]::new()
$small=[Drawing.Bitmap]::new($size,$size)
$sg=[Drawing.Graphics]::FromImage($small)
$sg.InterpolationMode='HighQualityBicubic'
$sg.PixelOffsetMode='HighQuality'
$sg.DrawImage($b,0,0,$size,$size)
$small.Save($ms,[Drawing.Imaging.ImageFormat]::Png)
[pscustomobject]@{size=$size;bytes=$ms.ToArray()}
$sg.Dispose();$small.Dispose();$ms.Dispose();$g.Dispose();$b.Dispose()
}
$ink.Dispose()
$w=[IO.BinaryWriter]::new([IO.File]::Create("$PSScriptRoot\LML.ico"))
$w.Write([byte[]](0,0,1,0,$sizes.Count,0))
$offset=6+16*$sizes.Count
foreach($img in $images){
 $n=$img.size%256
 $w.Write([byte[]]($n,$n,0,0,1,0,32,0))
 $w.Write([int]$img.bytes.Length)
 $w.Write([int]$offset)
 $offset+=$img.bytes.Length
}
foreach($img in $images){$w.Write($img.bytes)}
$w.Close()
$version=[regex]::Match((Get-Content 'LML.app/ui/history.js' -Raw),"\[\s*'(\d+\.\d+\.\d+)',").Groups[1].Value
if(!$version){throw 'Missing release number'}
@"
[assembly:System.Reflection.AssemblyFileVersion("$version.0")]
[assembly:System.Reflection.AssemblyInformationalVersion("$version")]
[assembly:System.Reflection.AssemblyProduct("Local Music Library")]
"@ | Set-Content 'LML.app/src/Version.cs' -Encoding utf8NoBOM
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /win32icon:LML.app\src\LML.ico /out:LML.new.exe /resource:Storage\catalog.sql,catalog.sql /resource:Storage\read.sql,read.sql /resource:Storage\write.sql,write.sql LML.app\src\Catalog.cs /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:Microsoft.VisualBasic.dll /r:System.Web.Extensions.dll /r:LML.app\Microsoft.Web.WebView2.Core.dll /r:LML.app\Microsoft.Web.WebView2.WinForms.dll LML.app\src\LML.cs LML.app\src\Tools.cs LML.app\src\Library.cs LML.app\src\Sync.cs LML.app\src\Music.cs LML.app\src\Backup.cs LML.app\src\Version.cs
if($LASTEXITCODE){throw "LML build failed"}
if(Test-Path LML.exe){
 [IO.File]::Replace("$PWD\LML.new.exe","$PWD\LML.exe",[NullString]::Value)
}else{Rename-Item LML.new.exe LML.exe}
Copy-Item LML.app/src/LML.ico docs/favicon.ico -Force
# The About page's licence tab comes from LICENSE, THIRD_PARTY_LICENSES.md and licenses/.
& python -I "$PSScriptRoot/licenses.py"
if($LASTEXITCODE){throw 'licenses.js generation failed'}
& "$PSScriptRoot/preview.ps1"
} finally { Pop-Location }
