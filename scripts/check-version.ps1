param([string]$Tag='')
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$v=(Get-Content "$root\src-tauri\tauri.conf.json" -Raw|ConvertFrom-Json).version
if($v -notmatch '^\d+\.\d+\.\d+$'){throw 'Invalid application version'}
$c=Get-Content "$root\src-tauri\Cargo.toml" -Raw
if($c -notmatch '(?m)^version\s*=\s*"([^"]+)"' -or $Matches[1] -ne $v){throw 'Cargo version mismatch'}
$lock=Get-Content "$root\src-tauri\Cargo.lock" -Raw
if($lock -notmatch '(?m)^name = "synera"\r?\nversion = "([^"]+)"' -or $Matches[1] -ne $v){throw 'Cargo.lock version mismatch'}
if($Tag -and $Tag -ne "v$v"){throw "Release tag $Tag does not match v$v"}
[IO.File]::WriteAllText("$root\src-tauri\runtime\version.json",('{"version":"'+$v+'"}'),[Text.UTF8Encoding]::new($false))
[IO.File]::WriteAllText("$root\renderer\version.js",("window.SYNERA_VERSION="+(ConvertTo-Json $v -Compress)+";"),[Text.UTF8Encoding]::new($false))
Write-Output "PASS version $v"