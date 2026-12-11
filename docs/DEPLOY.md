# Деплой на VPS

Пошагово, от пустого сервера до рабочего сайта. Занимает ~15 минут.

## Что нужно

1. **Сервер** с Ubuntu 22.04/24.04, минимум 2 ГБ RAM и 10 ГБ диска.
   Подойдёт любой российский провайдер (Timeweb, VK Cloud, Yandex Cloud, Aeza, RuVDS).
   Ориентир по цене: 300–700 ₽/мес.
2. **SSH-доступ**: IP сервера и ключ (или пароль).
3. **Домен** — по желанию. Без него сайт будет работать по IP без HTTPS.

## Шаг 1. Подготовить сервер

Подключитесь и поставьте Docker:

```bash
ssh root@<IP>

apt update && apt upgrade -y
curl -fsSL https://get.docker.com | sh
docker --version && docker compose version
```

Откройте порты (если включён ufw):

```bash
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable
```

## Шаг 2. Домен (необязательно)

В панели DNS провайдера добавьте `A`-запись:

```
atlas.example.ru  →  <IP сервера>
```

Дождитесь обновления (обычно 5–15 минут). Проверка:
`nslookup atlas.example.ru` должен вернуть IP сервера.

## Шаг 3. Деплой

С **локальной машины**, из папки проекта:

```bash
REMOTE=root@<IP> SITE_ADDRESS=atlas.example.ru ./infra/deploy.sh --first
```

Скрипт скопирует проект (tar по ssh, без git-remote), создаст `.env.prod`,
соберёт образы и поднимет стек.

Без домена — вместо домена подставьте `:80`:

```bash
REMOTE=root@<IP> SITE_ADDRESS=:80 ./infra/deploy.sh --first
```

## Шаг 4. Проверить

```bash
curl -s https://atlas.example.ru/api/health     # {"ok":true,...}
```

Полная проверка живого сайта (браузер, клики, поиск, слои):

```bash
node tools/acceptance.js https://atlas.example.ru
```

Должно быть `11/11 проверок пройдено` и код возврата 0.

Откройте сайт в браузере: должен загрузиться скелет, работать клик по костям и поиск.

## Обновление после изменений

```bash
REMOTE=root@<IP> ./infra/deploy.sh
```

Скрипт копирует изменённые файлы и пересобирает образы (`--build`).

## Бэкап правок терминов

Правки хранятся в томе `anatomi-prod_api_data`. Раз в неделю:

```bash
# на сервере
cd /opt/anatomi && ./infra/backup.sh
# получится api-backup-YYYY-MM-DD_HHMM.tgz рядом
```

Восстановление:

```bash
docker run --rm -v anatomi-prod_api_data:/data -v "$PWD":/backup alpine \
  sh -c 'rm -rf /data/* && tar xzf /backup/api-backup-XXXX.tgz -C /data'
docker compose -f docker-compose.prod.yml restart api
```

## Типичные проблемы

| Симптом | Причина и решение |
|---|---|
| `Bind for 0.0.0.0:80 failed` | Порт занят (nginx/apache). `systemctl stop nginx`, либо задайте `HTTP_PORT=8080` в `.env.prod` |
| Caddy не получает сертификат | Домен не указывает на сервер, либо закрыт 80/443. Проверьте `A`-запись и ufw |
| `api не ответил` в конце деплоя | Контейнер не поднялся: `docker compose -f docker-compose.prod.yml logs api` |
| Сайт открывается, но модели не грузятся | Проверьте, что в образ попали файлы: `docker compose exec web ls /srv/data/models` |
| Белый экран после обновления | Откройте консоль браузера; часто это закешированный старый `catalog.json` — обновите с Ctrl+Shift+R |

## Что внутри

```
Caddy (80/443)
 ├─ /data/*, /assets/*  → статика из /srv (образ web)
 └─ /api/*              → api:3000 (Node + SQLite в томе api_data)
```

Образы: `anatomi-web-prod` (132 МБ), `anatomi-api-prod` (244 МБ).
Модели и каталог лежат в репозитории, поэтому сборка из чистого клона ничего
дополнительно не требует — это проверено.
