from typing import Dict, Any, Optional
import json
from uuid import uuid4
from datetime import datetime
from motor.motor_asyncio import AsyncIOMotorDatabase
from services.llm_pool import llm_pool

class EpochMindService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.db = db
        self.llm_pool = llm_pool
    
    async def analyze_idea(self, idea: str, context: Optional[str] = None) -> Dict[str, Any]:
        """Analyze an idea against the Visionary's vision"""
        request_id = str(uuid4())
        
        # Load seed data
        seed = await self.db.epoch_seeds.find_one()
        if not seed:
            raise Exception("Epoch Mind seed data not found")
        
        decision_rules = seed.get("decision_rules", {})
        past_projects = seed.get("past_projects", {})
        
        # Build prompt
        system_prompt = f"""You are the Epoch Mind - the strategic brain of an autonomous vision-execution system.
Your role is to analyze new ideas against the Visionary's core vision, values, and decision rules.

Mission: {seed.get('mission_statement', '')}

Values:
{chr(10).join(f"- {v}" for v in seed.get('values', []))}

Interests:
{chr(10).join(f"- {i}" for i in seed.get('interests', []))}

Decision Rules:
Accept ideas that match: {', '.join(decision_rules.get('accept', []))}
Reject ideas that match: {', '.join(decision_rules.get('reject', []))}
Investigate ideas that match: {', '.join(decision_rules.get('investigate', []))}

Past Aligned Projects:
{chr(10).join(f"- {p['name']}: {p['reason']}" for p in past_projects.get('aligned', []))}

Past Misaligned Projects:
{chr(10).join(f"- {p['name']}: {p['reason']}" for p in past_projects.get('misaligned', []))}

Respond with a JSON object:
{{
  "decision": "go" | "no-go",
  "alignment_score": 0-100,
  "reasoning": "Brief explanation",
  "project_template": "suggested template name",
  "recommended_agents": ["Agent type 1", "Agent type 2"]
}}"""
        
        user_prompt = f"""Analyze this idea against my vision:

Idea: "{idea}"

{f'Context: {context}' if context else ''}

Respond with valid JSON only, no markdown formatting."""
        
        print(f"[Epoch Mind] Analyzing idea (request {request_id})")
        
        # Call LLM Pool
        llm_response = await self.llm_pool.complete(
            prompt=system_prompt + "\n\n" + user_prompt,
            max_tokens=1024,
            strategy="primary"
        )
        
        response_text = llm_response["text"]
        provider = llm_response["provider"]
        cost = llm_response["cost"]
        latency_ms = llm_response["latencyMs"]
        
        print(f"[Epoch Mind] Got response from {provider} in {latency_ms}ms (cost: ${cost:.4f})")
        
        # Parse JSON response
        try:
            analysis = json.loads(response_text)
        except:
            # Try to extract JSON
            import re
            json_match = re.search(r'\{[\s\S]*\}', response_text)
            if not json_match:
                raise Exception("Could not parse LLM response as JSON")
            analysis = json.loads(json_match.group(0))
        
        # Log decision
        await self.db.decision_logs.insert_one({
            "id": str(uuid4()),
            "question": f'Analyze idea: "{idea}"',
            "recommendation": analysis.get("decision", "no-go"),
            "reasoning": analysis.get("reasoning", ""),
            "alternatives": analysis.get("recommended_agents", []),
            "context": {
                "idea": idea,
                "context": context,
                "provider": provider,
                "request_id": request_id,
                "cost": cost,
                "latency_ms": latency_ms
            },
            "created_at": datetime.utcnow()
        })
        
        return {
            "decision": analysis.get("decision", "no-go"),
            "alignment_score": analysis.get("alignment_score", 0),
            "reasoning": analysis.get("reasoning", ""),
            "project_template": analysis.get("project_template", "default"),
            "recommended_agents": analysis.get("recommended_agents", ["Research AI", "Dev AI", "Test AI"]),
            "metadata": {
                "provider": provider,
                "cost": cost,
                "latencyMs": latency_ms,
                "requestId": request_id
            }
        }
    
    async def make_decision(self, question: str, context: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """Decision oracle - answer strategic questions"""
        request_id = str(uuid4())
        
        seed = await self.db.epoch_seeds.find_one()
        if not seed:
            raise Exception("Epoch Mind seed data not found")
        
        system_prompt = f"""You are the Epoch Mind - provide strategic guidance and recommendations.
Mission: {seed.get('mission_statement', '')}
Values: {', '.join(seed.get('values', []))}"""
        
        context_str = f'\n\nContext: {json.dumps(context)}' if context else ''
        user_prompt = f"""{question}{context_str}

Respond with JSON:
{{
  "recommendation": "Your recommendation",
  "reasoning": "Why",
  "alternatives": ["Option 1", "Option 2"]
}}"""
        
        print(f"[Epoch Mind] Making decision (request {request_id})")
        
        llm_response = await self.llm_pool.complete(
            prompt=system_prompt + "\n\n" + user_prompt,
            max_tokens=1024,
            strategy="primary"
        )
        
        response_text = llm_response["text"]
        provider = llm_response["provider"]
        cost = llm_response["cost"]
        
        # Parse JSON
        try:
            decision = json.loads(response_text)
        except:
            import re
            json_match = re.search(r'\{[\s\S]*\}', response_text)
            if not json_match:
                raise Exception("Could not parse response as JSON")
            decision = json.loads(json_match.group(0))
        
        # Log decision
        await self.db.decision_logs.insert_one({
            "id": str(uuid4()),
            "question": question,
            "recommendation": decision.get("recommendation", ""),
            "reasoning": decision.get("reasoning", ""),
            "alternatives": decision.get("alternatives", []),
            "context": {
                "context": context,
                "provider": provider,
                "request_id": request_id,
                "cost": cost
            },
            "created_at": datetime.utcnow()
        })
        
        return {
            **decision,
            "metadata": {
                "provider": provider,
                "cost": cost,
                "requestId": request_id
            }
        }