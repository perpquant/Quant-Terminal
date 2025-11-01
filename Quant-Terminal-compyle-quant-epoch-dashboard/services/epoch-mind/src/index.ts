import express, { Request, Response } from "express";
import cors from "cors";
import axios from "axios";
import { PrismaClient } from "@prisma/client";
import * as dotenv from "dotenv";
import { v4 as uuidv4 } from "uuid";

dotenv.config();

const app = express();
const prisma = new PrismaClient();

// LLM Pool client
const LLM_POOL_URL = process.env.LLM_POOL_URL || "http://localhost:3003";
const llmPool = axios.create({
  baseURL: LLM_POOL_URL,
  timeout: 70000, // Pool has 60s timeout, add buffer
});

app.use(cors());
app.use(express.json());

const PORT = process.env.EPOCH_MIND_PORT || 3001;

// Health check endpoint
app.get("/health", (req: Request, res: Response) => {
  res.json({ status: "healthy", service: "epoch-mind" });
});

// Analyze idea against Visionary's vision
app.post("/api/epoch-mind/analyze-idea", async (req: Request, res: Response) => {
  const requestId = uuidv4();
  try {
    const { idea, context } = req.body;

    if (!idea || typeof idea !== "string") {
      return res.status(400).json({ error: "Idea text is required" });
    }

    // Load seed data from database
    const seed = await prisma.epochSeed.findFirst();
    if (!seed) {
      return res.status(500).json({ error: "Epoch Mind seed data not found" });
    }

    const seedRules = JSON.parse(seed.decision_rules_json);
    const pastProjects = JSON.parse(seed.past_projects_json);

    // Build prompt for Claude
    const systemPrompt = `You are the Epoch Mind - the strategic brain of an autonomous vision-execution system.
Your role is to analyze new ideas against the Visionary's core vision, values, and decision rules.

Mission: ${seed.mission_statement}

Values:
${seed.values.map((v: string) => `- ${v}`).join("\n")}

Interests:
${seed.interests.map((i: string) => `- ${i}`).join("\n")}

Decision Rules:
Accept ideas that match: ${seedRules.accept.join(", ")}
Reject ideas that match: ${seedRules.reject.join(", ")}
Investigate ideas that match: ${seedRules.investigate.join(", ")}

Past Aligned Projects:
${pastProjects.aligned.map((p: any) => `- ${p.name}: ${p.reason}`).join("\n")}

Past Misaligned Projects:
${pastProjects.misaligned.map((p: any) => `- ${p.name}: ${p.reason}`).join("\n")}

Respond with a JSON object:
{
  "decision": "go" | "no-go",
  "alignment_score": 0-100,
  "reasoning": "Brief explanation",
  "project_template": "suggested template name",
  "recommended_agents": ["Agent type 1", "Agent type 2"]
}`;

    const userPrompt = `Analyze this idea against my vision:

Idea: "${idea}"

${context ? `Context: ${context}` : ""}

Respond with valid JSON only, no markdown formatting.`;

    // Call LLM Pool instead of direct Claude API
    console.log(
      `[Epoch Mind] Routing analysis to LLM Pool (request ${requestId})`
    );

    const llmResponse = await llmPool.post("/api/llm-pool/complete", {
      prompt: systemPrompt + "\n\n" + userPrompt,
      maxTokens: 1024,
      strategy: "primary", // Use primary strategy (Claude first, fallback to others)
      agentId: "epoch-mind",
      requestId: requestId,
    });

    const responseText = llmResponse.data.text;
    const provider = llmResponse.data.provider;
    const cost = llmResponse.data.cost;
    const latencyMs = llmResponse.data.latencyMs;

    console.log(
      `[Epoch Mind] Got response from ${provider} in ${latencyMs}ms (cost: $${cost.toFixed(4)})`
    );

    // Parse JSON response
    let analysis;
    try {
      analysis = JSON.parse(responseText);
    } catch {
      // If response didn't return JSON, try to extract it
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error("Could not parse LLM response as JSON");
      }
      analysis = JSON.parse(jsonMatch[0]);
    }

    // Log decision
    await prisma.decisionLog.create({
      data: {
        question: `Analyze idea: "${idea}"`,
        recommendation: analysis.decision,
        reasoning: analysis.reasoning,
        alternatives: JSON.stringify(analysis.recommended_agents || []),
        context: JSON.stringify({
          idea,
          context,
          provider,
          requestId,
          cost,
          latencyMs,
        }),
      },
    });

    res.json({
      decision: analysis.decision,
      alignment_score: analysis.alignment_score,
      reasoning: analysis.reasoning,
      project_template: analysis.project_template || "default",
      recommended_agents: analysis.recommended_agents || [
        "Research AI",
        "Dev AI",
        "Test AI",
      ],
      metadata: {
        provider,
        cost,
        latencyMs,
        requestId,
      },
    });
  } catch (error) {
    console.error(`[Epoch Mind] Error analyzing idea (${requestId}):`, error);

    // Check if it's an LLM Pool error
    if (axios.isAxiosError(error)) {
      if (error.response?.status === 503) {
        return res.status(503).json({
          error: "LLM Pool unavailable - all providers failed",
          requestId,
        });
      }
      if (error.response?.status === 504) {
        return res.status(504).json({
          error: "LLM Pool timeout - request took too long",
          requestId,
        });
      }
    }

    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : "Failed to analyze idea with Epoch Mind",
      requestId,
    });
  }
});

// Decision oracle - answer strategic questions
app.post("/api/epoch-mind/decide", async (req: Request, res: Response) => {
  const requestId = uuidv4();
  try {
    const { question, context } = req.body;

    if (!question || typeof question !== "string") {
      return res.status(400).json({ error: "Question is required" });
    }

    const seed = await prisma.epochSeed.findFirst();
    if (!seed) {
      return res.status(500).json({ error: "Epoch Mind seed data not found" });
    }

    const systemPrompt = `You are the Epoch Mind - provide strategic guidance and recommendations.
Mission: ${seed.mission_statement}
Values: ${seed.values.join(", ")}`;

    const userPrompt = `${question}${context ? `\n\nContext: ${JSON.stringify(context)}` : ""}

Respond with JSON:
{
  "recommendation": "Your recommendation",
  "reasoning": "Why",
  "alternatives": ["Option 1", "Option 2"]
}`;

    // Call LLM Pool instead of direct Claude API
    console.log(
      `[Epoch Mind] Routing decision to LLM Pool (request ${requestId})`
    );

    const llmResponse = await llmPool.post("/api/llm-pool/complete", {
      prompt: systemPrompt + "\n\n" + userPrompt,
      maxTokens: 1024,
      strategy: "primary",
      agentId: "epoch-mind",
      requestId: requestId,
    });

    const responseText = llmResponse.data.text;
    const provider = llmResponse.data.provider;
    const cost = llmResponse.data.cost;

    console.log(`[Epoch Mind] Got decision from ${provider}`);

    // Parse JSON response
    let decision;
    try {
      decision = JSON.parse(responseText);
    } catch {
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error("Could not parse response as JSON");
      }
      decision = JSON.parse(jsonMatch[0]);
    }

    // Log decision
    await prisma.decisionLog.create({
      data: {
        question,
        recommendation: decision.recommendation,
        reasoning: decision.reasoning,
        alternatives: JSON.stringify(decision.alternatives || []),
        context: JSON.stringify({ context, provider, requestId, cost }),
      },
    });

    res.json({
      ...decision,
      metadata: {
        provider,
        cost,
        requestId,
      },
    });
  } catch (error) {
    console.error(`[Epoch Mind] Error making decision (${requestId}):`, error);

    // Check if it's an LLM Pool error
    if (axios.isAxiosError(error)) {
      if (error.response?.status === 503) {
        return res.status(503).json({
          error: "LLM Pool unavailable - all providers failed",
          requestId,
        });
      }
    }

    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : "Failed to make decision with Epoch Mind",
      requestId,
    });
  }
});

// Startup
const startServer = async () => {
  try {
    // Test database connection
    await prisma.epochSeed.findFirst();
    console.log("✅ Database connected");

    // Test LLM Pool connection
    try {
      await llmPool.get("/health");
      console.log(`✅ LLM Pool connected (${LLM_POOL_URL})`);
    } catch (error) {
      console.warn(
        `⚠️  LLM Pool unavailable at ${LLM_POOL_URL} - will fail when analyzing ideas`
      );
    }

    app.listen(PORT, () => {
      console.log(`🧠 Epoch Mind running on port ${PORT}`);
      console.log(`   API: http://localhost:${PORT}/api/epoch-mind/*`);
      console.log(
        `   Using LLM Pool at: ${LLM_POOL_URL}`
      );
    });
  } catch (error) {
    console.error("Failed to start Epoch Mind:", error);
    process.exit(1);
  }
};

startServer();

// Graceful shutdown
process.on("SIGTERM", async () => {
  console.log("SIGTERM received, shutting down...");
  await prisma.$disconnect();
  process.exit(0);
});
