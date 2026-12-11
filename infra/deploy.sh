# Обновление сайта на VPS одной командой.
#
#   ./infra/deploy.sh            # обновить код и пересобрать
#   ./infra/deploy.sh --first    # первый запуск (создать .env.prod)
#
# Требуется: SSH-доступ к серверу, git-репозиторий, Docker и Docker Compose на сервере.
set -euo pipefail

REMOTE="${REMOTE:-vps}"
APP_DIR="${APP_DIR:-/opt/anatomi}"
BRANCH="${BRANCH:-main}"

usage() {
  sed -n '2,9p' "$0"
  exit 1
}

main() {
  case "${1:-}" in
    --first)
      echo "== первый запуск в $REMOTE:$APP_DIR"
      ssh "$REMOTE" "mkdir -p $APP_DIR && cd $APP_DIR && \
        [ -d .git ] || git clone $(git config --get remote.origin.url) . "
      ssh "$REMOTE" "cd $APP_DIR && printf 'SITE_ADDRESS=%s\nHTTP_PORT=80\nHTTPS_PORT=443\n' '${SITE_ADDRESS:-:80}' > .env.prod"
      ;;
    '') : ;;
    *) usage ;;
  esac

  echo "== обновление кода"
  ssh "$REMOTE" "cd $APP_DIR && git fetch --all && git checkout $BRANCH && git pull --ff-only"

  echo "== сборка и запуск"
  ssh "$REMOTE" "cd $APP_DIR && docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build"

  echo "== состояние"
  ssh "$REMOTE" "cd $APP_DIR && docker compose -f docker-compose.prod.yml ps"
}

main "$@"
