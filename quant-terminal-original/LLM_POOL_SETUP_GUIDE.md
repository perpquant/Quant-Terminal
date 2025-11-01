# LLM API Pool - Setup & Usage Guide

**Status:** Ready for use
**Version:** 0.1.0
**Port:** 3003

---

## Quick Start

### 1. Enable LLM Pool in .env

```bash
# Make sure these are set in your .env file:
CLAUDE_API_KEY=sk-...              # Your Claude API key
TOGETHER_API_KEY=                  # (Optional) Together.ai key
CLAUDE_BROWSER_URL=http://gigamind:8000  # (Optional) Browser API
LLM_POOL_STRATEGY=primary          # primary | round-robin | cost-optimized
```

### 2. Start the services

```bash
docker-compose up
```

The LLM Pool will start automatically on port 3003.

### 3. Verify it's working

```bash
curl http://localhost:3003/health

# Should return:
# {"status":"healthy","service":"llm-pool",...}
```

### 4. List providers

```bash
# Using CLI
npx llm-pool provider list

# Using API
curl http://localhost:3003/api/llm-pool/providers
```

---

## Configuration

### Environment Variables

**Core Configuration:**
```bash
LLM_POOL_STRATEGY=primary              # Provider selection strategy
LLM_POOL_TIMEOUT=60                    # Request timeout in seconds
LLM_POOL_MAX_RETRIES=3                 # Number of retry attempts
LLM_POOL_CACHE_ENABLED=true            # Enable response caching
LLM_POOL_CACHE_TTL=3600                # Cache duration in seconds
```

**Provider: Claude API (Official)**
```bash
CLAUDE_API_KEY=sk-...                  # Your Claude API key
CLAUDE_MODEL=claude-3-5-sonnet-20241022  # Model to use
```

**Provider: Claude Browser API (Free)**
```bash
CLAUDE_BROWSER_URL=http://gigamind:8000  # Gigamind service URL
```

**Provider: Together.ai API (Cost-effective)**
```bash
TOGETHER_API_KEY=...                   # Your Together.ai key
TOGETHER_MODEL=meta-llama/Llama-2-70b-chat-hf  # Model choice
```

**Redis (Caching)**
```bash
REDIS_URL=redis://redis:6379
```

### Strategies

**`primary`** (Default)
- Uses first provider by priority
- Falls back to others if primary fails
- Best for reliability
- Recommended

**`round-robin`**
- Rotates through all providers
- Load balancing
- Use if all providers equally reliable

**`cost-optimized`**
- Tries cheapest providers first
- Falls back to expensive if needed
- Best for cost control
- Saves ~70% vs single provider

**`latency-optimized`**
- Selects by response time
- Requires latency tracking
- Best for speed-critical tasks

**`random`**
- Random provider selection
- Use for load balancing
- May cause unpredictable costs

---

## API Usage

### Complete a Prompt

```bash
curl -X POST http://localhost:3003/api/llm-pool/complete \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "Explain machine learning",
    "maxTokens": 500,
    "model": "claude-3-5-sonnet",
    "strategy": "primary"
  }'
```

**Response:**
```json
{
  "text": "Machine learning is...",
  "provider": "claude",
  "model": "claude-3-5-sonnet-20241022",
  "usage": {
    "inputTokens": 10,
    "outputTokens": 150,
    "totalTokens": 160
  },
  "cost": 0.0025,
  "latencyMs": 1250,
  "cacheHit": false,
  "timestamp": "2025-11-01T10:30:00Z"
}
```

### List Providers

```bash
curl http://localhost:3003/api/llm-pool/providers
```

**Response:**
```json
[
  {
    "name": "claude",
    "enabled": true,
    "healthy": true,
    "status": "healthy",
    "priority": 1,
    "latencyMs": 1200,
    "lastCheck": "2025-11-01T10:30:00Z"
  },
  {
    "name": "claude-browser",
    "enabled": true,
    "healthy": true,
    "status": "healthy",
    "priority": 2,
    "latencyMs": 800,
    "lastCheck": "2025-11-01T10:30:00Z"
  }
]
```

### Get Statistics

```bash
curl http://localhost:3003/api/llm-pool/stats
```

**Response:**
```json
{
  "totalRequests": 1000,
  "successfulRequests": 998,
  "failedRequests": 2,
  "successRate": 99.8,
  "avgLatency": 1150,
  "totalCost": 4.50,
  "byProvider": {
    "claude": {
      "requests": 700,
      "successfulRequests": 700,
      "totalTokens": 50000,
      "totalCost": 3.00,
      "avgLatency": 1200
    },
    "claude-browser": {
      "requests": 300,
      "successfulRequests": 298,
      "totalTokens": 15000,
      "totalCost": 0,
      "avgLatency": 800
    }
  }
}
```

### Test Provider Health

```bash
curl -X POST http://localhost:3003/api/llm-pool/providers/test/claude
```

---

## CLI Tool Usage

### List Providers

```bash
npx llm-pool provider list

# Output:
# Name              Status        Priority  Latency (ms)
# claude            ✓ Healthy     1         1200
# claude-browser    ✓ Healthy     2         800
# together          ✓ Healthy     3         1500
```

### Add Provider

```bash
# Interactive
npx llm-pool provider add claude --key "sk-..."

# With options
npx llm-pool provider add together \
  --key "your-key" \
  --priority 3 \
  --type api
```

### Test Provider

```bash
npx llm-pool provider test claude

# Output:
# ✓ claude is healthy
#   Latency: 1200ms
```

### View Statistics

```bash
npx llm-pool stats

# Output:
# 📊 LLM Pool Statistics
#
# Summary:
#   Total Requests: 1000
#   Success Rate: 99.8%
#   Average Latency: 1150ms
#   Total Cost: $4.50
#
# By Provider:
# Provider        Requests  Success  Tokens  Cost
# claude          700       100%     50000   $3.00
# claude-browser  300       99%      15000   $0.00
```

### Check Health

```bash
npx llm-pool health

# Output:
# ✓ LLM Pool is healthy
#   Status: healthy
```

### Initialize Setup

```bash
npx llm-pool init

# Interactive wizard for:
# - Pool URL configuration
# - Provider selection
# - API key setup
```

---

## Using in Services

### In Epoch Mind

```typescript
import { LLMPoolClient } from "../../services/llm-pool/src/client";

const llmPool = new LLMPoolClient(process.env.LLM_POOL_URL);

const response = await llmPool.complete({
  prompt: systemPrompt + userPrompt,
  maxTokens: 1024,
  model: "claude-3-5-sonnet",
  strategy: "primary"
});

console.log(response.text);
```

### In Agents (Phase 2+)

```typescript
import { llmPoolClient } from "../../services/llm-pool/src/client";

class DevAI {
  async generateCode(spec: string) {
    const response = await llmPoolClient.complete({
      prompt: `Generate code: ${spec}`,
      maxTokens: 4096,
      agentId: "dev-ai-1",
      strategy: "cost-optimized"
    });
    return response.text;
  }
}
```

---

## Cost Optimization

### Example Cost Breakdown

**Without optimization:**
- 1000 requests/day all Claude
- Average: $0.005 per request
- Daily cost: $5.00
- Monthly cost: $150.00

**With LLM Pool (70% free):**
- 700 requests via free browser API = $0.00
- 300 requests via Claude = $1.50
- Daily cost: $1.50
- Monthly cost: $45.00
- **Savings: $105/month (70%)**

### Cost-Optimized Strategy

```bash
# Use cost-optimized strategy
LLM_POOL_STRATEGY=cost-optimized

# With this strategy:
# 1. Try free providers first (Claude Browser, Groq free tier)
# 2. If free fails, try next cheapest (Together.ai)
# 3. If those fail, use paid (Claude API)
# 4. Respects daily budget limits (when implemented)
```

---

## Troubleshooting

### LLM Pool not responding

```bash
# Check if service is running
docker ps | grep llm-pool

# Check logs
docker logs epoch-llm-pool

# Test health
curl http://localhost:3003/health
```

### Provider failing

```bash
# Test specific provider
curl -X POST http://localhost:3003/api/llm-pool/providers/test/claude

# Check all providers
curl http://localhost:3003/api/llm-pool/providers

# Check stats
curl http://localhost:3003/api/llm-pool/stats
```

### Redis connection failing

```bash
# Check Redis
docker ps | grep redis

# Test Redis
docker exec epoch-redis redis-cli ping

# Check Redis URL in environment
echo $REDIS_URL
```

### API key issues

```bash
# Make sure .env has correct keys
cat .env | grep CLAUDE_API_KEY
cat .env | grep TOGETHER_API_KEY

# Verify in docker
docker exec epoch-llm-pool env | grep API_KEY
```

### Caching issues

```bash
# Disable cache to test
LLM_POOL_CACHE_ENABLED=false

# Clear cache (if Redis)
docker exec epoch-redis redis-cli FLUSHDB
```

---

## Monitoring

### Real-time Statistics

```bash
# Get current stats
curl http://localhost:3003/api/llm-pool/stats | jq

# Get usage by provider
curl http://localhost:3003/api/llm-pool/usage?provider=claude | jq
```

### Health Status Dashboard

```bash
# Show all providers and their status
watch -n 5 'curl -s http://localhost:3003/api/llm-pool/providers | jq'
```

### Cost Tracking

```bash
# Get monthly cost estimate
curl http://localhost:3003/api/llm-pool/stats | jq '.byProvider[] | {provider: .name, totalCost}'
```

---

## Adding More Providers

### Add Groq API (Free tier)

1. Get API key from https://console.groq.com
2. Create new provider adapter at `services/llm-pool/src/providers/groq.ts`
3. Add to `services/llm-pool/src/providers/index.ts`
4. Update pool initialization in `services/llm-pool/src/pool.ts`
5. Add environment variable to .env.example
6. Restart LLM Pool

### Custom Endpoint

```bash
# For reverse-engineered or custom APIs
LLM_POOL_CUSTOM_URL=http://my-llm-api:5000
LLM_POOL_CUSTOM_AUTH_HEADER="Authorization: Bearer token"
```

---

## Performance Tips

### 1. Use cost-optimized strategy
```bash
LLM_POOL_STRATEGY=cost-optimized
```
Saves 70% on costs by routing to free providers first.

### 2. Enable caching
```bash
LLM_POOL_CACHE_ENABLED=true
LLM_POOL_CACHE_TTL=3600
```
Caches responses for 1 hour, reduces duplicate requests.

### 3. Adjust retry count
```bash
LLM_POOL_MAX_RETRIES=3  # Increase for reliability
LLM_POOL_MAX_RETRIES=1  # Decrease for speed
```

### 4. Monitor latency
```bash
curl http://localhost:3003/api/llm-pool/stats | jq '.avgLatency'
```
Use latency-optimized strategy if latency is critical.

### 5. Use primary strategy for reliability
```bash
LLM_POOL_STRATEGY=primary
```
Ensures first provider is always tried first, best for production.

---

## Integration Checklist

- [ ] LLM Pool service running (`docker ps | grep llm-pool`)
- [ ] Redis running (`docker ps | grep redis`)
- [ ] All environment variables set (Claude key, etc.)
- [ ] Health check passing (`curl http://localhost:3003/health`)
- [ ] At least 1 provider configured
- [ ] Provider health check passing (`curl http://localhost:3003/api/llm-pool/providers`)
- [ ] Epoch Mind integrated with LLM Pool
- [ ] Stats showing requests (`curl http://localhost:3003/api/llm-pool/stats`)
- [ ] Caching working (check Redis with `redis-cli`)
- [ ] Cost tracking visible

---

## Next Steps

1. **Now:** LLM Pool is operational, replacing direct Claude calls
2. **Phase 2:** Agents will use LLM Pool for all LLM requests
3. **Phase 3:** Add more specialized providers as needed
4. **Phase 4:** Cost optimization with budget controls
5. **Phase 5:** ML-based provider selection

---

## Support

For issues or questions:
1. Check logs: `docker logs epoch-llm-pool`
2. Test health: `curl http://localhost:3003/health`
3. Review configuration: `cat .env | grep LLM_POOL`

---

**LLM Pool is ready to serve all Project Epoch LLM needs with resilience, cost optimization, and flexibility.**
