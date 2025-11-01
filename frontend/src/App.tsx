import React, { useState, useEffect, useRef } from "react";
import axios from "axios";

interface Project {
  id: string;
  name: string;
  status: string;
  progress?: number;
  created_at: string;
  tasks: any[];
}

interface Activity {
  id: string;
  timestamp: string;
  event_type: string;
  description: string;
  metadata?: any;
}

function App() {
  const [idea, setIdea] = useState("");
  const [projects, setProjects] = useState<Project[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  // WebSocket connection
  useEffect(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    const ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      console.log("🔌 WebSocket connected");
      setIsConnected(true);
    };

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        if (message.event === "idea-processed") {
          // Refresh projects and activities
          fetchProjects();
          fetchActivities();
        }
      } catch (error) {
        console.error("Error parsing WebSocket message:", error);
      }
    };

    ws.onclose = () => {
      console.log("🔌 WebSocket disconnected");
      setIsConnected(false);
    };

    ws.onerror = (error) => {
      console.error("WebSocket error:", error);
    };

    wsRef.current = ws;

    return () => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    };
  }, []);

  // Fetch projects
  const fetchProjects = async () => {
    try {
      const response = await axios.get("/api/dashboard/projects");
      setProjects(response.data);
    } catch (error) {
      console.error("Error fetching projects:", error);
    }
  };

  // Fetch activities
  const fetchActivities = async () => {
    try {
      const response = await axios.get("/api/dashboard/activity-feed");
      setActivities(response.data);
    } catch (error) {
      console.error("Error fetching activities:", error);
    }
  };

  // Initial load
  useEffect(() => {
    fetchProjects();
    fetchActivities();

    // Poll for updates every 10 seconds
    const interval = setInterval(() => {
      fetchProjects();
      fetchActivities();
    }, 10000);

    return () => clearInterval(interval);
  }, []);

  // Handle idea submission
  const handleSubmitIdea = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!idea.trim()) {
      setMessage({ type: "error", text: "Please enter an idea" });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      const response = await axios.post("/api/dashboard/ideas", { idea });

      if (response.data.decision === "no-go") {
        setMessage({
          type: "error",
          text: `Idea declined: ${response.data.reasoning}`,
        });
      } else {
        setMessage({
          type: "success",
          text: `Idea accepted! Alignment score: ${response.data.alignment_score}%. Project ID: ${response.data.project_id}`,
        });
        setIdea("");
        fetchProjects();
        fetchActivities();
      }
    } catch (error: any) {
      const errorMessage = error.response?.data?.detail || error.message || "Failed to submit idea";
      setMessage({ type: "error", text: errorMessage });
      console.error("Error submitting idea:", error);
    } finally {
      setLoading(false);
    }
  };

  // Format timestamp
  const formatTime = (date: Date | string) => {
    const d = typeof date === "string" ? new Date(date) : date;
    return d.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  };

  const formatDate = (date: Date | string) => {
    const d = typeof date === "string" ? new Date(date) : date;
    return d.toLocaleDateString();
  };

  return (
    <div className="app">
      <header className="header">
        <div className="container">
          <h1>
            🧠 Project Epoch
            {isConnected && (
              <span style={{ fontSize: "0.875rem" }}>
                ✅ Connected
              </span>
            )}
          </h1>
          <p className="subtitle">
            Autonomous Vision-Execution System | Control Room
          </p>
        </div>
      </header>

      <div className="container">
        {/* Idea Submission */}
        <section className="section">
          <h2>📝 Log a New Idea</h2>

          {message && (
            <div className={`${message.type}-message`}>{message.text}</div>
          )}

          <form onSubmit={handleSubmitIdea}>
            <div className="form-group">
              <label htmlFor="idea">Describe your idea</label>
              <textarea
                id="idea"
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                placeholder="Enter your idea in plain text... (e.g., 'Build a TypeScript SDK for real-time data streaming')"
                disabled={loading}
              />
            </div>

            <button type="submit" disabled={loading}>
              {loading ? (
                <>
                  <span className="loading"></span> Processing...
                </>
              ) : (
                "Submit Idea"
              )}
            </button>
          </form>
        </section>

        {/* Active Projects */}
        <section className="section">
          <h2>
            🚀 Active Projects ({projects.length})
          </h2>

          {projects.length === 0 ? (
            <p style={{ color: "var(--text-muted)" }}>
              No active projects yet. Submit an idea to get started!
            </p>
          ) : (
            <div className="project-list">
              {projects.map((project) => (
                <div key={project.id} className="project-card">
                  <span className={`status ${project.status.toLowerCase()}`}>
                    {project.status.replace("-", " ")}
                  </span>
                  <h3>{project.name}</h3>

                  <div className="progress-bar">
                    <div
                      className="progress-bar-fill"
                      style={{ width: `${project.progress || 0}%` }}
                    ></div>
                  </div>

                  <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>
                    <div>Progress: {project.progress || 0}%</div>
                    <div>Tasks: {project.tasks.length}</div>
                    <div>
                      Created:{" "}
                      {formatDate(project.created_at)}{" "}
                      {formatTime(project.created_at)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Activity Feed */}
        <section className="section">
          <h2>📊 Live Activity Feed</h2>

          {activities.length === 0 ? (
            <p style={{ color: "var(--text-muted)" }}>
              No activities yet. Log an idea to see the system in action!
            </p>
          ) : (
            <div className="activity-feed">
              {activities.slice(0, 20).map((activity) => (
                <div key={activity.id} className="activity-item">
                  <div>
                    <div style={{ fontWeight: 600 }}>{activity.event_type}</div>
                    <div className="description">{activity.description}</div>
                  </div>
                  <div className="timestamp">{formatTime(activity.timestamp)}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* System Status */}
        <section className="section">
          <h2>⚙️ System Status</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem" }}>
            <div>
              <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>
                WebSocket Connection
              </div>
              <div style={{ marginTop: "0.5rem" }}>
                {isConnected ? (
                  <span style={{ color: "var(--success-color)" }}>✅ Connected</span>
                ) : (
                  <span style={{ color: "var(--error-color)" }}>❌ Disconnected</span>
                )}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>
                Active Projects
              </div>
              <div style={{ marginTop: "0.5rem", fontSize: "1.25rem", fontWeight: "bold" }}>
                {projects.length}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>
                Recent Activities
              </div>
              <div style={{ marginTop: "0.5rem", fontSize: "1.25rem", fontWeight: "bold" }}>
                {activities.length}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export default App;
