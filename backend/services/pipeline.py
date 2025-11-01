from typing import Dict, Any
from uuid import uuid4
from datetime import datetime
from motor.motor_asyncio import AsyncIOMotorDatabase
from services.epoch_mind import EpochMindService

class PipelineOrchestrator:
    def __init__(self, db: AsyncIOMotorDatabase, epoch_mind: EpochMindService):
        self.db = db
        self.epoch_mind = epoch_mind
    
    async def process_idea(self, idea: str) -> Dict[str, Any]:
        """Process an idea through the complete pipeline"""
        idea_id = str(uuid4())
        
        try:
            # Step 1: Log the idea
            await self.db.ideas.insert_one({
                "id": idea_id,
                "text": idea,
                "decision": None,
                "alignment_score": None,
                "reasoning": None,
                "project_id": None,
                "created_at": datetime.utcnow(),
                "analyzed_at": None
            })
            
            # Log activity
            await self._log_activity(
                "idea_logged",
                f"New idea received: {idea[:50]}...",
                {"idea_id": idea_id}
            )
            
            # Step 2: Analyze with Epoch Mind
            print(f"[Pipeline] Analyzing idea {idea_id}")
            analysis = await self.epoch_mind.analyze_idea(idea)
            
            # Update idea with analysis
            await self.db.ideas.update_one(
                {"id": idea_id},
                {
                    "$set": {
                        "decision": analysis["decision"],
                        "alignment_score": analysis["alignment_score"],
                        "reasoning": analysis["reasoning"],
                        "analyzed_at": datetime.utcnow()
                    }
                }
            )
            
            # Log activity
            await self._log_activity(
                "idea_analyzed",
                f"Idea analyzed: {analysis['decision']} (score: {analysis['alignment_score']})",
                {
                    "idea_id": idea_id,
                    "decision": analysis["decision"],
                    "alignment_score": analysis["alignment_score"]
                }
            )
            
            # Step 3: If "go", create project and tasks
            project_id = None
            if analysis["decision"] == "go":
                project_id = await self._create_project(idea_id, idea, analysis)
                
                # Update idea with project_id
                await self.db.ideas.update_one(
                    {"id": idea_id},
                    {"$set": {"project_id": project_id}}
                )
            
            return {
                "idea_id": idea_id,
                "decision": analysis["decision"],
                "alignment_score": analysis["alignment_score"],
                "reasoning": analysis["reasoning"],
                "project_id": project_id,
                "metadata": analysis["metadata"]
            }
            
        except Exception as e:
            print(f"[Pipeline] Error processing idea: {str(e)}")
            await self._log_activity(
                "error",
                f"Error processing idea: {str(e)}",
                {"idea_id": idea_id, "error": str(e)}
            )
            raise
    
    async def _create_project(self, idea_id: str, idea: str, analysis: Dict[str, Any]) -> str:
        """Create a project from a "go" idea"""
        project_id = str(uuid4())
        
        # Create project name from idea
        project_name = idea[:50] if len(idea) < 50 else idea[:47] + "..."
        
        # Insert project
        await self.db.projects.insert_one({
            "id": project_id,
            "name": project_name,
            "description": idea,
            "status": "active",
            "idea_id": idea_id,
            "created_at": datetime.utcnow(),
            "updated_at": datetime.utcnow()
        })
        
        # Log activity
        await self._log_activity(
            "project_created",
            f"Project created: {project_name}",
            {"project_id": project_id, "idea_id": idea_id}
        )
        
        # Create tasks for recommended agents
        for i, agent_type in enumerate(analysis.get("recommended_agents", [])):
            task_id = str(uuid4())
            await self.db.tasks.insert_one({
                "id": task_id,
                "project_id": project_id,
                "title": f"{agent_type} work",
                "description": f"Task for {agent_type} to work on {project_name}",
                "status": "pending",
                "agent_type": agent_type,
                "created_at": datetime.utcnow(),
                "completed_at": None
            })
        
        # Log activity
        await self._log_activity(
            "tasks_created",
            f"Created {len(analysis.get('recommended_agents', []))} tasks for project",
            {"project_id": project_id, "task_count": len(analysis.get("recommended_agents", []))}
        )
        
        return project_id
    
    async def _log_activity(self, event_type: str, description: str, metadata: Dict[str, Any]):
        """Log an activity"""
        await self.db.activity_logs.insert_one({
            "id": str(uuid4()),
            "event_type": event_type,
            "description": description,
            "metadata": metadata,
            "timestamp": datetime.utcnow()
        })