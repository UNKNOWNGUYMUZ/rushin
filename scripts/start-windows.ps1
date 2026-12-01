$ErrorActionPreference = 'Stop'

Set-Location (Resolve-Path "$PSScriptRoot\.." )

if (-not (Test-Path '.env')) {
  throw 'Создайте .env: скопируйте .env.example и задайте Yandex/production-переменные.'
}

$env:NODE_ENV = 'production'
if (-not $env:PORT) {
  $env:PORT = '3001'
}

npm run build
node --import tsx server/index.ts
