param([Parameter(Mandatory=$true)][string]$File,[int]$Page=1)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$null=[Windows.Data.Pdf.PdfDocument,Windows.Data.Pdf,ContentType=WindowsRuntime]
$null=[Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
$null=[Windows.Data.Pdf.PdfPageRenderOptions,Windows.Data.Pdf,ContentType=WindowsRuntime]
$null=[Windows.Storage.Streams.DataReader,Windows.Storage.Streams,ContentType=WindowsRuntime]
$methods=[System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object {$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1}
$generic=$methods|Where-Object {$_.IsGenericMethod -and $_.GetGenericArguments().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1'}|Select-Object -First 1
$action=$methods|Where-Object {!$_.IsGenericMethod -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'}|Select-Object -First 1
function AwaitResult($op,[Type]$type){$t=$generic.MakeGenericMethod($type).Invoke($null,@($op));$t.GetAwaiter().GetResult()}
function AwaitAction($op){$t=$action.Invoke($null,@($op));$t.GetAwaiter().GetResult()}
$fileObj=AwaitResult ([Windows.Storage.StorageFile]::GetFileFromPathAsync($File)) ([Windows.Storage.StorageFile])
$doc=AwaitResult ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($fileObj)) ([Windows.Data.Pdf.PdfDocument])
if($Page -lt 1 -or $Page -gt $doc.PageCount){throw 'Page outside PDF'}
$p=$doc.GetPage([uint32]($Page-1))
$stream=New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
try{
 $opts=New-Object Windows.Data.Pdf.PdfPageRenderOptions
 $scale=[Math]::Min([double]2,[double]1400/[Math]::Max($p.Size.Width,$p.Size.Height))
 $opts.DestinationWidth=[uint32][Math]::Max(1,[Math]::Round($p.Size.Width*$scale))
 $opts.DestinationHeight=[uint32][Math]::Max(1,[Math]::Round($p.Size.Height*$scale))
 $null=AwaitAction ($p.RenderToStreamAsync($stream,$opts))
 if($stream.Size -gt 8000000){throw 'PDF preview too large'}
 $stream.Seek(0);$reader=New-Object Windows.Storage.Streams.DataReader($stream)
 $n=AwaitResult ($reader.LoadAsync([uint32]$stream.Size)) ([uint32])
 $bytes=New-Object byte[] $n;$reader.ReadBytes($bytes)
 @{page=$Page;pages=$doc.PageCount;data=[Convert]::ToBase64String($bytes)}|ConvertTo-Json -Compress
 $reader.Dispose()
}finally{$p.Dispose();$stream.Dispose()}
