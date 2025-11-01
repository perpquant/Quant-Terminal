import express, { Request, Response } from "express";
import cors from "cors";
import axios from "axios";
import { PrismaClient } from "@prisma/client";
import * as dotenv from "dotenv";
import { simpleGit, SimpleGit } from "simple-git";
import { v4 as uuidv4 } from "uuid";

dotenv.config();

const app = express();
const prisma = new PrismaClient();
const PORT = process.env.PIPELINE_PORT || 3002;
const EPOCH_MIND_URL = process.env.EPOCH_MIND_URL || "http://localhost:3001";
const GITEA_API_URL = process.env.GITEA_API_URL || "http://localhost:3010";

// LLM Pool client
const LLM_POOL_URL = process.env.LLM_POOL_URL || "http://localhost:3003";
const llmPool = axios.create({
  baseURL: LLM_POOL_URL,
  timeout: 70000, // Pool has 60s timeout, add buffer
});

app.use(cors());
app.use(express.json());

// Health check endpoint
app.get("/health", (req: Request, res: Response) => {
  res.json({ status: "healthy", service: "pipeline-orchestrator" });
});

// Utility functions
async function generateProjectName(idea: string): Promise<string> {
  // Convert idea text to a project slug
  const slug = idea
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .substring(0, 50);
  return `project-${Date.now()}-${slug}`;
}

async function createProjectInGitea(
  projectName: string,
  description: string
): Promise<string> {
  try {
    // Create repo via Gitea API
    const response = await axios.post(
      `${GITEA_API_URL}/api/v1/user/repos`,
      {
        name: projectName,
        description,
        private: true,
        auto_init: true,
        readme: "Default",
      },
      {
        headers: {
          Authorization: `token ${process.env.GITEA_ADMIN_TOKEN || "test-token"}`,
        },
      }
    );

    return response.data.clone_url;
  } catch (error) {
    console.error("Error creating repo in Gitea:", error);
    // For MVP, create a local git repo as fallback
    const localPath = `/tmp/git-repos/${projectName}`;
    const git: SimpleGit = simpleGit(localPath);
    await git.init().then(() => git.addConfig("user.email", "epoch@local"));
    return localPath;
  }
}

async function generateTasks(
  idea: string,
  recommendedAgents: string[]
): Promise<any[]> {
  const requestId = uuidv4();
  try {
    const userPrompt = `You are an expert project manager. Break down this idea into specific, actionable tasks for an autonomous team.

Idea: "${idea}"

Recommended agent types available: ${recommendedAgents.join(", ")}

Generate a JSON array of 3-7 tasks. Each task should have:
- id (task-001, task-002, etc)
- name (concise title)
- description (what needs to be done)
- assigned_agent (which agent type from the recommended list)
- priority (low, medium, high)
- success_criteria (array of measurable criteria)
- dependencies (array of task IDs this depends on, empty if none)
- estimated_complexity (low, medium, high)

Example format:
[
  {
    "id": "task-001",
    "name": "Research Market",
    "description": "...",
    "assigned_agent": "Research AI",
    "priority": "high",
    "success_criteria": ["Found 10+ competitors", "Analyzed pricing models"],
    "dependencies": [],
    "estimated_complexity": "medium"
  }
]

Respond with valid JSON array only, no markdown.`;

    console.log(
      `[Pipeline] Routing task generation to LLM Pool (request ${requestId})`
    );

    const llmResponse = await llmPool.post("/api/llm-pool/complete", {
      prompt: userPrompt,
      maxTokens: 2048,
      strategy: "primary",
      agentId: "pipeline-orchestrator",
      requestId: requestId,
    });

    const responseText = llmResponse.data.text;
    const provider = llmResponse.data.provider;
    const cost = llmResponse.data.cost;
    const latencyMs = llmResponse.data.latencyMs;

    console.log(
      `[Pipeline] Got task generation from ${provider} in ${latencyMs}ms (cost: $${cost.toFixed(4)})`
    );

    let tasks;
    try {
      tasks = JSON.parse(responseText);
    } catch {
      const jsonMatch = responseText.match(/\[[\s\S]*\]/);
      if (!jsonMatch) {
        throw new Error("Could not parse tasks as JSON");
      }
      tasks = JSON.parse(jsonMatch[0]);
    }

    return tasks;
  } catch (error) {
    console.error(`[Pipeline] Error generating tasks (${requestId}):`, error);

    // Check if it's an LLM Pool error
    if (axios.isAxiosError(error)) {
      if (error.response?.status === 503) {
        console.warn(
          `[Pipeline] LLM Pool unavailable - all providers failed, using default tasks`
        );
      }
      if (error.response?.status === 504) {
        console.warn(
          `[Pipeline] LLM Pool timeout - request took too long, using default tasks`
        );
      }
    }

    // Return default tasks for MVP
    return [
      {
        id: "task-001",
        name: "Research & Planning",
        description: "Research the idea and create a detailed plan",
        assigned_agent: "Research AI",
        priority: "high",
        success_criteria: ["Research completed", "Plan documented"],
        dependencies: [],
        estimated_complexity: "medium",
      },
      {
        id: "task-002",
        name: "Design",
        description: "Create design and mockups",
        assigned_agent: "Design AI",
        priority: "high",
        success_criteria: ["Mockups created", "Design specs documented"],
        dependencies: [],
        estimated_complexity: "medium",
      },
      {
        id: "task-003",
        name: "Development",
        description: "Implement the core functionality",
        assigned_agent: "Dev AI",
        priority: "high",
        success_criteria: [
          "Code implemented",
          "Passes linting",
          "Type safe",
        ],
        dependencies: ["task-001", "task-002"],
        estimated_complexity: "high",
      },
      {
        id: "task-004",
        name: "Testing",
        description: "Write tests and verify functionality",
        assigned_agent: "Test AI",
        priority: "high",
        success_criteria: [">80% coverage", "All tests pass"],
        dependencies: ["task-003"],
        estimated_complexity: "medium",
      },
      {
        id: "task-005",
        name: "Documentation",
        description: "Create comprehensive documentation",
        assigned_agent: "Docs AI",
        priority: "medium",
        success_criteria: ["README complete", "API docs generated"],
        dependencies: ["task-003"],
        estimated_complexity: "low",
      },
    ];
  }
}

// Main endpoint: Log an idea
app.post("/api/pipeline/ideas", async (req: Request, res: Response) => {
  try {
    const { idea } = req.body;

    if (!idea || typeof idea !== "string" || idea.trim().length === 0) {
      return res.status(400).json({ error: "Idea text is required" });
    }

    console.log(`📝 New idea received: "${idea}"`);

    // Step 1: Log the idea in database
    const ideaRecord = await prisma.idea.create({
      data: {
        text: idea,
        decision: "pending",
      },
    });

    // Log activity
    await prisma.activityLog.create({
      data: {
        actor: "System",
        action: "Idea logged",
        resource_type: "Idea",
        resource_id: ideaRecord.id,
        details: JSON.stringify({ idea_text: idea }),
      },
    });

    console.log(`✅ Idea logged with ID: ${ideaRecord.id}`);

    // Step 2: Call Epoch Mind for analysis
    console.log("🧠 Sending to Epoch Mind for analysis...");

    let analysisResult;
    try {
      const analysisResponse = await axios.post(
        `${EPOCH_MIND_URL}/api/epoch-mind/analyze-idea`,
        { idea, context: "new-project" },
        { timeout: 65000 }
      );
      analysisResult = analysisResponse.data;
    } catch (error) {
      console.error("Epoch Mind analysis failed:", error);
      return res.status(502).json({
        error: "Failed to analyze idea with Epoch Mind",
        idea_id: ideaRecord.id,
      });
    }

    console.log(`✅ Analysis complete: ${analysisResult.decision}`);

    // Step 3: Update idea record with analysis
    await prisma.idea.update({
      where: { id: ideaRecord.id },
      data: {
        decision: analysisResult.decision,
        alignment_score: analysisResult.alignment_score,
        epoch_mind_reasoning: analysisResult.reasoning,
      },
    });

    // Log activity
    await prisma.activityLog.create({
      data: {
        actor: "Epoch Mind",
        action: "Analyzed idea",
        resource_type: "Idea",
        resource_id: ideaRecord.id,
        details: JSON.stringify({
          decision: analysisResult.decision,
          alignment_score: analysisResult.alignment_score,
        }),
      },
    });

    // If no-go, return early
    if (analysisResult.decision === "no-go") {
      console.log("❌ Idea declined by Epoch Mind");
      return res.json({
        idea_id: ideaRecord.id,
        decision: "no-go",
        alignment_score: analysisResult.alignment_score,
        reasoning: analysisResult.reasoning,
        project_id: null,
      });
    }

    // Step 4: Create project in Internal Git
    console.log("📁 Creating project in Internal Git...");
    const projectName = await generateProjectName(idea);
    const gitRepoUrl = await createProjectInGitea(projectName, idea);

    const project = await prisma.project.create({
      data: {
        name: projectName,
        idea_id: ideaRecord.id,
        description: idea,
        git_repo_url: gitRepoUrl,
        status: "planning",
        alignment_score: analysisResult.alignment_score,
      },
    });

    // Update idea with project link
    await prisma.idea.update({
      where: { id: ideaRecord.id },
      data: { project_id: project.id },
    });

    console.log(`✅ Project created: ${projectName}`);

    // Log activity
    await prisma.activityLog.create({
      data: {
        actor: "System",
        action: "Project created",
        resource_type: "Project",
        resource_id: project.id,
        details: JSON.stringify({ project_name: projectName }),
      },
    });

    // Step 5: Generate tasks
    console.log("📋 Generating tasks...");
    const tasksList = await generateTasks(
      idea,
      analysisResult.recommended_agents
    );

    // Create task records
    for (const taskDef of tasksList) {
      await prisma.task.create({
        data: {
          project_id: project.id,
          title: taskDef.name,
          description: taskDef.description,
          status: "pending",
          assigned_agent_id: null, // Will be assigned by Main Monitoring AI in Phase 2
          success_criteria: JSON.stringify(taskDef.success_criteria || []),
          priority: taskDef.priority || "medium",
        },
      });
    }

    console.log(`✅ Created ${tasksList.length} tasks`);

    // Log activity
    await prisma.activityLog.create({
      data: {
        actor: "System",
        action: "Tasks generated",
        resource_type: "Project",
        resource_id: project.id,
        details: JSON.stringify({ task_count: tasksList.length }),
      },
    });

    // Update project status
    await prisma.project.update({
      where: { id: project.id },
      data: { status: "in-progress" },
    });

    console.log(`✅ Pipeline complete for project: ${projectName}`);

    res.json({
      idea_id: ideaRecord.id,
      decision: "go",
      alignment_score: analysisResult.alignment_score,
      reasoning: analysisResult.reasoning,
      project_id: project.id,
      project_name: projectName,
      task_count: tasksList.length,
    });
  } catch (error) {
    console.error("Pipeline error:", error);
    res.status(500).json({
      error:
        error instanceof Error ? error.message : "Pipeline processing failed",
    });
  }
});

// Get all projects
app.get("/api/pipeline/projects", async (req: Request, res: Response) => {
  try {
    const projects = await prisma.project.findMany({
      include: { tasks: true, ideas: true },
      orderBy: { created_at: "desc" },
    });
    res.json(projects);
  } catch (error) {
    console.error("Error fetching projects:", error);
    res.status(500).json({ error: "Failed to fetch projects" });
  }
});

// Get project details
app.get(
  "/api/pipeline/projects/:id",
  async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const project = await prisma.project.findUnique({
        where: { id },
        include: { tasks: true, ideas: true },
      });

      if (!project) {
        return res.status(404).json({ error: "Project not found" });
      }

      res.json(project);
    } catch (error) {
      console.error("Error fetching project:", error);
      res.status(500).json({ error: "Failed to fetch project" });
    }
  }
);

// Get activity log
app.get("/api/pipeline/activity", async (req: Request, res: Response) => {
  try {
    const activities = await prisma.activityLog.findMany({
      orderBy: { timestamp: "desc" },
      take: 100,
    });
    res.json(activities);
  } catch (error) {
    console.error("Error fetching activity log:", error);
    res.status(500).json({ error: "Failed to fetch activity log" });
  }
});

// Startup
const startServer = async () => {
  try {
    await prisma.epochSeed.findFirst();
    console.log("✅ Database connected");

    // Test LLM Pool connection
    try {
      await llmPool.get("/health");
      console.log(`✅ LLM Pool connected (${LLM_POOL_URL})`);
    } catch (error) {
      console.warn(
        `⚠️  LLM Pool unavailable at ${LLM_POOL_URL} - will use default tasks when generating`
      );
    }

    app.listen(PORT, () => {
      console.log(`⚙️  Pipeline Orchestrator running on port ${PORT}`);
      console.log(`   Using LLM Pool at: ${LLM_POOL_URL}`);
    });
  } catch (error) {
    console.error("Failed to start Pipeline Orchestrator:", error);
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
