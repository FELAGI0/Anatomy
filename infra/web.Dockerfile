FROM node:24-alpine

RUN corepack enable && corepack prepare pnpm@12 --activate

WORKDIR /app

# install dependencies first so the layer is cached
COPY package.json pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/

RUN pnpm install --no-frozen-lockfile

EXPOSE 5173
CMD ["pnpm", "--filter", "@anatomi/web", "dev", "--host", "0.0.0.0"]
