# Installs @earendil-works/pi-coding-agent locally in routed-harness/node_modules
# and configures an isolated PI_CODING_AGENT_DIR (.pi-isolated) without touching ~/.pi.
$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$IsolatedDir = Join-Path $RepoRoot ".pi-isolated"

Write-Host "1. Installing local isolated dependencies in $RepoRoot..."
npm.cmd --prefix $RepoRoot install --ignore-scripts

Write-Host "2. Creating isolated Pi agent dir at $IsolatedDir..."
New-Item -ItemType Directory -Force -Path (Join-Path $IsolatedDir "extensions") | Out-Null

$env:PI_CODING_AGENT_DIR = $IsolatedDir
Write-Host "3. Verifying isolated Pi CLI..."
& (Join-Path $RepoRoot "node_modules\.bin\pi.cmd") --version

Write-Host ""
Write-Host "Done! To run Pi with the Copperline router in this isolated environment:"
Write-Host "  `$env:PI_CODING_AGENT_DIR = `"$IsolatedDir`""
Write-Host "  `$env:OPENROUTER_API_KEY = `"<your-key>`""
Write-Host "  .\node_modules\.bin\pi.cmd --extension .\src\index.ts --provider openrouter --model google/gemini-2.5-flash --print `"Your prompt`""
