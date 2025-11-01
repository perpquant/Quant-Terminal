from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from contextlib import asynccontextmanager
from typing import List, Dict, Any
import os
from dotenv import load_dotenv
from uuid import uuid4
from datetime import datetime

from models.schemas import (
    IdeaRequest, IdeaAnalysisResponse, DecisionRequest, DecisionResponse,
    CompleteRequest, CompleteResponse, ProjectStatus, TaskStatus
)
from services.llm_pool import llm_pool
from services.epoch_mind import EpochMindService
from services.pipeline import PipelineOrchestrator

load_dotenv()

# MongoDB connection
MONGO_URL = os.getenv("MONGO_URL", "mongodb://localhost:27017")
MONGO_DB_NAME = os.getenv("MONGO_DB_NAME", "epoch_db")

# Database client
db_client: AsyncIOMotorClient = None
db = None

# Services
epoch_mind_service = None
pipeline_orchestrator = None

# WebSocket connections
websocket_connections: List[WebSocket] = []

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    global db_client, db, epoch_mind_service, pipeline_orchestrator
    
    print("🚀 Starting Epoch System...")
    
    # Connect to MongoDB
    db_client = AsyncIOMotorClient(MONGO_URL)
    db = db_client[MONGO_DB_NAME]
    print(f"✅ Connected to MongoDB at {MONGO_URL}")
    
    # Initialize services
    epoch_mind_service = EpochMindService(db)
    pipeline_orchestrator = PipelineOrchestrator(db, epoch_mind_service)
    print("✅ Services initialized")
    
    # Seed data if not exists
    await seed_initial_data()
    
    yield
    
    # Shutdown
    print("👋 Shutting down...")
    if db_client:
        db_client.close()

app = FastAPI(
    title="Project Epoch API",
    description="Autonomous Vision-Execution System",
    version="1.0.0",
    lifespan=lifespan
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Health check
@app.get("/health")
async def health_check():
    return {"status": "healthy", "service": "epoch-system"}

# WebSocket endpoint for real-time updates
@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    websocket_connections.append(websocket)
    print(f"🔌 WebSocket client connected (total: {len(websocket_connections)})")
    
    try:
        while True:
            # Keep connection alive
            await websocket.receive_text()
    except WebSocketDisconnect:
        websocket_connections.remove(websocket)
        print(f"🔌 WebSocket client disconnected (remaining: {len(websocket_connections)})")

async def broadcast_update(event: str, data: Dict[str, Any]):
    """Broadcast update to all WebSocket clients"""
    import json
    message = json.dumps({"event": event, "data": data})
    
    disconnected = []
    for ws in websocket_connections:
        try:
            await ws.send_text(message)
        except:
            disconnected.append(ws)
    
    # Remove disconnected clients
    for ws in disconnected:
        if ws in websocket_connections:
            websocket_connections.remove(ws)

# =============================================================================
# LLM POOL ENDPOINTS
# =============================================================================

@app.post("/api/llm-pool/complete", response_model=CompleteResponse)
async def llm_pool_complete(request: CompleteRequest):
    """Complete a prompt using the LLM pool"""
    try:
        result = await llm_pool.complete(
            prompt=request.prompt,
            max_tokens=request.maxTokens,
            strategy=request.strategy
        )
        return CompleteResponse(
            text=result["text"],
            provider=result["provider"],
            cost=result["cost"],
            latencyMs=result["latencyMs"],
            requestId=request.requestId
        )
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"LLM Pool error: {str(e)}")

@app.get("/api/llm-pool/providers")
async def get_llm_providers():
    """Get health status of all LLM providers"""
    return await llm_pool.get_health()

@app.get("/api/llm-pool/stats")
async def get_llm_stats():
    """Get LLM pool statistics"""
    return llm_pool.get_stats()

# =============================================================================
# EPOCH MIND ENDPOINTS
# =============================================================================

@app.post("/api/epoch-mind/analyze-idea", response_model=IdeaAnalysisResponse)
async def analyze_idea(request: IdeaRequest):
    """Analyze an idea against the Visionary's vision"""
    try:
        result = await epoch_mind_service.analyze_idea(request.idea, request.context)
        return IdeaAnalysisResponse(**result)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Analysis error: {str(e)}")

@app.post("/api/epoch-mind/decide", response_model=DecisionResponse)
async def make_decision(request: DecisionRequest):
    """Get a strategic decision from Epoch Mind"""
    try:
        result = await epoch_mind_service.make_decision(request.question, request.context)
        return DecisionResponse(**result)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Decision error: {str(e)}")

# =============================================================================
# PIPELINE ENDPOINTS
# =============================================================================

@app.post("/api/pipeline/ideas")
async def process_idea(request: IdeaRequest):
    """Process an idea through the pipeline"""
    try:
        result = await pipeline_orchestrator.process_idea(request.idea)
        
        # Broadcast to WebSocket clients
        await broadcast_update("idea-processed", {
            "idea_id": result["idea_id"],
            "decision": result["decision"],
            "alignment_score": result["alignment_score"]
        })
        
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Pipeline error: {str(e)}")

@app.get("/api/pipeline/projects")
async def get_projects():
    """Get all projects"""
    projects_cursor = db.projects.find().sort("created_at", -1).limit(100)
    projects = []
    
    async for project in projects_cursor:
        # Remove MongoDB _id field
        project.pop("_id", None)
        
        # Get tasks for this project
        tasks_cursor = db.tasks.find({"project_id": project["id"]})
        tasks = []
        async for task in tasks_cursor:
            task.pop("_id", None)
            tasks.append(task)
        
        project["tasks"] = tasks
        
        # Calculate progress
        completed = sum(1 for t in tasks if t["status"] == "completed")
        project["progress"] = round((completed / max(len(tasks), 1)) * 100)
        
        projects.append(project)
    
    return projects

@app.get("/api/pipeline/activity")
async def get_activity():
    """Get activity log"""
    activities = await db.activity_logs.find().sort("timestamp", -1).limit(50).to_list(50)
    return activities

# =============================================================================
# DASHBOARD ENDPOINTS
# =============================================================================

@app.get("/api/dashboard/health")
async def dashboard_health():
    """Health check for dashboard"""
    return {
        "dashboard": "healthy",
        "services": {
            "llm_pool": llm_pool.get_stats(),
            "database": "connected"
        }
    }

@app.post("/api/dashboard/ideas")
async def log_idea(request: IdeaRequest):
    """Log a new idea (calls pipeline)"""
    return await process_idea(request)

@app.get("/api/dashboard/projects")
async def get_all_projects():
    """Get all projects with tasks"""
    return await get_projects()

@app.get("/api/dashboard/projects/{project_id}")
async def get_project(project_id: str):
    """Get a specific project"""
    project = await db.projects.find_one({"id": project_id})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    # Add tasks and ideas
    project["tasks"] = await db.tasks.find({"project_id": project_id}).to_list(100)
    project["ideas"] = await db.ideas.find({"project_id": project_id}).to_list(100)
    
    return project

@app.get("/api/dashboard/activity-feed")
async def get_activity_feed():
    """Get activity feed"""
    return await get_activity()

@app.get("/api/dashboard/ideas")
async def get_all_ideas():
    """Get all ideas"""
    ideas = await db.ideas.find().sort("created_at", -1).to_list(100)
    return ideas

# =============================================================================
# SEED DATA
# =============================================================================

async def seed_initial_data():
    """Seed initial data if database is empty"""
    existing_seed = await db.epoch_seeds.find_one()
    
    if not existing_seed:
        print("📦 Seeding initial data...")
        
        seed_data = {
            "id": str(uuid4()),
            "mission_statement": "Transform ideas into published products autonomously, 24/7/365, with complete traceability and minimal human intervention.",
            "values": [
                "Autonomous execution",
                "100% traceability",
                "Quality over speed",
                "Continuous learning",
                "Efficient resource use"
            ],
            "interests": [
                "AI and Machine Learning",
                "Developer Tools",
                "Automation Systems",
                "Distributed Systems",
                "Data Analytics"
            ],
            "decision_rules": {
                "accept": [
                    "Aligns with developer tools or AI",
                    "Solves real pain points",
                    "Has clear technical feasibility",
                    "Matches interests and values"
                ],
                "reject": [
                    "Requires extensive manual work",
                    "Outside core interests",
                    "Unclear business value",
                    "Too complex for autonomous execution"
                ],
                "investigate": [
                    "Novel but unproven technology",
                    "Requires market research",
                    "Needs technical validation"
                ]
            },
            "past_projects": {
                "aligned": [
                    {"name": "API Documentation Generator", "reason": "Developer tool, clear value"},
                    {"name": "ML Model Deployment Pipeline", "reason": "AI/ML, automation"}
                ],
                "misaligned": [
                    {"name": "Social Media App", "reason": "Outside interests, high manual work"},
                    {"name": "E-commerce Platform", "reason": "Too complex, manual operations"}
                ]
            },
            "created_at": datetime.utcnow()
        }
        
        await db.epoch_seeds.insert_one(seed_data)
        print("✅ Seed data created")
    else:
        print("✅ Seed data already exists")

if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", 8001))
    uvicorn.run("server:app", host="0.0.0.0", port=port, reload=True)
