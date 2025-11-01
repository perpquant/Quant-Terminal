/**
 * Together.ai Provider
 * Access to open source models via Together.ai API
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

export class TogetherProvider extends LLMProvider {
  private client: AxiosInstance;
  private apiKey: string;
  private model: string = "meta-llama/Llama-2-70b-chat-hf";

  constructor(config: ProviderConfig) {
    super(config);
    this.validateConfig();

    this.apiKey = config.apiKey || process.env.TOGETHER_API_KEY || "";
    this.costPer1kTokens = 0.0002; // ~$0.20 per 1M tokens

    this.client = axios.create({
      baseURL: "https://api.together.xyz/v1",
      timeout: 60000,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
      },
    });

    if (config.model) {
      this.model = config.model;
    }
  }

  async complete(request: CompleteRequest): Promise<CompleteResponse> {
    const startTime = Date.now();

    try {
      const response = await this.executeWithTimeout(
        this.client.post("/completions", {
          model: this.model,
          prompt: request.prompt,
          max_tokens: request.maxTokens || this.maxTokens,
          temperature: request.temperature || 0.7,
          top_p: request.topP,
          top_k: 50,
          repetition_penalty: 1,
          stop: ["<end>"],
        }),
        60000
      );

      const { choices, usage } = response.data;

      if (!choices || choices.length === 0) {
        throw new ProviderError("No completion in Together response", this.name);
      }

      const text = choices[0].text || "";
      const latencyMs = Date.now() - startTime;
      const cost = this.calculateCost(
        usage?.prompt_tokens || 0,
        usage?.completion_tokens || 0
      );

      return {
        text,
        provider: this.name,
        model: this.model,
        usage: {
          inputTokens: usage?.prompt_tokens || 0,
          outputTokens: usage?.completion_tokens || 0,
          totalTokens: usage?.total_tokens || 0,
        },
        cost,
        latencyMs,
        cacheHit: false,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes("timeout")) {
          throw new ProviderError(
            `Together.ai timeout: ${error.message}`,
            this.name,
            504
          );
        }
        if (error.message.includes("401")) {
          throw new ProviderError(
            `Together.ai auth failed: Invalid API key`,
            this.name,
            401
          );
        }
        throw new ProviderError(`Together.ai error: ${error.message}`, this.name);
      }
      throw error;
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const startTime = Date.now();

    try {
      await this.executeWithTimeout(
        this.client.post("/completions", {
          model: this.model,
          prompt: "ping",
          max_tokens: 5,
          temperature: 0.1,
        }),
        10000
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
    if (!this.config.apiKey && !process.env.TOGETHER_API_KEY) {
      throw new Error("Together.ai API key is required");
    }
  }
}
