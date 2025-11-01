from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime
from enum import Enum

class ProjectStatus(str, Enum):
    pending = "pending"
    active = "active"
    completed = "completed"
    cancelled = "cancelled"

class TaskStatus(str, Enum):
    pending = "pending"
    in_progress = "in_progress"
    completed = "completed"
    blocked = "blocked"

class Decision(str, Enum):
    go = "go"
    no_go = "no-go"
    investigate = "investigate"

# Database Models
class EpochSeed(BaseModel):
    id: str
    mission_statement: str
    values: List[str]
    interests: List[str]
    decision_rules: Dict[str, List[str]]
    past_projects: Dict[str, List[Dict[str, str]]]
    created_at: datetime = Field(default_factory=datetime.utcnow)

class Idea(BaseModel):
    id: str
    text: str
    decision: Optional[str] = None
    alignment_score: Optional[int] = None
    reasoning: Optional[str] = None
    project_id: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    analyzed_at: Optional[datetime] = None

class Project(BaseModel):
    id: str
    name: str
    description: str
    status: ProjectStatus = ProjectStatus.pending
    idea_id: str
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class Task(BaseModel):
    id: str
    project_id: str
    title: str
    description: str
    status: TaskStatus = TaskStatus.pending
    agent_type: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    completed_at: Optional[datetime] = None

class ActivityLog(BaseModel):
    id: str
    event_type: str
    description: str
    metadata: Optional[Dict[str, Any]] = None
    timestamp: datetime = Field(default_factory=datetime.utcnow)

class DecisionLog(BaseModel):
    id: str
    question: str
    recommendation: str
    reasoning: str
    alternatives: List[str] = []
    context: Optional[Dict[str, Any]] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)

# Request/Response Models
class IdeaRequest(BaseModel):
    idea: str
    context: Optional[str] = None

class IdeaAnalysisResponse(BaseModel):
    decision: str
    alignment_score: int
    reasoning: str
    project_template: str
    recommended_agents: List[str]
    metadata: Dict[str, Any]

class DecisionRequest(BaseModel):
    question: str
    context: Optional[Dict[str, Any]] = None

class DecisionResponse(BaseModel):
    recommendation: str
    reasoning: str
    alternatives: List[str]
    metadata: Dict[str, Any]

class CompleteRequest(BaseModel):
    prompt: str
    maxTokens: int = 1024
    strategy: str = "primary"
    agentId: Optional[str] = None
    requestId: Optional[str] = None

class CompleteResponse(BaseModel):
    text: str
    provider: str
    cost: float
    latencyMs: int
    cached: bool = False
    requestId: Optional[str] = None