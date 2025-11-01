/**
 * LLM Pool Type Definitions
 */

export type ProviderStrategy = "primary" | "round-robin" | "cost-optimized" | "latency-optimized" | "random";
export type ProviderType = "api" | "browser" | "local";
export type ProviderStatus = "healthy" | "unhealthy" | "unknown";

/**
 * Request/Response Types
 */
export interface CompleteRequest {
  prompt: string;
  maxTokens?: number;
  model?: string;
  temperature?: number;
  topP?: number;
  provider?: string;
  strategy?: ProviderStrategy;
  agentId?: string;
  requestId?: string;
}

export interface CompleteResponse {
  text: string;
  provider: string;
  model: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  cost: number;
  latencyMs: number;
  cacheHit: boolean;
  timestamp: string;
}

/**
 * Provider Health & Status
 */
export interface ProviderHealth {
  name: string;
  enabled: boolean;
  healthy: boolean;
  status: ProviderStatus;
  lastCheck: string;
  latencyMs: number;
  error?: string;
  priority: number;
}

export interface HealthCheckResult {
  healthy: boolean;
  latencyMs: number;
  error?: string;
}

/**
 * Provider Statistics
 */
export interface ProviderStats {
  requests: number;
  successfulRequests: number;
  failedRequests: number;
  totalTokens: number;
  totalCost: number;
  avgLatency: number;
  successRate: number;
}

export interface PoolStats {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  successRate: number;
  avgLatency: number;
  totalCost: number;
  byProvider: {
    [name: string]: ProviderStats;
  };
  timestamp: string;
}

/**
 * Provider Configuration
 */
export interface ProviderConfig {
  name: string;
  type: ProviderType;
  enabled: boolean;
  priority: number;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  maxTokens?: number;
  costPer1kTokens?: number;
  metadata?: Record<string, any>;
}

export interface PoolConfig {
  strategy: ProviderStrategy;
  timeout: number;
  maxRetries: number;
  cacheEnabled: boolean;
  cacheTtl: number;
}

/**
 * Usage Tracking
 */
export interface UsageRecord {
  id: string;
  providerId: string;
  providerName: string;
  timestamp: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cost: number;
  latencyMs: number;
  success: boolean;
  errorType?: string;
  requestId?: string;
  agentId?: string;
  cacheHit: boolean;
}

/**
 * Error Types
 */
export class LLMPoolError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode: number = 500
  ) {
    super(message);
    this.name = "LLMPoolError";
  }
}

export class ProviderError extends LLMPoolError {
  constructor(
    message: string,
    public provider: string,
    statusCode: number = 502
  ) {
    super(message, "PROVIDER_ERROR", statusCode);
    this.name = "ProviderError";
  }
}

export class TimeoutError extends LLMPoolError {
  constructor(provider: string, timeout: number) {
    super(
      `Provider ${provider} timed out after ${timeout}ms`,
      "TIMEOUT_ERROR",
      504
    );
    this.name = "TimeoutError";
  }
}

export class AllProvidersFailedError extends LLMPoolError {
  constructor(errors: Map<string, Error>) {
    const errorSummary = Array.from(errors.entries())
      .map(([provider, error]) => `${provider}: ${error.message}`)
      .join("; ");
    super(
      `All providers failed: ${errorSummary}`,
      "ALL_PROVIDERS_FAILED",
      503
    );
    this.name = "AllProvidersFailedError";
    this.errors = errors;
  }

  errors: Map<string, Error>;
}

/**
 * Cache Entry
 */
export interface CacheEntry {
  key: string;
  value: CompleteResponse;
  expiresAt: number;
}

/**
 * Rate Limit Info
 */
export interface RateLimitInfo {
  requestsRemaining: number;
  requestsReset: string;
  tokensRemaining: number;
  tokensReset: string;
}
