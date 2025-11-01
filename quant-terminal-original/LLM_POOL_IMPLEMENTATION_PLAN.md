# LLM API Pool - Implementation Plan

**Timeline:** 1 week (before Phase 2)
**Components:** 3 services + CLI tool
**Integration:** Replaces direct Claude calls in Epoch Mind + ready for agents

---

## Implementation Phases

### Phase A: Core Service (Days 1-2)

**What:** Build LLM Pool microservice with provider registry

**Deliverables:**
```
services/llm-pool/
├── src/
│   ├── index.ts              # Express server + routes
│   ├── pool.ts               # LLM Pool manager
│   ├── router.ts             # Request routing logic
│   ├── cache.ts              # Response caching
│   ├── metrics.ts            # Usage tracking
│   ├── config.ts             # Configuration loader
│   └── providers/
│       ├── base.ts           # Abstract base class
│       ├── claude.ts         # Claude API adapter
│       ├── claude-browser.ts # Browser API adapter
│       └── together.ts       # Together.ai adapter
├── Dockerfile
├── package.json
└── tsconfig.json
```

**Key Classes:**
```typescript
// Abstract base
abstract class LLMProvider {
  abstract complete(prompt, options): Promise<string>;
  abstract health(): Promise<HealthStatus>;
  abstract getUsage(): Promise<UsageStats>;
}

// Pool manager
class LLMPool {
  providers: Map<string, LLMProvider>;
  strategy: "primary" | "round-robin" | "cost" | "latency";

  async complete(request: CompleteRequest): Promise<CompleteResponse>;
  async getHealth(): Promise<ProviderHealth[]>;
  async getStats(): Promise<PoolStats>;
}

// Router
class LLMRouter {
  selectProvider(strategy, providers): LLMProvider;
  retryWithFallback(request, maxRetries): Promise<Response>;
  executeWithTimeout(provider, request, timeout): Promise<Response>;
}
```

### Phase B: Provider Adapters (Days 2-3)

**Initial Providers:**

1. **Claude API (Official)**
   - Status: Complete (use existing integration)
   - Cost: $0.003 input / $0.015 output per 1k tokens
   - Reliability: 99.99%

2. **Claude Browser API (Reverse-engineered)**
   - Setup: Use gigamind or direct browser proxy
   - Cost: FREE
   - Reliability: ~95% (session management issues)
   - Fallback for: Primary Claude API

3. **Together.ai (Official)**
   - Setup: API key
   - Models: Llama2, Mistral, MPT
   - Cost: $0.20/$0.60 per 1M tokens
   - Reliability: 99%

**Optional (Later):**
- Groq API (free tier)
- OpenAI API (expensive)
- Grok/X.ai API
- Local LLM (llama.cpp)

### Phase C: CLI Tool (Days 3-4)

**Location:** `cli/llm-pool-cli/`

**Commands to implement:**
```bash
# Provider management
llm-pool provider list
llm-pool provider add <name> --key <key> --priority <num>
llm-pool provider remove <name>
llm-pool provider test <name>
llm-pool provider enable <name>
llm-pool provider disable <name>

# Configuration
llm-pool config set strategy <strategy>
llm-pool config set timeout <seconds>
llm-pool config set max-retries <num>
llm-pool config view

# Monitoring
llm-pool stats
llm-pool usage --provider <name>
llm-pool health

# Setup
llm-pool init          # Interactive setup wizard
llm-pool docker        # Generate docker config
```

### Phase D: Integration (Days 4-5)

**Update Epoch Mind:**
```typescript
// Before
import Anthropic from "@anthropic-ai/sdk";
const anthropic = new Anthropic({ apiKey: process.env.CLAUDE_API_KEY });

// After
import { LLMPool } from "../../services/llm-pool/client";
const llmPool = new LLMPool({
  baseUrl: process.env.LLM_POOL_URL || "http://localhost:3003"
});
```

**Add Redis for caching:**
- Add to docker-compose.yml
- Implement response caching (optional, configurable)
- Cache control headers per provider

### Phase E: Testing & Documentation (Days 5-7)

**Testing:**
- Unit tests for each provider adapter
- Integration tests with mock APIs
- Failover scenario tests
- Performance benchmarks

**Documentation:**
- API reference
- CLI usage guide
- Setup guide for each provider
- Cost optimization guide
- Troubleshooting guide

---

## Docker Compose Integration

**Add to existing docker-compose.yml:**

```yaml
services:
  redis:
    image: redis:7-alpine
    container_name: epoch-redis
    ports: ["6379:6379"]
    volumes: [redis_data:/data]
    networks: [epoch-network]

  llm-pool:
    build: ./services/llm-pool
    container_name: epoch-llm-pool
    ports: ["3003:3000"]
    environment:
      - NODE_ENV=production
      - DATABASE_URL=postgresql://epoch:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB}
      - REDIS_URL=redis://redis:6379
      - LLM_POOL_STRATEGY=primary
      - CLAUDE_API_KEY=${CLAUDE_API_KEY}
      - CLAUDE_BROWSER_URL=http://gigamind:8000
      - TOGETHER_API_KEY=${TOGETHER_API_KEY}
      - LLM_POOL_TIMEOUT=60
      - LLM_POOL_MAX_RETRIES=3
    depends_on:
      postgres: { condition: service_healthy }
      redis: { condition: service_started }
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/health"]
      interval: 10s
      timeout: 5s
      retries: 5
    networks: [epoch-network]

volumes:
  redis_data:
```

---

## File Structure

```
Quant-Terminal/
├── services/
│   ├── llm-pool/                    # NEW
│   │   ├── src/
│   │   │   ├── index.ts             # Express server
│   │   │   ├── pool.ts              # LLM Pool manager
│   │   │   ├── router.ts            # Router logic
│   │   │   ├── cache.ts             # Redis cache
│   │   │   ├── metrics.ts           # Tracking
│   │   │   ├── config.ts            # Config loader
│   │   │   ├── types.ts             # TypeScript types
│   │   │   ├── providers/           # Provider adapters
│   │   │   │   ├── base.ts
│   │   │   │   ├── claude.ts
│   │   │   │   ├── claude-browser.ts
│   │   │   │   ├── together.ts
│   │   │   │   └── index.ts
│   │   │   └── client.ts            # Client SDK
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── tsconfig.json
│   ├── epoch-mind/
│   │   └── (update to use llm-pool)
│   └── pipeline-orchestrator/
│       └── (can also use llm-pool)
├── cli/
│   └── llm-pool-cli/                # NEW
│       ├── src/
│       │   ├── index.ts             # CLI entry
│       │   ├── commands/
│       │   │   ├── provider.ts
│       │   │   ├── config.ts
│       │   │   ├── stats.ts
│       │   │   └── init.ts
│       │   ├── interactive.ts       # Setup wizard
│       │   └── types.ts
│       ├── package.json
│       └── tsconfig.json
└── docker-compose.yml               # (update with redis + llm-pool)
```

---

## Database Schema Additions

**New tables in PostgreSQL:**

```sql
-- Provider configuration
CREATE TABLE llm_provider (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  type TEXT NOT NULL,           -- 'api', 'browser', 'local'
  enabled BOOLEAN DEFAULT true,
  priority INT DEFAULT 100,
  config JSONB,                 -- provider-specific config
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Usage tracking
CREATE TABLE llm_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID REFERENCES llm_provider(id),
  timestamp TIMESTAMP DEFAULT NOW(),
  model TEXT,
  input_tokens INT,
  output_tokens INT,
  total_tokens INT,
  cost DECIMAL(10,6),
  latency_ms INT,
  success BOOLEAN,
  error_type TEXT,
  request_id TEXT,
  agent_id TEXT                 -- which agent made request
);

-- Health history
CREATE TABLE llm_health_check (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID REFERENCES llm_provider(id),
  timestamp TIMESTAMP DEFAULT NOW(),
  healthy BOOLEAN,
  latency_ms INT,
  error TEXT
);

-- Cached responses
CREATE TABLE llm_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID REFERENCES llm_provider(id),
  prompt_hash TEXT,             -- SHA256 of prompt
  response TEXT,
  tokens_used INT,
  cost DECIMAL(10,6),
  created_at TIMESTAMP DEFAULT NOW(),
  expires_at TIMESTAMP,
  ttl_seconds INT DEFAULT 3600
);
```

---

## API Specification (Finalized)

### Complete Request/Response

```typescript
// Request
interface CompleteRequest {
  prompt: string;
  maxTokens?: number;
  model?: string;
  temperature?: number;
  topP?: number;
  provider?: string;           // optional, use strategy if omitted
  provider_strategy?: "primary" | "round-robin" | "cost" | "latency";
  agent_id?: string;           // for tracking
  request_id?: string;         // for logging
}

// Response
interface CompleteResponse {
  text: string;
  provider: string;
  model: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  cost: number;
  latency_ms: number;
  cacheHit: boolean;
  timestamp: string;
}

// Health check
interface ProviderHealth {
  name: string;
  enabled: boolean;
  healthy: boolean;
  lastCheck: string;
  latency_ms: number;
  error?: string;
}

// Stats
interface PoolStats {
  totalRequests: number;
  successRate: number;
  avgLatency: number;
  totalCost: number;
  byProvider: {
    [name: string]: {
      requests: number;
      tokens: number;
      cost: number;
      avgLatency: number;
    };
  };
}
```

---

## Environment Variables

```bash
# LLM Pool Configuration
LLM_POOL_PORT=3003
LLM_POOL_STRATEGY=primary              # primary | round-robin | cost | latency
LLM_POOL_TIMEOUT=60                    # request timeout in seconds
LLM_POOL_MAX_RETRIES=3                 # fallback retries
LLM_POOL_CACHE_ENABLED=true            # enable response caching
LLM_POOL_CACHE_TTL=3600                # cache duration in seconds

# Provider: Claude (Official)
CLAUDE_API_KEY=sk-...
CLAUDE_MODEL=claude-3-5-sonnet-20241022
CLAUDE_PRIORITY=1

# Provider: Claude (Browser/Gigamind)
CLAUDE_BROWSER_URL=http://gigamind:8000
CLAUDE_BROWSER_PRIORITY=2
CLAUDE_BROWSER_ENABLED=true

# Provider: Together.ai
TOGETHER_API_KEY=...
TOGETHER_PRIORITY=3

# Database & Cache
DATABASE_URL=postgresql://epoch:...
REDIS_URL=redis://redis:6379

# Logging
LOG_LEVEL=info                        # debug | info | warn | error
```

---

## Setup Procedure

**1. Create services/llm-pool/ structure**
- Scaffold directories
- Copy base TypeScript config

**2. Implement core service**
- Express server setup
- Health check endpoint
- Routes

**3. Implement pool manager**
- Provider registry
- Request routing
- Fallback logic

**4. Create provider adapters**
- Claude API adapter (✅ exist, refactor)
- Claude Browser adapter (new)
- Together.ai adapter (new)

**5. Add CLI tool**
- Command handlers
- Interactive setup
- Local config storage

**6. Integration**
- Update Epoch Mind to use pool
- Update docker-compose.yml
- Add migrations
- Update .env.example

**7. Testing & docs**
- Unit tests
- Integration tests
- Documentation

---

## Success Criteria

✅ LLM Pool service starts and responds to health checks
✅ At least 3 providers configured and tested
✅ Failover works (when primary fails, use backup)
✅ CLI tool creates/manages provider config
✅ Epoch Mind uses LLM Pool instead of direct Claude
✅ All requests logged with provider, cost, latency
✅ Cost tracking working
✅ Docker Compose includes redis + llm-pool
✅ Documentation complete
✅ Ready for Phase 2 agents to use

---

## Cost Impact

**Example daily usage (with Phase 2 agents):**

```
Scenario: 3 agents working 8 hours/day (200 requests total)

Mix: 70% free (browser API) + 30% paid (Claude API)
- Browser API: 140 requests × 0 cost = $0.00
- Claude API: 60 requests × ~$0.05 (avg per request) = $3.00

Daily: $3.00
Monthly: $90.00

Without optimization:
- All Claude: 200 requests × $0.05 = $10.00/day
- Monthly: $300.00

**Savings: ~70% with smart provider routing**
```

---

## Decision Checklist

Before implementing, confirm:
- [ ] Use Redis for caching & state?
- [ ] Which providers to implement first? (Claude, Together, Browser)
- [ ] Cache responses? (Can save costs but may reduce accuracy)
- [ ] Per-agent budget limits?
- [ ] Rate limiting per provider?
- [ ] Local fallback LLM? (for complete outage)

---

## Next Steps

1. **Approval:** Confirm to proceed with LLM Pool implementation
2. **Setup:** Create directory structure + dependencies
3. **Build:** Implement core service (2 days)
4. **Adapt:** Create provider adapters (1 day)
5. **CLI:** Create CLI tool (1 day)
6. **Integrate:** Update Epoch Mind + others (1 day)
7. **Test:** Validate + document (1-2 days)
8. **Deploy:** Add to docker-compose + verify

---

**Ready to implement LLM API Pool before Phase 2?**
