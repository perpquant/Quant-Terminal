import httpx
import time
import os
from typing import Dict, Any, Optional, List
from datetime import datetime
import json
from dotenv import load_dotenv
from emergentintegrations.llm.chat import LlmChat, UserMessage

# Load environment variables
load_dotenv()

class LLMProvider:
    def __init__(self, name: str, provider_type: str, model: str, api_key: str):
        self.name = name
        self.provider_type = provider_type
        self.model = model
        self.api_key = api_key
        self.healthy = True
        self.last_error = None
        
    async def complete(self, prompt: str, max_tokens: int = 1024) -> Dict[str, Any]:
        start_time = time.time()
        try:
            # Initialize chat with emergentintegrations
            chat = LlmChat(
                api_key=self.api_key,
                session_id=f"llm_pool_{int(time.time())}",
                system_message="You are a helpful AI assistant."
            )
            
            # Set the model
            chat.with_model(self.provider_type, self.model)
            
            # Create message
            user_message = UserMessage(text=prompt)
            
            # Send and get response
            response_text = await chat.send_message(user_message)
            
            latency_ms = int((time.time() - start_time) * 1000)
            
            # Estimate cost (simplified)
            cost = self._estimate_cost(prompt, response_text)
            
            self.healthy = True
            self.last_error = None
            
            return {
                "text": response_text,
                "provider": self.name,
                "model": self.model,
                "latencyMs": latency_ms,
                "cost": cost,
                "success": True
            }
        except Exception as e:
            self.healthy = False
            self.last_error = str(e)
            latency_ms = int((time.time() - start_time) * 1000)
            raise Exception(f"Provider {self.name} failed: {str(e)}")
    
    def _estimate_cost(self, prompt: str, response: str) -> float:
        # Simple token estimation
        input_tokens = len(prompt.split()) * 1.3
        output_tokens = len(response.split()) * 1.3
        
        # Cost per 1M tokens (approximate)
        if "gemini" in self.model.lower():
            return (input_tokens * 0.00015 + output_tokens * 0.0006) / 1000
        elif "gpt" in self.model.lower():
            return (input_tokens * 0.15 + output_tokens * 0.6) / 1000000
        elif "claude" in self.model.lower():
            return (input_tokens * 3.0 + output_tokens * 15.0) / 1000000
        else:
            return 0.001
    
    async def health_check(self) -> Dict[str, Any]:
        try:
            result = await self.complete("Health check", max_tokens=10)
            return {
                "healthy": True,
                "latencyMs": result["latencyMs"],
                "error": None
            }
        except Exception as e:
            return {
                "healthy": False,
                "latencyMs": 0,
                "error": str(e)
            }

class GigamindProvider:
    """Gigamind API Provider for Claude-like responses"""
    def __init__(self, name: str, api_url: str):
        self.name = name
        self.api_url = api_url
        self.healthy = True
        self.last_error = None
        
    async def complete(self, prompt: str, max_tokens: int = 1024) -> Dict[str, Any]:
        start_time = time.time()
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                response = await client.post(
                    self.api_url,
                    json={
                        "messages": [{"role": "user", "content": prompt}],
                        "max_tokens": max_tokens,
                        "model": "claude-3-5-sonnet-20241022"  # Gigamind uses Claude models
                    },
                    headers={"Content-Type": "application/json"}
                )
                
                if response.status_code == 200:
                    data = response.json()
                    latency_ms = int((time.time() - start_time) * 1000)
                    
                    # Extract text from response
                    text = data.get("choices", [{}])[0].get("message", {}).get("content", "")
                    
                    self.healthy = True
                    self.last_error = None
                    
                    return {
                        "text": text,
                        "provider": self.name,
                        "model": "claude-3-5-sonnet-gigamind",
                        "latencyMs": latency_ms,
                        "cost": 0.0,  # Free API
                        "success": True
                    }
                else:
                    raise Exception(f"Gigamind API error: {response.status_code}")
                    
        except Exception as e:
            self.healthy = False
            self.last_error = str(e)
            raise Exception(f"Gigamind provider failed: {str(e)}")
    
    async def health_check(self) -> Dict[str, Any]:
        try:
            result = await self.complete("Health check", max_tokens=10)
            return {
                "healthy": True,
                "latencyMs": result["latencyMs"],
                "error": None
            }
        except Exception as e:
            return {
                "healthy": False,
                "latencyMs": 0,
                "error": str(e)
            }

class LLMPool:
    def __init__(self):
        self.providers: List[LLMProvider | GigamindProvider] = []
        self.stats = {
            "total_requests": 0,
            "successful_requests": 0,
            "failed_requests": 0,
            "total_cost": 0.0
        }
        self._initialize_providers()
    
    def _initialize_providers(self):
        """Initialize LLM providers"""
        emergent_key = os.getenv("EMERGENT_LLM_KEY")
        gigamind_url = os.getenv("GIGAMIND_API_URL", "")
        
        # Add Gemini provider (using Emergent key)
        if emergent_key:
            self.providers.append(
                LLMProvider(
                    name="gemini-primary",
                    provider_type="gemini",
                    model="gemini-2.0-flash",
                    api_key=emergent_key
                )
            )
            print("✅ Gemini provider initialized with Emergent LLM key")
        
        # Add Gigamind provider (free Claude alternative) - only if URL is provided
        if gigamind_url and gigamind_url.strip():
            self.providers.append(GigamindProvider(
                name="gigamind-claude",
                api_url=gigamind_url
            ))
            print("✅ Gigamind provider initialized")
        
        # Add GPT as fallback (using Emergent key)
        if emergent_key:
            self.providers.append(
                LLMProvider(
                    name="gpt-fallback",
                    provider_type="openai",
                    model="gpt-4o-mini",
                    api_key=emergent_key
                )
            )
            print("✅ GPT fallback provider initialized")
    
    async def complete(self, prompt: str, max_tokens: int = 1024, strategy: str = "primary") -> Dict[str, Any]:
        """Complete a prompt using the pool strategy"""
        self.stats["total_requests"] += 1
        
        last_error = None
        
        # Try each provider in order
        for provider in self.providers:
            try:
                print(f"[LLM Pool] Trying provider: {provider.name}")
                result = await provider.complete(prompt, max_tokens)
                
                self.stats["successful_requests"] += 1
                self.stats["total_cost"] += result.get("cost", 0)
                
                return result
                
            except Exception as e:
                print(f"[LLM Pool] Provider {provider.name} failed: {str(e)}")
                last_error = e
                continue
        
        # All providers failed
        self.stats["failed_requests"] += 1
        raise Exception(f"All LLM providers failed. Last error: {last_error}")
    
    async def get_health(self) -> Dict[str, Any]:
        """Get health status of all providers"""
        health_checks = []
        
        for provider in self.providers:
            check = await provider.health_check()
            health_checks.append({
                "name": provider.name,
                "healthy": check["healthy"],
                "latencyMs": check["latencyMs"],
                "error": check.get("error")
            })
        
        return {
            "providers": health_checks,
            "timestamp": datetime.utcnow().isoformat()
        }
    
    def get_stats(self) -> Dict[str, Any]:
        """Get pool statistics"""
        return {
            **self.stats,
            "provider_count": len(self.providers),
            "healthy_providers": sum(1 for p in self.providers if p.healthy)
        }

# Global LLM Pool instance
llm_pool = LLMPool()