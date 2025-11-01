/**
 * LLM Pool Request Router
 * Handles provider selection, fallback, and retry logic
 */

import {
  CompleteRequest,
  CompleteResponse,
  ProviderStrategy,
  ProviderError,
  AllProvidersFailedError,
} from "./types";
import { LLMProvider } from "./providers/base";

export class LLMRouter {
  constructor(private providers: Map<string, LLMProvider>) {}

  /**
   * Route request to best available provider
   */
  async route(
    request: CompleteRequest,
    strategy: ProviderStrategy,
    maxRetries: number = 3
  ): Promise<CompleteResponse> {
    // If specific provider requested, try it first
    if (request.provider) {
      const provider = this.providers.get(request.provider);
      if (!provider) {
        throw new ProviderError(
          `Provider ${request.provider} not found`,
          request.provider,
          404
        );
      }
      return this.executeWithFallback(request, [provider], maxRetries);
    }

    // Select providers based on strategy
    const selectedProviders = this.selectProviders(strategy);

    if (selectedProviders.length === 0) {
      throw new ProviderError("No providers available", "none", 503);
    }

    return this.executeWithFallback(request, selectedProviders, maxRetries);
  }

  /**
   * Select providers based on strategy
   */
  private selectProviders(strategy: ProviderStrategy): LLMProvider[] {
    const enabledProviders = Array.from(this.providers.values()).filter(
      (p) => p.enabled
    );

    if (enabledProviders.length === 0) {
      return [];
    }

    switch (strategy) {
      case "primary":
        // Sort by priority (lower number = higher priority)
        return enabledProviders.sort((a, b) => a.priority - b.priority);

      case "round-robin":
        // Rotate through all providers (would need state management for true round-robin)
        return enabledProviders.sort(() => Math.random() - 0.5);

      case "cost-optimized":
        // Sort by cost (lower cost first)
        return enabledProviders.sort(
          (a, b) => a.costPer1kTokens - b.costPer1kTokens
        );

      case "latency-optimized":
        // Sort by priority (would ideally track latency)
        return enabledProviders.sort((a, b) => a.priority - b.priority);

      case "random":
        // Random order
        return enabledProviders.sort(() => Math.random() - 0.5);

      default:
        return enabledProviders.sort((a, b) => a.priority - b.priority);
    }
  }

  /**
   * Execute request with fallback to other providers
   */
  private async executeWithFallback(
    request: CompleteRequest,
    providers: LLMProvider[],
    maxRetries: number
  ): Promise<CompleteResponse> {
    const errors = new Map<string, Error>();

    for (const provider of providers) {
      // Check if provider is healthy
      const isHealthy = await provider.isHealthy();
      if (!isHealthy) {
        console.warn(`[LLM Pool] Provider ${provider.name} is unhealthy, skipping`);
        errors.set(provider.name, new Error("Provider unhealthy"));
        continue;
      }

      // Try provider with retries
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          console.log(
            `[LLM Pool] Attempting ${provider.name} (attempt ${attempt}/${maxRetries})`
          );
          const response = await provider.complete(request);
          console.log(`[LLM Pool] Success with ${provider.name}`);
          return response;
        } catch (error) {
          const errorMessage =
            error instanceof Error ? error.message : "Unknown error";
          console.warn(
            `[LLM Pool] ${provider.name} failed (attempt ${attempt}/${maxRetries}): ${errorMessage}`
          );
          errors.set(provider.name, error instanceof Error ? error : new Error(errorMessage));

          // If last attempt, try next provider
          if (attempt === maxRetries) {
            break;
          }

          // Exponential backoff before retry
          const backoffMs = Math.min(1000 * Math.pow(2, attempt - 1), 10000);
          await this.sleep(backoffMs);
        }
      }
    }

    // All providers failed
    console.error(`[LLM Pool] All providers failed:`, errors);
    throw new AllProvidersFailedError(errors);
  }

  /**
   * Helper: Sleep
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Get all providers
   */
  getProviders(): LLMProvider[] {
    return Array.from(this.providers.values());
  }

  /**
   * Add provider to router
   */
  addProvider(provider: LLMProvider): void {
    this.providers.set(provider.name, provider);
  }

  /**
   * Remove provider from router
   */
  removeProvider(name: string): void {
    this.providers.delete(name);
  }

  /**
   * Get provider by name
   */
  getProvider(name: string): LLMProvider | undefined {
    return this.providers.get(name);
  }
}
