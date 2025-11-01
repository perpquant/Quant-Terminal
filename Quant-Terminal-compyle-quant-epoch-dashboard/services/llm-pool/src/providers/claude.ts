/**
 * Claude API Provider (Official)
 * Uses @anthropic-ai/sdk
 */

import Anthropic from "@anthropic-ai/sdk";
import {
  CompleteRequest,
  CompleteResponse,
  HealthCheckResult,
  ProviderConfig,
  ProviderError,
} from "../types";
import { LLMProvider } from "./base";

export class ClaudeProvider extends LLMProvider {
  private client: Anthropic;
  private model: string = "claude-3-5-sonnet-20241022";

  constructor(config: ProviderConfig) {
    super(config);
    this.validateConfig();
    this.client = new Anthropic({
      apiKey: config.apiKey || process.env.CLAUDE_API_KEY,
    });
    if (config.model) {
      this.model = config.model;
    }
  }

  async complete(request: CompleteRequest): Promise<CompleteResponse> {
    const startTime = Date.now();

    try {
      const response = await this.executeWithTimeout(
        this.client.messages.create({
          model: this.model,
          max_tokens: request.maxTokens || this.maxTokens,
          messages: [
            {
              role: "user",
              content: request.prompt,
            },
          ],
          temperature: request.temperature,
          top_p: request.topP,
        }),
        60000 // 60 second timeout
      );

      const textContent = response.content.find(
        (block) => block.type === "text"
      );
      if (!textContent || textContent.type !== "text") {
        throw new ProviderError("No text content in Claude response", this.name);
      }

      const latencyMs = Date.now() - startTime;
      const cost = this.calculateCost(
        response.usage.input_tokens,
        response.usage.output_tokens
      );

      return {
        text: textContent.text,
        provider: this.name,
        model: this.model,
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          totalTokens:
            response.usage.input_tokens + response.usage.output_tokens,
        },
        cost,
        latencyMs,
        cacheHit: false,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes("timeout")) {
          throw new ProviderError(`Claude timeout: ${error.message}`, this.name, 504);
        }
        throw new ProviderError(`Claude error: ${error.message}`, this.name);
      }
      throw error;
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const startTime = Date.now();

    try {
      await this.executeWithTimeout(
        this.client.messages.create({
          model: this.model,
          max_tokens: 10,
          messages: [
            {
              role: "user",
              content: "ping",
            },
          ],
        }),
        10000 // 10 second health check timeout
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
    if (!this.config.apiKey && !process.env.CLAUDE_API_KEY) {
      throw new Error("Claude API key is required");
    }
  }
}
