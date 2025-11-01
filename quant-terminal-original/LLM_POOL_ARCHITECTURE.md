# LLM API Pool Architecture

**Strategic Component for Project Epoch**
**Status:** Design Phase (Pre-Phase 2)
**Purpose:** Unified LLM provider abstraction with failover & cost optimization

---

## Why This Matters

### Current State (Phase 1)
- Epoch Mind: depends on Claude API + gigamind fallback
- Pipeline: uses Claude for task generation
- Problem: **Single point of failure** + vendor lock-in

### Phase 2+ Needs
- Multiple agents will need LLM access simultaneously
- Dev AI, Design AI, Research AI, etc. all need Claude-level reasoning
- 24/7 autonomous operation = cannot have downtime
- Multiple agents working in parallel = high token usage

### Solution: LLM API Pool
**Unified interface that agents can use, with intelligent provider selection/fallback**

---

## Architecture Overview

```
┌─────────────────────────────────────────┐
│        LLM API Pool Service             │
│  (New microservice)                     │
├─────────────────────────────────────────┤
│  CLI Tool                               │
│  - Manage API keys                      │
│  - Configure providers                  │
│  - Test connectivity                    │
├─────────────────────────────────────────┤
│  Provider Registry                      │
│  ┌─────────────────────────────────────┐
│  │ Provider Selection Strategy          │
│  │ - Round-robin                       │
│  │ - Cost optimization                 │
│  │ - Latency-based                     │
│  │ - Random                            │
│  └─────────────────────────────────────┘
├─────────────────────────────────────────┤
│  Provider Adapters                      │
│  ┌──────────────┬──────────────────────┐
│  │ Official API │ Reverse-Engineered   │
│  ├──────────────┼──────────────────────┤
│  │ Claude API   │ Claude Browser API   │
│  │ Together.ai  │ Llama.cpp proxy      │
│  │ OpenAI API   │ Custom endpoints     │
│  │ HuggingFace  │ Free tier services   │
│  │ Google API   │ Grok API (X.ai)      │
│  └──────────────┴──────────────────────┘
└─────────────────────────────────────────┘
         ↑
    Used by:
    - Epoch Mind
    - Dev AI Agent
    - Design AI Agent
    - Test AI Agent
    - Docs AI Agent
    - Research AI Agent
```

---

## Components

### 1. LLM API Pool Service

**Location:** `services/llm-pool`

**Responsibilities:**
- Maintain registry of configured providers
- Route requests to best available provider
- Handle authentication/secrets management
- Track usage metrics
- Implement retry logic with exponential backoff
- Cache responses (optional)
- Log all requests for audit trail

**Technology:**
- Node.js + TypeScript
- Express API
- Redis for caching & rate limiting
- PostgreSQL for history
- Environment-based config

### 2. CLI Tool

**Location:** `cli/llm-pool-cli`

**Commands:**
```bash
# Provider management
llm-pool provider list
llm-pool provider add claude --key "..." --strategy primary
llm-pool provider add together --key "..."
llm-pool provider add browser-claude --url "..."
llm-pool provider remove claude
llm-pool provider test claude

# Configuration
llm-pool config set strategy round-robin
llm-pool config set default-provider claude
llm-pool config set timeout 60
llm-pool config set max-retries 3

# Usage & monitoring
llm-pool stats
llm-pool usage --provider claude
llm-pool health
```

**Features:**
- Interactive setup wizard
- Test connectivity before activating
- Show usage stats by provider
- Health status of all providers
- Config validation

### 3. Provider Adapters

**Base Adapter Pattern:**
```typescript
abstract class LLMProvider {
  name: string;
  priority: number;
  maxTokens: number;
  costPer1kTokens: number;

  abstract async complete(prompt: string, options?: Options): Promise<string>;
  abstract async health(): Promise<boolean>;
  abstract async getUsage(): Promise<UsageStats>;
}
```

**Providers to Implement:**

#### Tier 1: Official APIs (Paid, Reliable)
- **Claude API** (Anthropic)
  - Setup: `CLAUDE_API_KEY`
  - Cost: $0.003/$0.015 per 1k tokens (input/output)
  - Priority: High
  - Fallback: Browser API

- **Together.ai API** (Open model provider)
  - Setup: `TOGETHER_API_KEY`
  - Cost: $0.200/$0.600 per 1M tokens
  - Models: Llama2, Mistral, MPT, etc.
  - Priority: Medium

- **OpenAI API** (Optional)
  - Setup: `OPENAI_API_KEY`
  - Cost: $0.0005/$0.0015 per 1k tokens (3.5) or $0.003/$0.006 (4)
  - Priority: Low (expensive)

#### Tier 2: Free/Reverse-Engineered (Free, Variable Reliability)
- **Claude Browser API** (via gigamind or direct reverse-engineering)
  - Setup: Browser session tokens
  - Cost: FREE
  - Fallback for: Primary Claude API
  - Priority: Medium
  - Reliability: ~95% (varies)

- **Llama.cpp Proxy** (Local or public)
  - Setup: URL to local/public instance
  - Cost: FREE (if self-hosted) or cheap
  - Models: Llama2, Mistral, etc.
  - Priority: Low (latency)

- **Custom Endpoints** (Reverse-engineered free APIs)
  - Grok API (X.ai)
  - Groq API (free tier)
  - HuggingFace Inference API (free)
  - Custom reverse proxies

#### Tier 3: Fallback Services
- Local LLM (ollama, llama.cpp)
- Public free endpoints
- Degraded mode APIs

### 4. Request Router

**Decision Logic:**
```
Request comes in
  ↓
Check config strategy:
  - "primary": Use primary provider, fallback others
  - "round-robin": Cycle through available
  - "cost-optimized": Cheapest first, fallback
  - "latency-optimized": Fastest first, fallback
  - "random": Random available
  ↓
Try selected provider:
  1. Check health (cached, updated every 60s)
  2. Check rate limit
  3. Execute request
  4. On success: return response
  5. On failure: retry with backoff
  6. After max retries: try next provider
  ↓
If all fail: return error or use degraded mode
```

### 5. Configuration

**`.env` additions:**
```bash
# Official APIs
CLAUDE_API_KEY=sk-...
TOGETHER_API_KEY=...
OPENAI_API_KEY=...

# Reverse-engineered/Free
CLAUDE_BROWSER_URL=http://localhost:8000
GROQ_API_KEY=...
GROK_API_URL=...

# LLM Pool Config
LLM_POOL_STRATEGY=primary           # primary | round-robin | cost-optimized
LLM_POOL_PRIMARY_PROVIDER=claude    # default fallback
LLM_POOL_TIMEOUT=60                 # seconds
LLM_POOL_MAX_RETRIES=3              # retry attempts
LLM_POOL_CACHE_ENABLED=true         # cache responses?
LLM_POOL_CACHE_TTL=300              # cache duration
```

**Database:** Track per-provider metrics
```sql
CREATE TABLE llm_provider_usage (
  id UUID,
  provider_name TEXT,
  timestamp DATETIME,
  tokens_used INT,
  cost DECIMAL,
  latency_ms INT,
  success BOOLEAN,
  error_type TEXT
);

CREATE TABLE llm_provider_config (
  provider_name TEXT PRIMARY KEY,
  api_key TEXT ENCRYPTED,
  base_url TEXT,
  enabled BOOLEAN,
  priority INT,
  max_tokens INT,
  cost_per_1k DECIMAL,
  strategy TEXT
);
```

---

## Integration with Phase 1

### Current Usage (Epoch Mind)
```typescript
// Before: Direct Claude API
import Anthropic from "@anthropic-ai/sdk";

// After: Via LLM Pool
import { LLMPool } from "../../services/llm-pool";
const pool = new LLMPool();

const response = await pool.complete({
  prompt: systemPrompt + userPrompt,
  maxTokens: 1024,
  model: "claude-3-5-sonnet",  // or auto-select
});
```

### Phase 2+ Usage (Agents)
```typescript
// All agents access via same pool
class DevAI {
  async generateCode(spec: string) {
    return await this.llmPool.complete({
      prompt: `Generate code: ${spec}`,
      maxTokens: 4096,
    });
  }
}

class DesignAI {
  async generateSpec(requirements: string) {
    return await this.llmPool.complete({
      prompt: `Generate design spec: ${requirements}`,
      maxTokens: 2048,
    });
  }
}
```

---

## API Endpoints (LLM Pool Service)

```
POST /api/llm-pool/complete
  Input: {
    prompt: string,
    maxTokens?: number,
    provider?: string,      // optional, use strategy if omitted
    model?: string,         // optional
    temperature?: number,
    topP?: number
  }
  Output: {
    text: string,
    provider: string,
    tokensUsed: number,
    cost: number,
    latency: number,
    cacheHit: boolean
  }

GET /api/llm-pool/providers
  Output: [
    {
      name: "claude",
      enabled: true,
      priority: 1,
      healthy: true,
      lastCheck: "2025-11-01T10:30:00Z",
      usage: { tokensUsed: 50000, cost: $0.15 }
    }
  ]

GET /api/llm-pool/stats
  Output: {
    totalRequests: 10000,
    successRate: 99.8,
    avgLatency: 1250,
    totalCost: $45.32,
    byProvider: {
      claude: { requests: 8000, cost: $30.00 },
      together: { requests: 2000, cost: $15.32 }
    }
  }

POST /api/llm-pool/providers/test/:name
  Output: { healthy: true, latency: 1200 }

GET /api/llm-pool/health
  Output: { status: "healthy", providers: [...] }
```

---

## CLI Examples

```bash
# Initial setup
npx llm-pool provider add claude --key "sk-..." --priority 1
npx llm-pool provider add together --key "..." --priority 2
npx llm-pool provider add browser-claude --url "http://localhost:8000" --priority 3

# Configure strategy
npx llm-pool config set strategy primary
npx llm-pool config set timeout 60
npx llm-pool config set max-retries 3

# Test connectivity
npx llm-pool provider test claude
# ✅ Claude: Healthy (latency: 1200ms, tokens: 1k available)

npx llm-pool provider test together
# ✅ Together: Healthy (latency: 800ms, tokens: 500k available)

# View stats
npx llm-pool stats
# Total Requests: 10,000
# Success Rate: 99.8%
# Average Latency: 1,250ms
# Total Cost: $45.32
#
# By Provider:
# - Claude: 8,000 requests, $30.00
# - Together: 2,000 requests, $15.32

# Add to docker-compose
npx llm-pool docker init
# Creates environment section for docker-compose.yml
```

---

## Reverse-Engineered Providers Implementation

### Claude Browser API (via gigamind or direct)

**Option 1: Use Gigamind (Easier)**
```bash
# Already available, just use it as fallback provider
llm-pool provider add browser-claude \
  --url "http://gigamind-service:3000" \
  --type browser \
  --priority fallback
```

**Option 2: Direct Browser Proxy (Advanced)**
- Set up browser pool (playwright/puppeteer)
- Maintain authenticated sessions
- Rotate sessions for rate limiting
- Fallback when rate-limited
- ~95% reliability (session drops, IP blocks)

### Groq API (Free, Fast)
```bash
# Groq provides free API for open models
llm-pool provider add groq \
  --key "gsk_..." \
  --models "mixtral-8x7b-32768" \
  --priority 2
```

### Custom Endpoints
```bash
# Support any reverse-proxied LLM endpoint
llm-pool provider add custom \
  --url "http://my-llm-endpoint:8000" \
  --auth-header "Authorization: Bearer token" \
  --priority low
```

---

## Cost Optimization Strategy

### Default Routing
```
Request → Check cost optimization:
  1. Check token budget for today
  2. If budget remaining > 80%: use free providers first
  3. If budget remaining < 20%: use cheapest paid only
  4. If budget exceeded: use free only (degraded mode)
  ↓
Free Tier Priority (if available):
  1. Claude Browser API (FREE, ~95% reliable)
  2. Groq API (FREE tier)
  3. HuggingFace Inference (FREE tier)
  4. Local LLM (FREE, if running)
  ↓
If all free fail → fallback to cheapest paid
```

### Budget Tracking
```
Daily Budget: $50
Current Usage: $12.50 (25% of budget)
Remaining: $37.50

Provider Usage:
- Claude: $10.00 (80% paid quota)
- Together: $2.50 (20% paid quota)
- Free (browser API): $0.00

Rate this hour: $1.25
Estimated daily: $30 (under budget ✅)
```

---

## Resilience & Failover

### Health Check Strategy
```
Every 60 seconds (background):
  1. Test each provider with lightweight prompt
  2. Record latency & success
  3. Mark unhealthy if: failed 3x or latency > 30s
  4. Maintain health state in Redis (shared across instances)

On request:
  1. Only route to healthy providers
  2. Skip unhealthy in rotation
  3. Re-test unhealthy every 300s
  4. If all unhealthy: use degraded mode
```

### Degraded Mode
```
If all providers down:
  1. Use cached responses (if available)
  2. Use local LLM (if running)
  3. Return error with retry hint (Phase 5: queue for retry)

This prevents complete system failure
```

---

## Placement in Architecture

### Before Phase 2
- Create LLM Pool service
- Integrate with Epoch Mind (replace direct Claude calls)
- Add CLI tool for management
- Test with 2-3 providers
- Document setup

### Phase 2 Integration
- Agents use LLM Pool instead of direct API calls
- Main Monitoring AI uses pool for routing
- All agent requests go through pool (unified tracking)

### Docker Compose Update
```yaml
services:
  # ... existing services ...

  llm-pool:
    build: ./services/llm-pool
    ports: ["3003:3000"]
    environment:
      - DATABASE_URL=postgresql://...
      - REDIS_URL=redis://redis:6379
      - CLAUDE_API_KEY=${CLAUDE_API_KEY}
      - TOGETHER_API_KEY=${TOGETHER_API_KEY}
      - LLM_POOL_STRATEGY=primary
    depends_on:
      - postgres
      - redis
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/health"]
```

---

## Modules to Create

### 1. Core LLM Pool Service
- `services/llm-pool/src/`
  - `index.ts` - Express server
  - `pool.ts` - Pool manager
  - `router.ts` - Request router
  - `providers/` - Provider adapters
  - `cache.ts` - Response caching
  - `metrics.ts` - Usage tracking

### 2. CLI Tool
- `cli/llm-pool-cli/`
  - `commands/` - Command handlers
  - `config.ts` - Configuration management
  - `interactive.ts` - Setup wizard
  - `index.ts` - CLI entry point

### 3. Provider Adapters
- `services/llm-pool/src/providers/`
  - `base.ts` - Abstract base
  - `claude.ts` - Claude API
  - `claude-browser.ts` - Browser API
  - `together.ts` - Together.ai
  - `groq.ts` - Groq API
  - `openai.ts` - OpenAI
  - `local.ts` - Local LLM

---

## Timeline

**Pre-Phase 2 (This Week):**
- ✅ Design complete (this doc)
- Build core service & CLI
- Integrate 2-3 providers
- Test failover logic

**Phase 2 (Weeks 4-5):**
- Integrate with Epoch Mind
- Add agent support
- Test with real agents

**Phase 3 (Weeks 7+):**
- Add more providers as needed
- Cost optimization tuning
- Performance optimization

---

## Benefits for Project Epoch

1. **Resilience** - Never dependent on single provider
2. **Cost Control** - Mix free & paid, optimize routing
3. **Scalability** - Can add providers without code changes
4. **Flexibility** - CLI-based configuration
5. **Observability** - Track usage per provider, per agent
6. **Quality** - Agents pick best provider per task

---

## Decision Point

**Should we build this before Phase 2?**

✅ **YES - Recommended because:**
- Phase 2 agents need reliable LLM access
- 24/7 autonomous operation needs redundancy
- Better to have now than retrofit later
- Cost management becomes critical with multiple agents
- Easy to integrate with Epoch Mind immediately

**Estimated effort:**
- Core service: 2-3 days
- CLI tool: 1 day
- Providers: 1 day each (2-3 providers initially)
- Testing: 1 day
- **Total: ~1 week**

---

## Questions?

1. Should we use docker-compose v2 for better orchestration?
2. Cache implementation: Redis or in-memory?
3. Rate limiting: per-agent or global?
4. Which providers to implement first?

---

**Decision needed:** Implement LLM Pool before Phase 2?
