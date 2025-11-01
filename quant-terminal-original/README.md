# Project Epoch: Autonomous Vision-Execution System

**Phase 1: Foundation (MVP)**

Project Epoch is a Digital Autonomous Organization (DAO) that autonomously transforms ideas into published products.

## Quick Start

### Prerequisites

- Docker & Docker Compose
- Node.js 18+ (for local development)
- Claude API key (for Epoch Mind)

### Environment Setup

1. Copy the example environment file:
```bash
cp .env.example .env
```

2. Edit `.env` and add your API keys:
```
CLAUDE_API_KEY=your-key-here
BROWSER_API_KEY=your-key-here
GITEA_ADMIN_PASSWORD=secure-password
```

3. Create a `.env` file if you haven't:
```bash
cat > .env << EOF
POSTGRES_USER=epoch
POSTGRES_PASSWORD=your-secure-password
POSTGRES_DB=epoch_db
DATABASE_URL=postgresql://epoch:your-secure-password@postgres:5432/epoch_db
CLAUDE_API_KEY=your-claude-api-key
BROWSER_API_KEY=your-browser-api-key
GITEA_ADMIN_PASSWORD=your-gitea-password
GITEA_ADMIN_TOKEN=test-token
EOF
```

### Running Phase 1

```bash
# Build and start all services
docker-compose up

# In another terminal, initialize the database
docker-compose exec dashboard npm run prisma:migrate
docker-compose exec dashboard npm run prisma:seed
```

The system will be available at:
- **Dashboard**: http://localhost:3000
- **Gitea (Internal Git)**: http://localhost:3010
- **Epoch Mind API**: http://localhost:3001
- **Pipeline Orchestrator**: http://localhost:3002

## Architecture

### Phase 1 Components

1. **PostgreSQL** - Central data store
2. **Gitea** - Internal Git repository (immutable ledger)
3. **Epoch Mind** - Strategic analyzer using Claude API
4. **Dashboard** - React UI for monitoring and idea intake
5. **Pipeline Orchestrator** - Connects all pieces

### Data Flow

```
Idea → Dashboard → Pipeline → Epoch Mind → Analysis
                      ↓
              Project Created in Git
              Tasks Generated
              Activity Feed Updated
```

## Features (Phase 1)

✅ Log ideas via Dashboard
✅ Epoch Mind analyzes ideas against Visionary's vision
✅ Projects auto-created in Internal Git
✅ Tasks auto-generated for projects
✅ Real-time activity feed (WebSocket)
✅ Project status tracking
✅ Complete audit trail in Git

## Project Structure

```
Quant-Terminal/
├── docker-compose.yml       # Orchestration
├── .env.example             # Configuration template
├── seed-data.json           # Visionary's vision seed
├── benchmarks-config.json   # Quality standards
├── prisma/
│   ├── schema.prisma        # Database schema
│   └── seed.ts              # Seed data loader
├── apps/
│   └── dashboard/           # React frontend + Express backend
├── services/
│   ├── epoch-mind/          # Strategic analyzer
│   ├── pipeline-orchestrator/  # Idea-to-product pipeline
│   └── internal-git/        # Gitea configuration
└── scripts/
    └── (seed scripts)
```

## API Endpoints

### Dashboard
- `POST /api/dashboard/ideas` - Log a new idea
- `GET /api/dashboard/projects` - Get all projects
- `GET /api/dashboard/activity-feed` - Get activity feed

### Epoch Mind
- `POST /api/epoch-mind/analyze-idea` - Analyze idea
- `POST /api/epoch-mind/decide` - Decision oracle

### Pipeline
- `POST /api/pipeline/ideas` - Process idea through pipeline
- `GET /api/pipeline/projects` - Get projects
- `GET /api/pipeline/activity` - Get activity log

## Development

### Local Development (without Docker)

```bash
# Install dependencies
npm install

# Generate Prisma client
npm run prisma:generate

# Start services individually
npm run dev:epoch-mind
npm run dev:dashboard
npm run dev:pipeline
```

### Database Migrations

```bash
# Create migration
docker-compose exec dashboard npx prisma migrate dev --name migration-name

# Reset database
docker-compose exec dashboard npm run db:reset
```

## Testing

### Manual Testing Checklist (MVP Validation)

- [ ] Docker Compose starts all services
- [ ] Dashboard loads on localhost:3000
- [ ] Can submit idea via form
- [ ] Epoch Mind analyzes within 30 seconds
- [ ] On "go": Project created in Gitea
- [ ] Tasks visible in project structure
- [ ] Activity feed updates in real-time
- [ ] Multiple ideas can be logged
- [ ] Ideas can be declined (no-go)
- [ ] Health checks show all services green

### Example Idea to Test

```
"Build a TypeScript SDK for real-time data streaming"
```

Expected: Go (aligns with developer tools + distributed systems interests)

## Success Criteria (Phase 1)

- Idea → Project created in <2 minutes
- Epoch Mind analysis latency <30 seconds
- Dashboard 99.9% uptime
- All 5 components communicate correctly
- Complete Git audit trail
- Real-time activity feed works

## Next Steps

- Phase 2: Agent Orchestration (weeks 4-6)
- Phase 3: Specialized Workforce (weeks 7-10)
- Phase 4: Quality & Publishing (weeks 11-13)
- Phase 5: Intelligence & Learning (weeks 14-16)

## Troubleshooting

### Services won't start
```bash
# Check logs
docker-compose logs -f postgres
docker-compose logs -f epoch-mind
docker-compose logs -f dashboard

# Restart all services
docker-compose restart
```

### Database issues
```bash
# Reset database
docker-compose down -v
docker volume rm quant-terminal_postgres_data
docker-compose up
```

### API connection errors
- Ensure all services show as "healthy" in `docker-compose ps`
- Check `.env` has correct URLs
- Verify port 5432, 3000, 3001, 3002, 3010 are available

## License

MIT

---

**Vision**: Transform ideas into published products autonomously, 24/7/365, with 100% traceability and minimal human intervention.