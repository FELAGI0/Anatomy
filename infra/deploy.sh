# Обновление сайта на VPS.
#
#   ./infra/deploy.sh --first     # первый запуск: скопировать проект и поднять
#   ./infra/deploy.sh             # обновить: скопировать изменения и пересобрать
#
# Переменные окружения:
#   REMOTE   ssh-хост или user@host (по умолчанию vps)
#   APP_DIR  каталог на сервере (по умолчанию /opt/anatomi)
#   MODE     "sync" (копировать файлы, по умолчанию) или "git" (git pull на сервере)
#
# Требуется: ssh-доступ без пароля (ключ), docker и docker compose на сервере.
set -eu

REMOTE="${REMOTE:-vps}"
APP_DIR="${APP_DIR:-/opt/anatomi}"
MODE="${MODE:-sync}"
SITE="${SITE_ADDRESS:-:80}"

usage() {
  sed -n '2,14p' "$0"
  exit 1
}

remote() {
  ssh "$REMOTE" "$@"
}

if [ "${1:-}" = "--first" ]; then
  echo "== подготовка $REMOTE:$APP_DIR"
  remote "mkdir -p '$APP_DIR'"
elif [ -n "${1:-}" ]; then
  usage
fi

if [ "$MODE" = "git" ]; then
  echo "== git pull на сервере"
  remote "cd '$APP_DIR' && git fetch --all && git checkout main && git pull --ff-only"
else
  echo "== копирование файлов на сервер"
  # tar по ssh: не требует rsync и одинаково работает из Git Bash на Windows
  tar -czf - \
    --exclude='./node_modules' \
    --exclude='./apps/web/node_modules' \
    --exclude='./_assets' \
    --exclude='./.git' \
    --exclude='./api-backup-*.tgz' \
    . | remote "tar -xzf - -C '$APP_DIR'"
fi

echo "== переменные окружения"
remote "cd '$APP_DIR' && test -f .env.prod || printf 'SITE_ADDRESS=%s\nHTTP_PORT=80\nHTTPS_PORT=443\n' '$SITE' > .env.prod"

echo "== сборка и запуск"
remote "cd '$APP_DIR' && docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build"

echo "== проверка"
remote "cd '$APP_DIR' && docker compose -f docker-compose.prod.yml ps"
remote "curl -fsS http://127.0.0.1/api/health || echo 'api не ответил'"
