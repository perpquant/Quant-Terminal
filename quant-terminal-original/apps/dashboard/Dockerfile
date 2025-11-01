FROM node:18-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install

# Copy prisma for client generation
COPY ../../prisma ./prisma
RUN npx prisma generate

COPY tsconfig.json vite.config.ts ./
COPY src ./src
COPY index.html ./

RUN npm run build

# Production stage
FROM node:18-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --only=production && npm install express cors ws

# Copy prisma for runtime
COPY ../../prisma ./prisma

COPY --from=builder /app/dist ./dist

EXPOSE 3000

CMD ["node", "dist/server.js"]
