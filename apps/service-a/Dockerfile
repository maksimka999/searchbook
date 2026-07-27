# syntax=docker/dockerfile:1.7

FROM node:22-bookworm-slim AS builder
WORKDIR /workspace

COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund

COPY . .

RUN npx nx build service-a --skip-nx-cache \
  && npm --prefix dist/apps/service-a install --package-lock-only --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app

COPY --from=builder /workspace/dist/apps/service-a/package.json ./package.json
COPY --from=builder /workspace/dist/apps/service-a/package-lock.json ./package-lock.json
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --from=builder /workspace/dist/apps/service-a ./

RUN mkdir -p /data/ingest && chown -R node:node /data/ingest /app

USER node
EXPOSE 3001
CMD ["node", "main.js"]
