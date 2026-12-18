$ErrorActionPreference = 'Stop'

$desktopRoot = $PSScriptRoot
$projectRoot = (Resolve-Path (Join-Path $desktopRoot '..\..')).Path
$resourcesRoot = Join-Path $desktopRoot 'packaged-resources'
$resolvedResourcesRoot = [System.IO.Path]::GetFullPath($resourcesRoot)
if (-not $resolvedResourcesRoot.StartsWith([System.IO.Path]::GetFullPath($desktopRoot), [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "Refusing to prepare package outside desktop project: $resolvedResourcesRoot"
}
if (Test-Path -LiteralPath $resourcesRoot) { Remove-Item -LiteralPath $resourcesRoot -Recurse -Force }
New-Item -ItemType Directory -Path $resourcesRoot | Out-Null

if (-not $env:SIGNALING_URL -or -not $env:VIEWER_URL) {
  throw 'Set SIGNALING_URL (for example, https://your-service.onrender.com) and VIEWER_URL before building the installer.'
}

$env:VITE_SIGNALING_URL = $env:SIGNALING_URL
$env:VITE_VIEWER_URL = $env:VIEWER_URL
npm --prefix (Join-Path $projectRoot 'apps\web-client') run build
if ($LASTEXITCODE -ne 0) { throw 'Web client build failed.' }

$webDestination = Join-Path $resourcesRoot 'web-client\dist'
New-Item -ItemType Directory -Path $webDestination -Force | Out-Null
Copy-Item -Path (Join-Path $projectRoot 'apps\web-client\dist\*') -Destination $webDestination -Recurse -Force
New-Item -ItemType Directory -Path (Join-Path $resourcesRoot 'server') -Force | Out-Null
Copy-Item -Path (Join-Path $projectRoot 'server\src') -Destination (Join-Path $resourcesRoot 'server') -Recurse -Force
Copy-Item -Path (Join-Path $projectRoot 'shared') -Destination $resourcesRoot -Recurse -Force

$bridgeProject = Join-Path $projectRoot 'native\windows-input\RemoteInputBridge.csproj'
$bridgeDestination = Join-Path $resourcesRoot 'native\windows-input'
dotnet publish $bridgeProject --configuration Release --runtime win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o $bridgeDestination
if ($LASTEXITCODE -ne 0) { throw 'Self-contained Windows input bridge publish failed.' }

Write-Host "Prepared installer resources in $resourcesRoot"
