/**
 * LLM Pool Service
 * Express server for LLM API Pool
 */

import express, { Request, Response } from "express";
import cors from "cors";
import { createClient } from "redis";
import * as dotenv from "dotenv";
import {
  CompleteRequest,
  PoolConfig,
  LLMPoolError,
  ProviderError,
  AllProvidersFailedError,
} from "./types";
import { LLMPool } from "./pool";

dotenv.config();

const app = express();
const PORT = parseInt(process.env.LLM_POOL_PORT || "3003", 10);

// Middleware
app.use(cors());
app.use(express.json());

// LLM Pool instance
let pool: LLMPool;
let redis: any = undefined;

// Initialize Redis (optional, for caching)
const initRedis = async () => {
  try {
    const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";
    const client = createClient({ url: redisUrl });
    await client.connect();
    console.log("✅ Redis connected");
    return client;
  } catch (error) {
    console.warn("⚠️  Redis unavailable - caching disabled", error);
    return undefined;
  }
};

// Initialize LLM Pool
const initPool = async () => {
  const config: PoolConfig = {
    strategy: (process.env.LLM_POOL_STRATEGY || "primary") as any,
    timeout: parseInt(process.env.LLM_POOL_TIMEOUT || "60", 10) * 1000,
    maxRetries: parseInt(process.env.LLM_POOL_MAX_RETRIES || "3", 10),
    cacheEnabled: process.env.LLM_POOL_CACHE_ENABLED !== "false",
    cacheTtl: parseInt(process.env.LLM_POOL_CACHE_TTL || "3600", 10),
  };

  pool = new LLMPool(config, redis);
  await pool.initialize();
};

/**
 * Health check endpoint
 */
app.get("/health", (req: Request, res: Response) => {
  res.json({
    status: "healthy",
    service: "llm-pool",
    timestamp: new Date().toISOString(),
  });
});

/**
 * POST /api/llm-pool/complete
 * Complete a prompt
 */
app.post("/api/llm-pool/complete", async (req: Request, res: Response) => {
  try {
    const request: CompleteRequest = req.body;

    if (!request.prompt) {
      return res.status(400).json({ error: "Prompt is required" });
    }

    const response = await pool.complete(request);
    res.json(response);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/llm-pool/providers
 * List all providers and their status
 */
app.get("/api/llm-pool/providers", async (req: Request, res: Response) => {
  try {
    const health = await pool.getHealth();
    res.json(health);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/llm-pool/stats
 * Get pool statistics
 */
app.get("/api/llm-pool/stats", (req: Request, res: Response) => {
  try {
    const stats = pool.getStats();
    res.json(stats);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * POST /api/llm-pool/providers/test/:name
 * Test a specific provider
 */
app.post(
  "/api/llm-pool/providers/test/:name",
  async (req: Request, res: Response) => {
    try {
      const { name } = req.params;
      const provider = pool
        .getProviders()
        .find((p) => p.name.toLowerCase() === name.toLowerCase());

      if (!provider) {
        return res.status(404).json({ error: `Provider ${name} not found` });
      }

      const result = await provider.healthCheck();
      res.json({
        provider: name,
        healthy: result.healthy,
        latencyMs: result.latencyMs,
        error: result.error,
      });
    } catch (error) {
      handleError(error, res);
    }
  }
);

/**
 * GET /api/llm-pool/usage
 * Get usage records
 */
app.get("/api/llm-pool/usage", (req: Request, res: Response) => {
  try {
    const records = pool.getUsageRecords();
    const provider = req.query.provider as string | undefined;

    const filtered = provider
      ? records.filter((r) => r.providerName.toLowerCase() === provider.toLowerCase())
      : records;

    res.json(filtered);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * Error handler
 */
function handleError(error: any, res: Response): void {
  console.error("[LLM Pool Error]", error);

  if (error instanceof AllProvidersFailedError) {
    return res.status(503).json({
      error: "All providers failed",
      details: Array.from(error.errors.entries()).map(([provider, err]) => ({
        provider,
        error: err.message,
      })),
    });
  }

  if (error instanceof ProviderError) {
    return res.status(error.statusCode).json({
      error: error.message,
      provider: error.provider,
      code: error.code,
    });
  }

  if (error instanceof LLMPoolError) {
    return res.status(error.statusCode).json({
      error: error.message,
      code: error.code,
    });
  }

  res.status(500).json({
    error: error instanceof Error ? error.message : "Unknown error",
  });
}

/**
 * Start server
 */
const startServer = async () => {
  try {
    console.log("[LLM Pool] Starting...");

    // Connect to Redis
    redis = await initRedis();

    // Initialize pool
    await initPool();

    app.listen(PORT, () => {
      console.log(`🧠 LLM Pool running on port ${PORT}`);
      console.log(
        `   Health: http://localhost:${PORT}/health`
      );
      console.log(`   Complete: POST http://localhost:${PORT}/api/llm-pool/complete`);
      console.log(
        `   Providers: GET http://localhost:${PORT}/api/llm-pool/providers`
      );
      console.log(`   Stats: GET http://localhost:${PORT}/api/llm-pool/stats`);
    });
  } catch (error) {
    console.error("Failed to start LLM Pool:", error);
    process.exit(1);
  }
};

startServer();

// Graceful shutdown
process.on("SIGTERM", async () => {
  console.log("[LLM Pool] SIGTERM received, shutting down...");
  if (redis) {
    await redis.quit();
  }
  process.exit(0);
});
