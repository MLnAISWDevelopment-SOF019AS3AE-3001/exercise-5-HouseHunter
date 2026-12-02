"""HouseHunter agent loop (Exercise 5).

The model decides the next step. The selected mode chooses which tools are
offered. All tools (predict_price, area_info) are listed and called through
the MCP server, which forwards them to the HouseHunter backend.
"""

from __future__ import annotations

import json
import logging
import os
from contextlib import AsyncExitStack
from typing import Any

import hmac
from fastapi import APIRouter, Depends, Header, HTTPException
from openai import OpenAI
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

CHAT_MODEL = "google/gemma-4-31b-it"
AITTA_BASE_URL = "https://aitta-api.csc.fi/openai/v1"
MAX_ROUNDS = 4

# Each value is the tools that mode offers the model.
# predict_price: price per m2 from the deployed model.
# area_info: facts about a postcode area (added when the backend has it).
# model-alone offers none, so the scope rule is tested there.
MODES = {
    "price": ("predict_price",),
    "area": ("area_info",),
    "both": ("predict_price", "area_info"),
    "model-alone": (),
}

# TODO (Carolus): scope rule in your own words.
# What HouseHunter answers, what it declines, and that the price always
# comes from predict_price.
SCOPE_RULE = """
"""

# TODO (Carolus): who HouseHunter is and who it helps, in your own words.
ROLE = """You are HouseHunter.
"""

SYSTEM_PROMPT = f"""{ROLE}
You may use only the tools offered in this turn.
- predict_price returns the price per m2 for a postcode area, house type and year. The price in your answer must be the number the tool returned. Do not invent a price.
- area_info returns facts about a postcode area. Do not invent facts about an area.
If a tool is not offered, do not claim you used it.

Scope rule:
{SCOPE_RULE}
"""


def require_course_password(
    x_course_password: str | None = Header(default=None),
) -> None:
    """Reject a chat call that did not come through the course password gate."""
    expected = os.getenv("COURSE_PASSWORD", "").strip()
    if not expected:
        raise HTTPException(status_code=503, detail="Course password is not configured.")
    given = x_course_password or ""
    if not hmac.compare_digest(given.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="Course password required.")


router = APIRouter(dependencies=[Depends(require_course_password)])


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=4000)
    mode: str


class TraceStep(BaseModel):
    tool: str
    arguments: dict[str, Any]
    result: str


class AskResponse(BaseModel):
    answer: str
    mode: str
    trace: list[TraceStep]


def tools_for(mode: str, mcp_tools: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Tools the model is offered for one mode."""
    if mode not in MODES:
        raise ValueError(mode)
    names = MODES[mode]
    return [tool for tool in mcp_tools if tool["function"]["name"] in names]


def mcp_url() -> str:
    base = os.environ.get("MCP_URL", "http://exercise-5-mcp:8000").rstrip("/")
    if base.endswith("/mcp"):
        return base
    return base + "/mcp"


def chat_client() -> OpenAI:
    try:
        from utils.config import get_api_config
    except ImportError:
        from api.utils.config import get_api_config

    config = get_api_config()
    return OpenAI(
        api_key=config.get("api_key"),
        base_url=config.get("base_url") or AITTA_BASE_URL,
    )


def _message_dict(message: Any) -> dict[str, Any]:
    tool_calls = []
    for call in message.tool_calls or []:
        tool_calls.append(
            {
                "id": call.id,
                "type": "function",
                "function": {
                    "name": call.function.name,
                    "arguments": call.function.arguments or "{}",
                },
            }
        )
    payload: dict[str, Any] = {"role": "assistant", "content": message.content or ""}
    if tool_calls:
        payload["tool_calls"] = tool_calls
    return payload


async def _tool_result(session: Any, name: str, arguments: dict[str, Any]) -> str:
    result = await session.call_tool(name, arguments)
    if getattr(result, "isError", False) or getattr(result, "is_error", False):
        text = _result_text(result)
        return text or f"{name} failed."
    return _result_text(result) or f"{name} returned an empty result."


def _result_text(result: Any) -> str:
    parts = []
    for block in getattr(result, "content", None) or []:
        text = getattr(block, "text", None)
        if text:
            parts.append(text)
    return "\n".join(parts)


async def run_turn(
    client: OpenAI,
    question: str,
    tools: list[dict[str, Any]],
    session: Any | None,
) -> tuple[str, list[dict[str, Any]]]:
    """Call the chat model, run any tool it requests, and stop after MAX_ROUNDS."""
    messages: list[dict[str, Any]] = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": question},
    ]
    trace: list[dict[str, Any]] = []
    last_text = ""
    offered = {tool["function"]["name"] for tool in tools}
    for _round in range(MAX_ROUNDS):
        kwargs: dict[str, Any] = {"model": CHAT_MODEL, "messages": messages}
        if tools:
            kwargs["tools"] = tools
            kwargs["tool_choice"] = "auto"
        response = client.chat.completions.create(**kwargs)
        message = response.choices[0].message
        calls = list(message.tool_calls or [])
        if not calls:
            return (message.content or "").strip(), trace
        messages.append(_message_dict(message))
        if message.content:
            last_text = message.content.strip()
        for call in calls:
            name = call.function.name
            raw_arguments = call.function.arguments or "{}"
            logger.info(
                "Agent tool call id=%s name=%s arguments=%s",
                call.id,
                name,
                raw_arguments,
            )
            try:
                arguments = json.loads(raw_arguments)
            except json.JSONDecodeError:
                arguments = {}
            if not isinstance(arguments, dict):
                arguments = {}
            result = f"{name} is not available in this mode."
            if name in offered and session is not None:
                result = await _tool_result(session, name, arguments)
            trace.append({"tool": name, "arguments": arguments, "result": result})
            # Send the tool result back before the next model call.
            messages.append({"role": "tool", "tool_call_id": call.id, "content": result})
            
    return last_text or "The agent stopped before an answer.", trace


def _tool_specs(listed: Any) -> list[dict[str, Any]]:
    specs = []
    for tool in getattr(listed, "tools", []) or []:
        schema = getattr(tool, "input_schema", None) or getattr(tool, "inputSchema", None)
        specs.append(
            {
                "type": "function",
                "function": {
                    "name": tool.name,
                    "description": tool.description or "",
                    "parameters": schema,
                },
            }
        )
    return specs


async def _open_tool_session(stack: AsyncExitStack) -> Any:
    from mcp.client.session import ClientSession
    from mcp.client.streamable_http import streamable_http_client

    streams = await stack.enter_async_context(streamable_http_client(mcp_url()))
    session = await stack.enter_async_context(ClientSession(*streams))
    await session.initialize()
    return session


@router.post("/query", response_model=AskResponse)
async def query(body: AskRequest) -> AskResponse:
    if body.mode not in MODES:
        raise HTTPException(
            status_code=400,
            detail="mode is one of " + ", ".join(MODES),
        )
    async with AsyncExitStack() as stack:
        session = None
        mcp_tools: list[dict[str, Any]] = []
        if MODES[body.mode]:
            try:
                session = await _open_tool_session(stack)
                listed = await session.list_tools()
                mcp_tools = _tool_specs(listed)
            except Exception as exc:
                logger.exception("MCP server did not list tools")
                raise HTTPException(
                    status_code=502,
                    detail=f"The MCP server did not list its tools. {exc}",
                ) from exc
            missing = set(MODES[body.mode]) - {t["function"]["name"] for t in mcp_tools}
            if missing:
                raise HTTPException(
                    status_code=502,
                    detail="The MCP server is missing: " + ", ".join(sorted(missing)),
                )
        try:
            client = chat_client()
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        try:
            answer, trace = await run_turn(
                client,
                body.question.strip(),
                tools_for(body.mode, mcp_tools),
                session,
            )
        except Exception as exc:
            logger.exception("Agent turn failed")
            raise HTTPException(status_code=502, detail=str(exc)) from exc
    return AskResponse(
        answer=answer,
        mode=body.mode,
        trace=[TraceStep(**step) for step in trace],
    )
