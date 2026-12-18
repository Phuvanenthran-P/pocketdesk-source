$ErrorActionPreference = 'Stop'

Write-Host 'Running automated tests...'
npm.cmd test
if ($LASTEXITCODE -ne 0) { throw "Automated tests failed with exit code $LASTEXITCODE." }

$webRoot = Join-Path $PSScriptRoot '..\apps\web-client'
Write-Host 'Linting and building web client...'
Push-Location $webRoot
try {
  npm.cmd run lint
  if ($LASTEXITCODE -ne 0) { throw "Web lint failed with exit code $LASTEXITCODE." }
  & (Join-Path $webRoot 'node_modules\.bin\tsc.cmd') -b (Join-Path $webRoot 'tsconfig.json') --pretty false
  if ($LASTEXITCODE -ne 0) { throw "TypeScript build failed with exit code $LASTEXITCODE." }
  & (Join-Path $webRoot 'node_modules\.bin\vite.cmd') build
  if ($LASTEXITCODE -ne 0) { throw "Vite build failed with exit code $LASTEXITCODE." }
} finally {
  Pop-Location
}
if (-not (Test-Path (Join-Path $webRoot 'dist\index.html'))) { throw 'Web build did not produce apps/web-client/dist/index.html' }

if (Get-Command dotnet -ErrorAction SilentlyContinue) {
  Write-Host 'Building native Windows input bridge...'
  npm.cmd run build:native
  if ($LASTEXITCODE -ne 0) { throw "Native bridge build failed with exit code $LASTEXITCODE." }
} else {
  Write-Warning 'dotnet is not installed; native bridge build was skipped.'
}

Write-Host 'Release verification passed.'
