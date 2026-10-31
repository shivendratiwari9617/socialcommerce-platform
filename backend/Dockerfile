FROM node:20-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm install --legacy-peer-deps
COPY . .
RUN npm run build

# ── Production image ──────────────────────────────
FROM node:20-alpine AS production

WORKDIR /app
RUN apk add --no-cache wget

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY package*.json ./

# Media directory
RUN mkdir -p /app/media

EXPOSE 4000
CMD ["node", "dist/main.js"]
