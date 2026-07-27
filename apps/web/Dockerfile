# syntax=docker/dockerfile:1.7

FROM node:22-bookworm-slim AS builder
WORKDIR /workspace

COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npx nx build web --skip-nx-cache

FROM nginxinc/nginx-unprivileged:1.29-alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY apps/web/proxy_params.conf /etc/nginx/proxy_params.conf
COPY --from=builder /workspace/dist/apps/web/browser /usr/share/nginx/html
EXPOSE 8080
