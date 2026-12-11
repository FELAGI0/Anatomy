# API: zero dependencies, Node 24 (node:sqlite is built in).
FROM node:24-alpine

WORKDIR /app
COPY apps/api/package.json ./apps/api/package.json
COPY apps/api/src ./apps/api/src

ENV PORT=3000
ENV DB_PATH=/data/app.db
EXPOSE 3000

CMD ["node", "apps/api/src/server.mjs"]
