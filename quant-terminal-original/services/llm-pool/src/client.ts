/**
 * LLM Pool Client SDK
 * Use this in other services to access the LLM Pool
 */

import axios, { AxiosInstance } from "axios";
import {
  CompleteRequest,
  CompleteResponse,
  ProviderHealth,
  PoolStats,
  ProviderError,
  AllProvidersFailedError,
} from "./types";

export class LLMPoolClient {
  private client: AxiosInstance;

  constructor(baseUrl: string = process.env.LLM_POOL_URL || "http://localhost:3003") {
    this.client = axios.create({
      baseURL: baseUrl,
      timeout: 70000, // Pool has 60s timeout, add buffer
    });
  }

  /**
   * Complete a prompt via LLM Pool
   */
  async complete(request: CompleteRequest): Promise<CompleteResponse> {
    try {
      const response = await this.client.post("/api/llm-pool/complete", request);
      return response.data;
    } catch (error) {
      throw this.handleError(error);
    }
  }

  /**
   * Get provider list and health
   */
  async getProviders(): Promise<ProviderHealth[]> {
    try {
      const response = await this.client.get("/api/llm-pool/providers");
      return response.data;
    } catch (error) {
      throw this.handleError(error);
    }
  }

  /**
   * Get pool statistics
   */
  async getStats(): Promise<PoolStats> {
    try {
      const response = await this.client.get("/api/llm-pool/stats");
      return response.data;
    } catch (error) {
      throw this.handleError(error);
    }
  }

  /**
   * Test a specific provider
   */
  async testProvider(name: string): Promise<any> {
    try {
      const response = await this.client.post(
        `/api/llm-pool/providers/test/${name}`
      );
      return response.data;
    } catch (error) {
      throw this.handleError(error);
    }
  }

  /**
   * Get health status
   */
  async health(): Promise<any> {
    try {
      const response = await this.client.get("/health");
      return response.data;
    } catch (error) {
      throw this.handleError(error);
    }
  }

  /**
   * Handle errors
   */
  private handleError(error: any): Error {
    if (error.response) {
      const data = error.response.data;
      if (data.errors) {
        return new AllProvidersFailedError(
          new Map(data.details.map((d: any) => [d.provider, new Error(d.error)]))
        );
      }
      if (data.provider) {
        return new ProviderError(data.error, data.provider, error.response.status);
      }
      return new Error(data.error || "Unknown error");
    }
    return error instanceof Error ? error : new Error("Unknown error");
  }
}

// Export singleton instance
export const llmPoolClient = new LLMPoolClient();
