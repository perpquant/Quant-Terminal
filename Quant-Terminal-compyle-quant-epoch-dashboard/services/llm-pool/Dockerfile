FROM node:18-alpine

WORKDIR /app

# Copy package files
COPY package.json package-lock.json* ./
RUN npm install

# Copy prisma for client generation (if using database)
COPY ../../prisma ./prisma
RUN npm ls @prisma/client > /dev/null 2>&1 && npx prisma generate || true

# Copy source
COPY tsconfig.json ./
COPY src ./src

# Build
RUN npm run build

EXPOSE 3003

CMD ["npm", "start"]
