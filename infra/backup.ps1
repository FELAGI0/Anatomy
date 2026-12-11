# Бэкап базы правок терминов (Windows).
#   .\infra\backup.ps1
#   .\infra\backup.ps1 -ComposeFile docker-compose.prod.yml
param(
  [string]$ComposeFile = 'docker-compose.yml'
)

$ErrorActionPreference = 'Stop'

$container = (docker compose -f $ComposeFile ps -q api | Select-Object -First 1)
if (-not $container) {
  Write-Error "сервис api не запущен в $ComposeFile"
}

$mounts = docker inspect $container --format '{{json .Mounts}}' | ConvertFrom-Json
$volume = ($mounts | Where-Object { $_.Destination -eq '/data' } | Select-Object -First 1).Name
if (-not $volume) {
  Write-Error "у контейнера нет тома на /data"
}

$stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
$out = "api-backup-$stamp.tgz"

docker run --rm -v "${volume}:/data:ro" -v "${PWD}:/backup" alpine tar czf "/backup/$out" -C /data .

Write-Output "готово: $out (том $volume)"
