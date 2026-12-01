"""Agent loop for Exercise 4.

The model decides the next step. The selected mode chooses which tools are
offered. search_notes reads the wine-note index in this process.
predict_quality is listed and called through the MCP server.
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
EMBEDDING_MODEL = "lightonai/modernbert-embed-large"
AITTA_BASE_URL = "https://aitta-api.csc.fi/openai/v1"
COLLECTION_ID = "wine-notes"
MAX_ROUNDS = 4

# Each value is the tools that mode offers the model.
# The tool names are search_notes and predict_quality.
# model-alone offers none. These tuples are empty until you fill them.
MODES = {
    "notes": ("search_notes",),
    "estimate": ("predict_quality",),
    "both": ("search_notes", "predict_quality"),
    "model-alone": (),
}

# Scope rule. Write it in your own words inside this string.
# The assistant stays on the wine-quality notes and the quality estimate.
# A question outside that is declined. It does not advise from general knowledge.
SCOPE_RULE = """
- Only answers questions about wine quality and the laboratory measurements that determine it.
- Decline questions about wine in general, wine tasting, or any other topic.
- Do not invent a quality number. Use the number returned by the predict_quality tool.
- Do not invent a citation. Cite only the wine notes you retrieved with search_notes.
"""

SYSTEM_PROMPT = f"""You are a wine-quality study assistant.

You may use only the tools offered in this turn.
If a tool is not offered, do not claim you used it.
Do not invent a citation.

Scope rule:
{SCOPE_RULE}
"""

SEARCH_NOTES_TOOL = {
    "type": "function",
    "function": {
        "name": "search_notes",
        "description": "Search the wine notes. Use this when the question needs the laboratory notes or the definition of the quality score.",
        "parameters": {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "What to look up in the wine notes.",
                }
            },
            "required": ["query"],
            "additionalProperties": False,
        },
    },
}

_index: dict[str, Any] | None = None
_index_error: str | None = None
_section_count = 0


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


def tools_for(mode: str, quality_tools: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Tools the model is offered for one mode."""
    if mode not in MODES:
        raise ValueError(mode)
    offered = []
    names = MODES[mode]
    if "search_notes" in names:
        offered.append(SEARCH_NOTES_TOOL)
    if "predict_quality" in names:
        offered.extend(quality_tools)
    return offered


def mcp_url() -> str:
    base = os.environ.get("MCP_URL", "http://exercise-4-mcp:8000").rstrip("/")
    if base.endswith("/mcp"):
        return base
    return base + "/mcp"


def _load_sections():
    try:
        from routers.rag import load_corpus_sections
    except ImportError:
        from api.routers.rag import load_corpus_sections

    return load_corpus_sections()


def index_corpus() -> None:
    """Embed the shipped notes. A failure is stored and the process still serves /health."""
    global _index, _index_error, _section_count
    _index = None
    _index_error = None
    _section_count = 0
    try:
        from utils.config import get_api_config
    except ImportError:
        from api.utils.config import get_api_config

    sections = _load_sections()
    if not sections:
        _index_error = "The wine notes corpus is empty."
        logger.error(_index_error)
        return
    try:
        from langchain_core.documents import Document

        from gaik.software_components.RAG.embedder import Embedder
        from gaik.software_components.RAG.vector_store import VectorStore

        config = dict(get_api_config())
        config["model"] = CHAT_MODEL
        config["embedding_model"] = EMBEDDING_MODEL
        if not config.get("base_url"):
            config["base_url"] = AITTA_BASE_URL
        embedder = Embedder(config=config, model=EMBEDDING_MODEL)
        store = VectorStore(persist=False, collection_name=COLLECTION_ID)
        documents = [
            Document(
                page_content=section["text"],
                metadata={
                    "document_name": section["document_name"],
                    "page_number": section["page_number"],
                    "heading": section["heading"],
                },
            )
            for section in sections
        ]
        embeddings, docs = embedder.embed(documents)
        store.add(docs, embeddings)
        _index = {"embedder": embedder, "store": store}
        _section_count = len(docs)
        logger.info("Indexed %s wine-note sections", _section_count)
    except Exception as exc:
        _index_error = str(exc)
        logger.exception("Wine-note index failed")


def search_notes(arguments: dict[str, Any]) -> str:
    """Return the nearest wine-note sections for a query."""
    query = str(arguments.get("query") or "").strip()
    if not query:
        return "Give a query to search the wine notes."
    if _index is None:
        return _index_error or "The wine notes are not indexed."
    embedding = _index["embedder"].embed_query(query)
    found = _index["store"].search(embedding, top_k=4)
    if not found:
        return "No note matched."
    blocks = []
    for doc, _score in found:
        meta = doc.metadata
        blocks.append(
            f"[{meta.get('document_name')}, page {meta.get('page_number')}] {meta.get('heading')}\n{doc.page_content}"
        )
    return "\n\n".join(blocks)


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


async def _quality_result(session: Any, arguments: dict[str, Any]) -> str:
    result = await session.call_tool("predict_quality", arguments)
    if getattr(result, "isError", False) or getattr(result, "is_error", False):
        text = _result_text(result)
        return text or "predict_quality failed."
    return _result_text(result) or "predict_quality returned an empty result."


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
            if name in offered:
                if name == "search_notes":
                    result = search_notes(arguments)
                elif name == "predict_quality" and session is not None:
                    result = await _quality_result(session, arguments)
            trace.append({"tool": name, "arguments": arguments, "result": result})
            # The result is in the trace. It is not sent back to the model.
            # Before the next model call, append a tool message for this call.
            # The role is tool, the id is call.id, and the content is result.
            messages.append({"role": "tool", "tool_call_id": call.id, "content": result})
            
    return last_text or "The agent stopped before an answer.", trace


def _quality_specs(listed: Any) -> list[dict[str, Any]]:
    specs = []
    for tool in getattr(listed, "tools", []) or []:
        if tool.name != "predict_quality":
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


async def _open_quality_session(stack: AsyncExitStack) -> Any:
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
            detail="mode is one of notes, estimate, both, model-alone",
        )
    async with AsyncExitStack() as stack:
        session = None
        quality_tools: list[dict[str, Any]] = []
        if "predict_quality" in MODES[body.mode]:
            try:
                session = await _open_quality_session(stack)
                listed = await session.list_tools()
                quality_tools = _quality_specs(listed)
            except Exception as exc:
                logger.exception("MCP server did not list tools")
                raise HTTPException(
                    status_code=502,
                    detail=f"The MCP server did not list predict_quality. {exc}",
                ) from exc
            if not quality_tools:
                raise HTTPException(
                    status_code=502,
                    detail="The MCP server has no predict_quality tool.",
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
                tools_for(body.mode, quality_tools),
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
