# syntax=docker/dockerfile:1.7

FROM node:22-bookworm-slim AS builder
WORKDIR /workspace

COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund

COPY . .

RUN npx nx build service-b --skip-nx-cache \
  && npm --prefix dist/apps/service-b install --package-lock-only --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app

COPY --from=builder /workspace/dist/apps/service-b/package.json ./package.json
COPY --from=builder /workspace/dist/apps/service-b/package-lock.json ./package-lock.json
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --from=builder /workspace/dist/apps/service-b ./

COPY --from=builder /workspace/proto ./proto

RUN chown -R node:node /app

USER node
EXPOSE 3002
CMD ["node", "main.js"]
