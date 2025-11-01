/**
 * Abstract LLM Provider Base Class
 */

import { v4 as uuidv4 } from "uuid";
import {
  CompleteRequest,
  CompleteResponse,
  HealthCheckResult,
  ProviderConfig,
  UsageRecord,
  ProviderError,
  TimeoutError,
} from "../types";

export abstract class LLMProvider {
  name: string;
  type: "api" | "browser" | "local";
  enabled: boolean;
  priority: number;
  maxTokens: number;
  costPer1kTokens: number;

  protected config: ProviderConfig;
  protected lastHealthCheck: { timestamp: number; healthy: boolean } = {
    timestamp: 0,
    healthy: false,
  };

  constructor(config: ProviderConfig) {
    this.name = config.name;
    this.type = config.type;
    this.enabled = config.enabled;
    this.priority = config.priority;
    this.maxTokens = config.maxTokens || 4096;
    this.costPer1kTokens = config.costPer1kTokens || 0;
    this.config = config;
  }

  /**
   * Complete a prompt request
   */
  abstract complete(request: CompleteRequest): Promise<CompleteResponse>;

  /**
   * Check provider health
   */
  abstract healthCheck(): Promise<HealthCheckResult>;

  /**
   * Get provider status (uses cached health check)
   */
  async isHealthy(cacheMaxAge: number = 60000): Promise<boolean> {
    const now = Date.now();
    if (now - this.lastHealthCheck.timestamp < cacheMaxAge) {
      return this.lastHealthCheck.healthy;
    }

    try {
      const result = await this.healthCheck();
      this.lastHealthCheck = {
        timestamp: now,
        healthy: result.healthy,
      };
      return result.healthy;
    } catch (error) {
      this.lastHealthCheck = {
        timestamp: now,
        healthy: false,
      };
      return false;
    }
  }

  /**
   * Format prompt with system message if applicable
   */
  protected formatPrompt(request: CompleteRequest): string {
    return request.prompt;
  }

  /**
   * Calculate cost from token usage
   */
  protected calculateCost(inputTokens: number, outputTokens: number): number {
    // Assume 4 input tokens = 1 output token cost ratio (Claude standard)
    const totalCost =
      (inputTokens / 1000) * this.costPer1kTokens * 0.25 +
      (outputTokens / 1000) * this.costPer1kTokens;
    return Math.round(totalCost * 10000) / 10000;
  }

  /**
   * Execute request with timeout
   */
  protected async executeWithTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number
  ): Promise<T> {
    return Promise.race([
      promise,
      new Promise<T>((_, reject) =>
        setTimeout(
          () => reject(new TimeoutError(this.name, timeoutMs)),
          timeoutMs
        )
      ),
    ]);
  }

  /**
   * Create usage record for tracking
   */
  protected createUsageRecord(
    response: CompleteResponse,
    agentId?: string,
    requestId?: string
  ): UsageRecord {
    return {
      id: uuidv4(),
      providerId: this.name.toLowerCase(),
      providerName: this.name,
      timestamp: new Date().toISOString(),
      model: response.model,
      inputTokens: response.usage.inputTokens,
      outputTokens: response.usage.outputTokens,
      totalTokens: response.usage.totalTokens,
      cost: response.cost,
      latencyMs: response.latencyMs,
      success: true,
      agentId: agentId,
      requestId: requestId,
      cacheHit: response.cacheHit,
    };
  }

  /**
   * Validate configuration
   */
  protected validateConfig(): void {
    if (!this.name) {
      throw new Error("Provider name is required");
    }
  }
}
