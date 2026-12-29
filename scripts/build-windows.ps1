$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot
$tag=if($env:GITHUB_REF -like 'refs/tags/*'){$env:GITHUB_REF_NAME}else{''}
& "$PSScriptRoot\check-version.ps1" -Tag $tag
$ErrorActionPreference='Stop'
$runtime = Join-Path $root "src-tauri\runtime"
$node = (Get-Command node.exe -ErrorAction Stop).Source
Copy-Item $node (Join-Path $runtime "node.exe") -Force
Push-Location (Join-Path $root "src-tauri\muse-agent-engine")
try {
    cargo build --release --locked
    if ($LASTEXITCODE -ne 0) { throw "Agent engine build failed" }
} finally { Pop-Location }
Copy-Item (Join-Path $root "src-tauri\muse-agent-engine\target\release\synera-agent-engine.exe") (Join-Path $runtime "synera-agent-engine.exe") -Force
Push-Location $root
try {
    npm install --no-save @tauri-apps/cli@2.13.1
    if ($LASTEXITCODE -ne 0) { throw "Tauri CLI install failed" }
    npx tauri build
    if ($LASTEXITCODE -ne 0) { throw "Tauri bundle failed" }
} finally { Pop-Location }
Get-ChildItem (Join-Path $root "src-tauri\target\release\bundle\nsis") -Filter "*.exe" | Select-Object FullName, Length