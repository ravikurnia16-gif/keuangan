FROM node:20-alpine

# Install Chromium & library sistem untuk whatsapp-web.js (Puppeteer)
RUN apk add --no-cache \
    chromium \
    nss \
    freetype \
    harfbuzz \
    ca-certificates \
    ttf-freefont

ENV PUPPETEER_SKIP_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser \
    NODE_ENV=production

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

COPY src ./src
COPY database ./database

RUN mkdir -p /app/.wwebjs_auth /app/.wwebjs_cache

EXPOSE 5000

CMD ["node", "src/server.js"]
