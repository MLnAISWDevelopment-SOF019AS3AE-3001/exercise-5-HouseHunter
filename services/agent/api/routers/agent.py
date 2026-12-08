"""Housing-price agent loop.

The model decides whether to call the housing prediction tool exposed by MCP.
"""

from __future__ import annotations

import json
import logging
import os
from collections.abc import AsyncGenerator
from contextlib import AsyncExitStack
from typing import Any

import hmac
from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.responses import StreamingResponse
from openai import AsyncOpenAI
from pydantic import BaseModel, Field

try:
    from utils.sse import sse_event
except ImportError:
    from api.utils.sse import sse_event

logger = logging.getLogger(__name__)

CHAT_MODEL = "google/gemma-4-31b-it"
AITTA_BASE_URL = "https://aitta-api.csc.fi/openai/v1"
MAX_ROUNDS = 4

MODES = {
    "estimate": ("predict_housing_price", "calculate_mortgage", "lookup_postal_codes"),
    "model-alone": (),
}

SCOPE_RULE = """
- Help with Helsinki housing-price estimates per square metre and indicative mortgage-payment calculations.
- Before predicting, collect a year (Vuosi), postal code (Postinumero), and one supported housing type (Talotyyppi): Kerrostalo yksiöt, Kerrostalo kaksiot, Kerrostalo kolmiot+, or Rivitalot yhteensä. If the user supplies an area instead of a code, call lookup_postal_codes; use a unique result, ask the user to choose if several match, and report no matches if none are found.
- Never infer missing inputs. A unique postal lookup result is a verified code; otherwise, if an input is missing or ambiguous, ask a follow-up before predicting.
- When all inputs are known and the tool is offered, call predict_housing_price with those exact values.
- Report only the price returned by the tool, in EUR/m2. Do not calculate a total property price.
- For mortgage calculations, collect the purchase price, down payment, annual interest rate, and loan term in years. Call calculate_mortgage with those exact values; explain that the result is illustrative and excludes fees and other housing costs.
- Do not give mortgage calculations unless the calculate_mortgage tool is offered, and do not present them as personalized financial advice.
- Historical-price comparisons, current listings, neighborhood facts, and other real-estate questions are not supported unless a suitable source-backed tool is offered.
- If the tool is unavailable or fails, explain that the estimate could not be retrieved; do not make up a result.
- In model-alone mode, do not provide numeric housing-price or mortgage estimates.
- Postal code lookup for Helsinki areas is also supported. Politely decline requests outside these supported functions.
"""

SYSTEM_PROMPT = f"""You are a Helsinki housing-price estimation assistant.

You may use only the tools offered in this turn.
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
    thinking_mode: bool = False


def tools_for(mode: str, housing_tools: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Tools the model is offered for one mode."""
    if mode not in MODES:
        raise ValueError(mode)
    allowed_names = set(MODES[mode])
    return [
        tool
        for tool in housing_tools
        if tool.get("function", {}).get("name") in allowed_names
    ]


def mcp_url() -> str:
    base = os.environ.get("MCP_URL", "http://exercise-5-mcp:8000").rstrip("/")
    if base.endswith("/mcp"):
        return base
    return base + "/mcp"


def chat_client() -> AsyncOpenAI:
    try:
        from utils.config import get_api_config
    except ImportError:
        from api.utils.config import get_api_config

    config = get_api_config()
    return AsyncOpenAI(
        api_key=config.get("api_key"),
        base_url=config.get("base_url") or AITTA_BASE_URL,
    )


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


async def run_turn_stream(
    client: AsyncOpenAI,
    question: str,
    tools: list[dict[str, Any]],
    session: Any | None,
    thinking_mode: bool = False,
) -> AsyncGenerator[tuple[str, dict[str, Any]], None]:
    """Stream answer and reasoning deltas while preserving the tool loop."""
    messages: list[dict[str, Any]] = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": question},
    ]
    trace: list[dict[str, Any]] = []
    last_text = ""
    lookup_matches: list[Any] | None = None
    offered = {tool["function"]["name"] for tool in tools}
    for _round in range(MAX_ROUNDS):
        kwargs: dict[str, Any] = {
            "model": CHAT_MODEL,
            "messages": messages,
            "stream": True,
        }
        if tools:
            kwargs["tools"] = tools
            kwargs["tool_choice"] = "auto"
        if thinking_mode:
            kwargs["reasoning_effort"] = "high"

        response = await client.chat.completions.create(**kwargs)
        content_parts: list[str] = []
        tool_calls: dict[int, dict[str, Any]] = {}
        async for chunk in response:
            choices = getattr(chunk, "choices", None) or []
            if not choices:
                continue
            delta = getattr(choices[0], "delta", None)
            if delta is None:
                continue
            content = getattr(delta, "content", None)
            if content:
                content_parts.append(content)
                yield "delta", {"text": content}
            reasoning = getattr(delta, "reasoning_content", None)
            if reasoning is None:
                reasoning = getattr(delta, "reasoning", None)
            if thinking_mode and reasoning:
                yield "reasoning", {"text": reasoning}
            for call_delta in getattr(delta, "tool_calls", None) or []:
                index = call_delta.index
                call = tool_calls.setdefault(
                    index,
                    {
                        "id": "",
                        "type": "function",
                        "function": {"name": "", "arguments": ""},
                    },
                )
                if call_delta.id:
                    call["id"] = call_delta.id
                function = call_delta.function
                if function and function.name:
                    call["function"]["name"] += function.name
                if function and function.arguments:
                    call["function"]["arguments"] += function.arguments

        last_text = "".join(content_parts)
        calls = [tool_calls[index] for index in sorted(tool_calls)]
        if not calls:
            yield "done", {"answer": last_text, "trace": trace}
            return
        messages.append(
            {
                "role": "assistant",
                "content": last_text or None,
                "tool_calls": calls,
            }
        )
        for call in calls:
            name = call["function"]["name"]
            raw_arguments = call["function"]["arguments"] or "{}"
            logger.info(
                "Agent tool call id=%s name=%s",
                call["id"],
                name,
            )
            try:
                arguments = json.loads(raw_arguments)
            except json.JSONDecodeError:
                arguments = {}
            if not isinstance(arguments, dict):
                arguments = {}
            result = f"{name} is not available in this mode."
            if name in offered and session is not None:
                if name == "predict_housing_price" and lookup_matches is not None:
                    if len(lookup_matches) != 1:
                        result = "Postal lookup did not produce exactly one match. Ask the user to select a postal code before predicting."
                    else:
                        match = lookup_matches[0]
                        code = match.get("postal_code") if isinstance(match, dict) else None
                        if not isinstance(code, str) or len(code) != 5 or not code.isascii() or not code.isdigit() or arguments.get("Postinumero") != code:
                            result = "The prediction postal code does not match the verified lookup result."
                        else:
                            result = await _tool_result(session, name, arguments)
                else:
                    result = await _tool_result(session, name, arguments)
                if name == "lookup_postal_codes":
                    try:
                        lookup_result = json.loads(result)
                    except json.JSONDecodeError:
                        lookup_result = None
                    matches = lookup_result.get("matches") if isinstance(lookup_result, dict) else None
                    lookup_matches = matches if isinstance(matches, list) else []
            trace.append({"tool": name, "arguments": arguments, "result": result})
            messages.append(
                {"role": "tool", "tool_call_id": call["id"], "content": result}
            )

    answer = last_text or "The agent stopped before an answer."
    if not last_text:
        yield "delta", {"text": answer}
    yield "done", {"answer": answer, "trace": trace}


def _housing_tool_specs(listed: Any, allowed_names: tuple[str, ...]) -> list[dict[str, Any]]:
    specs = []
    for tool in getattr(listed, "tools", []) or []:
        if tool.name not in allowed_names:
            continue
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


async def _open_housing_session(stack: AsyncExitStack) -> Any:
    from mcp.client.session import ClientSession
    from mcp.client.streamable_http import streamable_http_client

    streams = await stack.enter_async_context(streamable_http_client(mcp_url()))
    session = await stack.enter_async_context(ClientSession(*streams))
    await session.initialize()
    return session


async def _stream_response(body: AskRequest, client: AsyncOpenAI) -> AsyncGenerator[str, None]:
    async with AsyncExitStack() as stack:
        try:
            session = None
            housing_tools: list[dict[str, Any]] = []
            allowed_names = MODES[body.mode]
            if allowed_names:
                session = await _open_housing_session(stack)
                listed = await session.list_tools()
                housing_tools = _housing_tool_specs(listed, allowed_names)
                found = {tool["function"]["name"] for tool in housing_tools}
                missing = set(allowed_names) - found
                if missing:
                    raise RuntimeError(
                        f"The MCP server is missing required tools: {', '.join(sorted(missing))}."
                    )
            async for event_type, data in run_turn_stream(
                client,
                body.question.strip(),
                tools_for(body.mode, housing_tools),
                session,
                thinking_mode=body.thinking_mode,
            ):
                if event_type == "done":
                    data["mode"] = body.mode
                yield sse_event(event_type, data)
        except Exception as exc:
            logger.exception("Agent turn failed")
            yield sse_event("error", {"message": str(exc)})


@router.post("/query")
async def query(body: AskRequest) -> StreamingResponse:
    if body.mode not in MODES:
        raise HTTPException(
            status_code=400,
            detail=f"mode is one of {', '.join(MODES)}",
        )
    try:
        client = chat_client()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return StreamingResponse(
        _stream_response(body, client),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
