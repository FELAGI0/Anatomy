#!/usr/bin/env sh
# Бэкап базы правок терминов (том, смонтированный в /data сервиса api).
#
#   ./infra/backup.sh                                          # dev-стек
#   COMPOSE_FILE=docker-compose.prod.yml ./infra/backup.sh     # прод
set -eu

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml}"

CONTAINER=$(docker compose -f "$COMPOSE_FILE" ps -q api | head -n 1)
if [ -z "$CONTAINER" ]; then
  echo "сервис api не запущен в $COMPOSE_FILE"
  exit 1
fi

VOLUME=$(docker inspect "$CONTAINER" --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}')
if [ -z "$VOLUME" ]; then
  echo "у контейнера нет тома на /data"
  exit 1
fi

STAMP=$(date +%Y-%m-%d_%H%M)
OUT="api-backup-$STAMP.tgz"

docker run --rm -v "$VOLUME":/data:ro -v "$PWD":/backup alpine \
  tar czf "/backup/$OUT" -C /data .

echo "готово: $OUT (том $VOLUME)"
