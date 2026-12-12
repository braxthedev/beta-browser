param([switch]$Retry)
$ErrorActionPreference = 'Stop'
$launcher = Join-Path $PSScriptRoot 'tools\launcher\run-browser.ps1'
if (-not (Test-Path -LiteralPath $launcher)) {
    Write-Error "Beta Browser setup launcher is missing: $launcher"
    exit 1
}
if ($Retry) { & $launcher -Retry }
else { & $launcher }
if ($null -ne $LASTEXITCODE) { exit $LASTEXITCODE }
