$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
Add-Type -AssemblyName PresentationCore,WindowsBase
$fx=Join-Path $env:windir 'Microsoft.NET\Framework64\v4.0.30319'
$out=Join-Path (Resolve-Path '../../..').Path '重置VTSuite管理员密码.exe'
$vis=[Windows.Media.DrawingVisual]::new()
$dc=$vis.RenderOpen()
$bg=[Windows.Media.LinearGradientBrush]::new([Windows.Media.Color]::FromRgb(66,144,255),[Windows.Media.Color]::FromRgb(24,73,205),65)
$white=[Windows.Media.Brushes]::White
$blue=[Windows.Media.SolidColorBrush]::new([Windows.Media.Color]::FromRgb(36,94,218))
$dc.DrawRoundedRectangle($bg,$null,[Windows.Rect]::new(1,1,62,62),15,15)
$dc.DrawGeometry($null,[Windows.Media.Pen]::new($white,4.5),[Windows.Media.Geometry]::Parse('M22,30 L22,24 A10,10 0 1 1 42,24 L42,30'))
$dc.DrawRoundedRectangle($white,$null,[Windows.Rect]::new(15,26,34,25),6,6)
$dc.DrawEllipse($blue,$null,[Windows.Point]::new(32,36),4,4)
$dc.DrawRoundedRectangle($blue,$null,[Windows.Rect]::new(30,36,4,9),2,2)
$dc.Close()
$sizes=16,20,24,32,40,48,64,96,128,256
$frames=@()
foreach($s in $sizes){
 $bmp=[Windows.Media.Imaging.RenderTargetBitmap]::new($s,$s,$s*1.5,$s*1.5,[Windows.Media.PixelFormats]::Pbgra32)
 $bmp.Render($vis)
 $encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new()
 $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bmp))
 $buf=[IO.MemoryStream]::new()
 $encoder.Save($buf)
 $frames+=,($buf.ToArray())
 $buf.Dispose()
}
$ico=Join-Path $PSScriptRoot 'Lock.ico'
$w=[IO.BinaryWriter]::new([IO.File]::Create($ico))
try{
 $w.Write([uint16]0);$w.Write([uint16]1);$w.Write([uint16]$sizes.Length)
 $offset=6+16*$sizes.Length
 for($i=0;$i -lt $sizes.Length;$i++){
  $n=[byte]($sizes[$i]%256)
  $w.Write($n);$w.Write($n);$w.Write([uint16]0)
  $w.Write([uint16]1);$w.Write([uint16]32)
  $w.Write([int]$frames[$i].Length);$w.Write([int]$offset)
  $offset+=$frames[$i].Length
 }
 foreach($frame in $frames){$w.Write([byte[]]$frame)}
}finally{$w.Dispose()}
& "$fx\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/out:$out" /win32icon:Lock.ico /resource:Window.xaml,Window.xaml /resource:Lock.ico,Lock.ico "/reference:$fx\WPF\WindowsBase.dll" "/reference:$fx\WPF\PresentationFramework.dll" "/reference:$fx\WPF\PresentationCore.dll" "/reference:$fx\System.Xaml.dll" "/reference:$fx\System.Web.Extensions.dll" Recovery.cs
if($LASTEXITCODE){throw 'Build failed'}
Get-Item -LiteralPath $out | Select-Object FullName,Length
