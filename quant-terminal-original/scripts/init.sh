#!/bin/bash

# Project Epoch - Initialization Script
# This script sets up everything needed to run Phase 1

set -e

echo "🚀 Project Epoch - Phase 1 Setup"
echo "================================="

# Check for required tools
echo "📋 Checking prerequisites..."

if ! command -v docker &> /dev/null; then
    echo "❌ Docker is not installed. Please install Docker."
    exit 1
fi

if ! command -v docker-compose &> /dev/null; then
    echo "❌ Docker Compose is not installed. Please install Docker Compose."
    exit 1
fi

echo "✅ Docker and Docker Compose found"

# Check for .env file
if [ ! -f .env ]; then
    echo "📝 Creating .env file from template..."
    cp .env.example .env
    echo "⚠️  Please edit .env and add your API keys (CLAUDE_API_KEY, etc.)"
    echo "   Then run this script again."
    exit 1
fi

echo "✅ .env file exists"

# Build images
echo ""
echo "🏗️  Building Docker images..."
docker-compose build

# Start services
echo ""
echo "🚀 Starting services..."
docker-compose up -d

# Wait for PostgreSQL to be ready
echo ""
echo "⏳ Waiting for PostgreSQL to be ready..."
for i in {1..30}; do
    if docker-compose exec -T postgres pg_isready -U epoch > /dev/null 2>&1; then
        echo "✅ PostgreSQL is ready"
        break
    fi
    echo "  Attempt $i/30..."
    sleep 2
done

# Run migrations
echo ""
echo "🗄️  Running database migrations..."
docker-compose exec -T dashboard npm run prisma:migrate -- --skip-seed

# Seed database
echo ""
echo "🌱 Seeding database..."
docker-compose exec -T dashboard npm run prisma:seed

echo ""
echo "✅ Setup complete!"
echo ""
echo "🌐 Access the system at:"
echo "   Dashboard:        http://localhost:3000"
echo "   Gitea:            http://localhost:3010"
echo "   Epoch Mind API:   http://localhost:3001/health"
echo "   Pipeline API:     http://localhost:3002/health"
echo ""
echo "📖 Next steps:"
echo "   1. Open http://localhost:3000 in your browser"
echo "   2. Log an idea to test the pipeline"
echo "   3. Check the activity feed for real-time updates"
echo ""
echo "💡 To stop services: docker-compose down"
echo "💡 To view logs: docker-compose logs -f"
