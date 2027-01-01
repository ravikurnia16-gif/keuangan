# Root All-in-One Dockerfile (Nginx + React JS + Express Backend + Chromium WA Web JS)
# Memudahkan deploy 1 service langsung di EasyPanel tanpa mengubah Build Path.
# Untuk deploy terpisah, gunakan backend/Dockerfile dan frontend/Dockerfile.

# Stage 1: Build Frontend React JS
FROM node:20-alpine AS frontend-builder

WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm install --include=dev
COPY frontend/ ./
ARG VITE_API_BASE=/api
ENV VITE_API_BASE=$VITE_API_BASE
RUN NODE_ENV=production npm run build

# Stage 2: Runtime Backend + Nginx + Chromium
FROM node:20-alpine

RUN apk add --no-cache \
    nginx \
    chromium \
    nss \
    freetype \
    harfbuzz \
    ca-certificates \
    ttf-freefont

ENV PUPPETEER_SKIP_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser \
    WA_AUTH_PATH=/app/.wwebjs_auth \
    NODE_ENV=production \
    INTERNAL_API_PORT=5001

WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm install --omit=dev
COPY backend/src ./src
COPY backend/database ./database

RUN mkdir -p /app/.wwebjs_auth/.wwebjs_cache /run/nginx

COPY --from=frontend-builder /app/frontend/dist /usr/share/nginx/html
COPY nginx/all-in-one-entrypoint.js /app/all-in-one-entrypoint.js

WORKDIR /app/backend

VOLUME ["/app/.wwebjs_auth"]

EXPOSE 80 5000

CMD ["node", "/app/all-in-one-entrypoint.js"]
