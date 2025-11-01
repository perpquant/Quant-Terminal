/**
 * LLM Pool Manager
 * Central manager for all LLM operations
 */

import { Redis } from "redis";
import { createHash } from "crypto";
import {
  CompleteRequest,
  CompleteResponse,
  PoolStats,
  ProviderStats,
  ProviderHealth,
  PoolConfig,
  ProviderConfig,
  ProviderStrategy,
  UsageRecord,
} from "./types";
import { LLMRouter } from "./router";
import { LLMProvider } from "./providers/base";
import { ClaudeProvider } from "./providers/claude";
import { ClaudeBrowserProvider } from "./providers/claude-browser";
import { TogetherProvider } from "./providers/together";

export class LLMPool {
  private router: LLMRouter;
  private config: PoolConfig;
  private redis?: Redis;
  private stats: Map<string, ProviderStats> = new Map();
  private usageRecords: UsageRecord[] = [];

  constructor(config: PoolConfig, redis?: Redis) {
    this.config = config;
    this.redis = redis;
    this.router = new LLMRouter(new Map());
    this.initializeStats();
  }

  /**
   * Initialize default providers from environment
   */
  async initialize(): Promise<void> {
    console.log("[LLM Pool] Initializing...");

    // Add Claude API if key provided
    if (process.env.CLAUDE_API_KEY) {
      const claudeConfig: ProviderConfig = {
        name: "claude",
        type: "api",
        enabled: true,
        priority: 1,
        apiKey: process.env.CLAUDE_API_KEY,
        model: process.env.CLAUDE_MODEL || "claude-3-5-sonnet-20241022",
        maxTokens: 4096,
        costPer1kTokens: 0.015, // Output tokens (highest price)
      };
      this.addProvider(new ClaudeProvider(claudeConfig));
      console.log("[LLM Pool] Added Claude API provider");
    }

    // Add Claude Browser API if URL provided
    if (process.env.CLAUDE_BROWSER_URL) {
      const browserConfig: ProviderConfig = {
        name: "claude-browser",
        type: "browser",
        enabled: true,
        priority: 2,
        baseUrl: process.env.CLAUDE_BROWSER_URL,
        maxTokens: 4096,
        costPer1kTokens: 0, // Free
      };
      this.addProvider(new ClaudeBrowserProvider(browserConfig));
      console.log("[LLM Pool] Added Claude Browser provider");
    }

    // Add Together.ai if key provided
    if (process.env.TOGETHER_API_KEY) {
      const togetherConfig: ProviderConfig = {
        name: "together",
        type: "api",
        enabled: true,
        priority: 3,
        apiKey: process.env.TOGETHER_API_KEY,
        model: process.env.TOGETHER_MODEL || "meta-llama/Llama-2-70b-chat-hf",
        maxTokens: 4096,
        costPer1kTokens: 0.0002,
      };
      this.addProvider(new TogetherProvider(togetherConfig));
      console.log("[LLM Pool] Added Together.ai provider");
    }

    console.log(
      `[LLM Pool] Initialized with ${this.router.getProviders().length} providers`
    );
  }

  /**
   * Complete a prompt request
   */
  async complete(request: CompleteRequest): Promise<CompleteResponse> {
    // Check cache
    if (this.config.cacheEnabled) {
      const cached = await this.getFromCache(request.prompt);
      if (cached) {
        cached.cacheHit = true;
        return cached;
      }
    }

    // Route to provider(s)
    const response = await this.router.route(
      request,
      request.strategy || this.config.strategy,
      this.config.maxRetries
    );

    // Cache response
    if (this.config.cacheEnabled) {
      await this.cacheResponse(request.prompt, response);
    }

    // Track usage
    await this.trackUsage(response, request.agentId, request.requestId);

    return response;
  }

  /**
   * Get pool statistics
   */
  getStats(): PoolStats {
    let totalRequests = 0;
    let totalCost = 0;
    let totalLatency = 0;

    const byProvider: Record<string, ProviderStats> = {};

    this.stats.forEach((stats, provider) => {
      byProvider[provider] = stats;
      totalRequests += stats.requests;
      totalCost += stats.totalCost;
      totalLatency += stats.totalTokens; // For weighted average
    });

    const successfulRequests = Array.from(this.stats.values()).reduce(
      (sum, s) => sum + s.successfulRequests,
      0
    );

    return {
      totalRequests,
      successfulRequests,
      failedRequests: totalRequests - successfulRequests,
      successRate: totalRequests > 0 ? (successfulRequests / totalRequests) * 100 : 100,
      avgLatency: totalRequests > 0 ? totalLatency / totalRequests : 0,
      totalCost,
      byProvider,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Get provider health status
   */
  async getHealth(): Promise<ProviderHealth[]> {
    const providers = this.router.getProviders();
    const health: ProviderHealth[] = [];

    for (const provider of providers) {
      const healthCheck = await provider.healthCheck();
      health.push({
        name: provider.name,
        enabled: provider.enabled,
        healthy: healthCheck.healthy,
        status: healthCheck.healthy ? "healthy" : "unhealthy",
        lastCheck: new Date().toISOString(),
        latencyMs: healthCheck.latencyMs,
        error: healthCheck.error,
        priority: provider.priority,
      });
    }

    return health;
  }

  /**
   * Add provider
   */
  addProvider(provider: LLMProvider): void {
    this.router.addProvider(provider);
    this.initializeProviderStats(provider.name);
    console.log(`[LLM Pool] Added provider: ${provider.name}`);
  }

  /**
   * Remove provider
   */
  removeProvider(name: string): void {
    this.router.removeProvider(name);
    this.stats.delete(name);
    console.log(`[LLM Pool] Removed provider: ${name}`);
  }

  /**
   * Get all providers
   */
  getProviders(): LLMProvider[] {
    return this.router.getProviders();
  }

  /**
   * Private: Cache response in Redis
   */
  private async cacheResponse(
    prompt: string,
    response: CompleteResponse
  ): Promise<void> {
    if (!this.redis) return;

    try {
      const key = this.getCacheKey(prompt);
      const ttlSeconds = this.config.cacheTtl;
      await this.redis.setEx(
        key,
        ttlSeconds,
        JSON.stringify(response)
      );
    } catch (error) {
      console.warn("[LLM Pool] Cache write failed:", error);
    }
  }

  /**
   * Private: Get response from cache
   */
  private async getFromCache(prompt: string): Promise<CompleteResponse | null> {
    if (!this.redis) return null;

    try {
      const key = this.getCacheKey(prompt);
      const cached = await this.redis.get(key);
      if (cached) {
        return JSON.parse(cached);
      }
    } catch (error) {
      console.warn("[LLM Pool] Cache read failed:", error);
    }

    return null;
  }

  /**
   * Private: Generate cache key from prompt
   */
  private getCacheKey(prompt: string): string {
    const hash = createHash("sha256").update(prompt).digest("hex");
    return `llm-pool:cache:${hash}`;
  }

  /**
   * Private: Track usage statistics
   */
  private async trackUsage(
    response: CompleteResponse,
    agentId?: string,
    requestId?: string
  ): Promise<void> {
    // Update in-memory stats
    const providerName = response.provider;
    const stats = this.stats.get(providerName);
    if (stats) {
      stats.requests++;
      stats.successfulRequests++;
      stats.totalTokens += response.usage.totalTokens;
      stats.totalCost += response.cost;
      stats.avgLatency = Math.round(
        (stats.avgLatency * (stats.requests - 1) + response.latencyMs) /
          stats.requests
      );
      stats.successRate = 100;
    }

    // Store record for persistence
    const record: UsageRecord = {
      id: requestId || "",
      providerId: providerName.toLowerCase(),
      providerName,
      timestamp: new Date().toISOString(),
      model: response.model,
      inputTokens: response.usage.inputTokens,
      outputTokens: response.usage.outputTokens,
      totalTokens: response.usage.totalTokens,
      cost: response.cost,
      latencyMs: response.latencyMs,
      success: true,
      agentId,
      requestId,
      cacheHit: response.cacheHit,
    };

    this.usageRecords.push(record);

    // Trim old records (keep last 1000)
    if (this.usageRecords.length > 1000) {
      this.usageRecords = this.usageRecords.slice(-1000);
    }
  }

  /**
   * Private: Initialize stats for a provider
   */
  private initializeProviderStats(providerName: string): void {
    if (!this.stats.has(providerName)) {
      this.stats.set(providerName, {
        requests: 0,
        successfulRequests: 0,
        failedRequests: 0,
        totalTokens: 0,
        totalCost: 0,
        avgLatency: 0,
        successRate: 100,
      });
    }
  }

  /**
   * Private: Initialize all stats
   */
  private initializeStats(): void {
    this.router.getProviders().forEach((provider) => {
      this.initializeProviderStats(provider.name);
    });
  }

  /**
   * Get usage records
   */
  getUsageRecords(): UsageRecord[] {
    return this.usageRecords;
  }
}
