$ErrorActionPreference='Stop'
if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) { throw 'Install the .NET SDK before building the native bridge.' }
dotnet build (Join-Path $PSScriptRoot 'RemoteInputBridge.csproj')
