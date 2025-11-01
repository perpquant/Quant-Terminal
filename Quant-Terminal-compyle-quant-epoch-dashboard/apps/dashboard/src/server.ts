import express, { Request, Response } from "express";
import cors from "cors";
import { WebSocketServer, WebSocket } from "ws";
import { createServer } from "http";
import axios from "axios";
import { PrismaClient } from "@prisma/client";
import * as dotenv from "dotenv";
import * as path from "path";
import { fileURLToPath } from "url";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const prisma = new PrismaClient();
const PORT = process.env.DASHBOARD_PORT || 3000;
const PIPELINE_URL =
  process.env.PIPELINE_URL || "http://localhost:3002";

app.use(cors());
app.use(express.json());

// HTTP Server with WebSocket support
const httpServer = createServer(app);
const wss = new WebSocketServer({ server: httpServer, path: "/ws" });

// WebSocket client tracking
const wsClients: Set<WebSocket> = new Set();

wss.on("connection", (ws: WebSocket) => {
  console.log("🔌 WebSocket client connected");
  wsClients.add(ws);

  ws.on("close", () => {
    console.log("🔌 WebSocket client disconnected");
    wsClients.delete(ws);
  });

  ws.on("error", (error) => {
    console.error("WebSocket error:", error);
  });
});

// Broadcast to all WebSocket clients
function broadcastUpdate(event: string, data: any) {
  const message = JSON.stringify({ event, data });
  wsClients.forEach((ws) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(message);
    }
  });
}

// Health check endpoint
app.get("/health", (req: Request, res: Response) => {
  res.json({ status: "healthy", service: "dashboard" });
});

// Health checks for dependent services
app.get("/api/dashboard/health", async (req: Request, res: Response) => {
  const healthStatus: any = {
    dashboard: "healthy",
    services: {},
  };

  // Check pipeline
  try {
    await axios.get(`${PIPELINE_URL}/health`, { timeout: 5000 });
    healthStatus.services.pipeline = "healthy";
  } catch {
    healthStatus.services.pipeline = "unhealthy";
  }

  res.json(healthStatus);
});

// Log a new idea (calls Pipeline)
app.post("/api/dashboard/ideas", async (req: Request, res: Response) => {
  try {
    const { idea } = req.body;

    if (!idea || typeof idea !== "string") {
      return res.status(400).json({ error: "Idea text is required" });
    }

    // Call Pipeline Orchestrator
    const response = await axios.post(`${PIPELINE_URL}/api/pipeline/ideas`, {
      idea,
    });

    // Broadcast to WebSocket clients
    broadcastUpdate("idea-logged", {
      idea_id: response.data.idea_id,
      decision: response.data.decision,
      alignment_score: response.data.alignment_score,
    });

    res.json(response.data);
  } catch (error) {
    console.error("Error logging idea:", error);
    res.status(500).json({
      error:
        error instanceof Error ? error.message : "Failed to log idea",
    });
  }
});

// Get all projects
app.get("/api/dashboard/projects", async (req: Request, res: Response) => {
  try {
    const projects = await prisma.project.findMany({
      include: { tasks: true },
      orderBy: { created_at: "desc" },
    });

    // Calculate progress for each project
    const projectsWithProgress = projects.map((project) => {
      const completedTasks = project.tasks.filter(
        (t) => t.status === "completed"
      ).length;
      const progress = Math.round(
        (completedTasks / Math.max(project.tasks.length, 1)) * 100
      );
      return { ...project, progress };
    });

    res.json(projectsWithProgress);
  } catch (error) {
    console.error("Error fetching projects:", error);
    res.status(500).json({ error: "Failed to fetch projects" });
  }
});

// Get project details
app.get(
  "/api/dashboard/projects/:id",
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

// Get activity feed
app.get("/api/dashboard/activity-feed", async (req: Request, res: Response) => {
  try {
    const activities = await prisma.activityLog.findMany({
      orderBy: { timestamp: "desc" },
      take: 50,
    });

    res.json(activities);
  } catch (error) {
    console.error("Error fetching activity feed:", error);
    res.status(500).json({ error: "Failed to fetch activity feed" });
  }
});

// Get ideas
app.get("/api/dashboard/ideas", async (req: Request, res: Response) => {
  try {
    const ideas = await prisma.idea.findMany({
      orderBy: { created_at: "desc" },
      include: { project: true },
    });

    res.json(ideas);
  } catch (error) {
    console.error("Error fetching ideas:", error);
    res.status(500).json({ error: "Failed to fetch ideas" });
  }
});

// Poll for new activities (fallback for WebSocket)
let lastActivityTimestamp = new Date();

app.get("/api/dashboard/activities-since", async (req: Request, res: Response) => {
  try {
    const since = req.query.since ? new Date(req.query.since as string) : lastActivityTimestamp;

    const activities = await prisma.activityLog.findMany({
      where: {
        timestamp: {
          gt: since,
        },
      },
      orderBy: { timestamp: "asc" },
      take: 100,
    });

    if (activities.length > 0) {
      lastActivityTimestamp = activities[activities.length - 1].timestamp;
    }

    res.json(activities);
  } catch (error) {
    console.error("Error fetching new activities:", error);
    res.status(500).json({ error: "Failed to fetch activities" });
  }
});

// Serve static files (React frontend)
app.use(express.static(path.join(__dirname, "public")));

// SPA fallback
app.get("*", (req: Request, res: Response) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Start server
const startServer = async () => {
  try {
    // Test database connection
    await prisma.epochSeed.findFirst();
    console.log("✅ Database connected");

    httpServer.listen(PORT, () => {
      console.log(`📊 Dashboard running on port ${PORT}`);
      console.log(`   UI: http://localhost:${PORT}`);
      console.log(`   WebSocket: ws://localhost:${PORT}/ws`);
    });
  } catch (error) {
    console.error("Failed to start Dashboard:", error);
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
