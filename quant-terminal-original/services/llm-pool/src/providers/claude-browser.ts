/**
 * Claude Browser API Provider (Reverse-engineered)
 * Access via gigamind or direct browser proxy
 */

import axios, { AxiosInstance } from "axios";
import {
  CompleteRequest,
  CompleteResponse,
  HealthCheckResult,
  ProviderConfig,
  ProviderError,
} from "../types";
import { LLMProvider } from "./base";

export class ClaudeBrowserProvider extends LLMProvider {
  private client: AxiosInstance;
  private baseUrl: string;
  private model: string = "claude-3-5-sonnet";

  constructor(config: ProviderConfig) {
    super(config);
    this.validateConfig();

    this.baseUrl =
      config.baseUrl || process.env.CLAUDE_BROWSER_URL || "http://localhost:8000";
    this.costPer1kTokens = 0; // Free tier

    this.client = axios.create({
      baseURL: this.baseUrl,
      timeout: 60000,
    });

    if (config.model) {
      this.model = config.model;
    }
  }

  async complete(request: CompleteRequest): Promise<CompleteResponse> {
    const startTime = Date.now();

    try {
      const response = await this.executeWithTimeout(
        this.client.post("/api/complete", {
          prompt: request.prompt,
          maxTokens: request.maxTokens || this.maxTokens,
          model: this.model,
          temperature: request.temperature || 0.7,
          topP: request.topP,
        }),
        60000
      );

      const { text, tokens, cost } = response.data;

      if (!text) {
        throw new ProviderError("No text in browser API response", this.name);
      }

      const latencyMs = Date.now() - startTime;
      const finalCost = cost || 0; // Browser API is free

      return {
        text,
        provider: this.name,
        model: this.model,
        usage: {
          inputTokens: tokens?.input || 0,
          outputTokens: tokens?.output || 0,
          totalTokens: (tokens?.input || 0) + (tokens?.output || 0),
        },
        cost: finalCost,
        latencyMs,
        cacheHit: false,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes("timeout")) {
          throw new ProviderError(
            `Claude Browser timeout: ${error.message}`,
            this.name,
            504
          );
        }
        if (error.message.includes("ECONNREFUSED")) {
          throw new ProviderError(
            `Claude Browser unavailable: ${this.baseUrl}`,
            this.name,
            503
          );
        }
        throw new ProviderError(
          `Claude Browser error: ${error.message}`,
          this.name
        );
      }
      throw error;
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const startTime = Date.now();

    try {
      await this.executeWithTimeout(
        this.client.get("/health"),
        5000 // Quick health check
      );

      const latencyMs = Date.now() - startTime;

      return {
        healthy: true,
        latencyMs,
      };
    } catch (error) {
      const latencyMs = Date.now() - startTime;
      return {
        healthy: false,
        latencyMs,
        error: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }

  protected validateConfig(): void {
    super.validateConfig();
    if (
      !this.config.baseUrl &&
      !process.env.CLAUDE_BROWSER_URL
    ) {
      throw new Error("Claude Browser URL is required");
    }
  }
}
