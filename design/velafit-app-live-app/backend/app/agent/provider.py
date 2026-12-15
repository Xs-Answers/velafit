from __future__ import annotations

from typing import Any

import httpx

from ..core.config import get_settings


class LLMProviderError(RuntimeError):
    """Upstream model failure. Only this class triggers runtime degraded replies."""


class OpenAICompatibleClient:
    """One network round-trip, one responsibility: call /chat/completions. No tools/no DB here."""

    async def complete(
        self, messages: list[dict[str, Any]], tools_payload: list[dict[str, Any]]
    ) -> tuple[dict[str, Any], str]:
        settings = get_settings()
        model = settings.effective_agent_model
        base_url = settings.effective_agent_base_url
        api_key = settings.effective_agent_key
        if not api_key:
            raise LLMProviderError("LLM api key is not configured")
        is_reasoner = "reasoner" in model.lower() or "r1" in model.lower()
        body: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "tools": tools_payload,
            "tool_choice": "auto",
        }
        if not is_reasoner:
            body["temperature"] = 0.25
        try:
            async with httpx.AsyncClient(timeout=35.0) as client:
                response = await client.post(
                    f"{base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {api_key}"},
                    json=body,
                )
        except httpx.HTTPError as exc:
            raise LLMProviderError(f"LLM network error: {type(exc).__name__}: {exc}") from exc
        if not response.is_success:
            raise LLMProviderError(f"LLM HTTP {response.status_code}: {response.text[:200]}")
        try:
            message = response.json()["choices"][0]["message"]
            if not isinstance(message, dict):
                raise TypeError("message is not an object")
        except Exception as exc:
            raise LLMProviderError(f"LLM returned an invalid completion: {exc}") from exc
        return message, model
