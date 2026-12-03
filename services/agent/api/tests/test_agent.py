"""The agent loop and the four modes. These do not call Aitta or FastAPI."""

import asyncio
from types import SimpleNamespace

from api.routers.agent import (
    MODES,
    AskRequest,
    _stream_response,
    run_turn_stream,
    tools_for,
)


def _chunk(content=None, reasoning=None, tool_calls=None):
    delta = SimpleNamespace(
        content=content,
        reasoning_content=reasoning,
        reasoning=None,
        tool_calls=tool_calls or [],
    )
    return SimpleNamespace(choices=[SimpleNamespace(delta=delta)])


def _tool_call(index, *, call_id=None, name=None, arguments=None):
    function = SimpleNamespace(name=name, arguments=arguments)
    return SimpleNamespace(
        index=index,
        id=call_id,
        function=function,
    )


class _AsyncStream:
    def __init__(self, chunks):
        self.chunks = iter(chunks)

    def __aiter__(self):
        return self

    async def __anext__(self):
        try:
            return next(self.chunks)
        except StopIteration:
            raise StopAsyncIteration


class _Completions:
    def __init__(self, replies):
        self.replies = list(replies)
        self.seen = []

    async def create(self, **kwargs):
        self.seen.append(kwargs)
        return _AsyncStream(self.replies.pop(0))


class _FailingCompletions:
    async def create(self, **kwargs):
        raise RuntimeError("provider unavailable")


class _Client:
    def __init__(self, replies):
        self.chat = SimpleNamespace(completions=_Completions(replies))


async def _collect(events):
    return [event async for event in events]


def test_mode_names_exist():
    assert set(MODES) == {"notes", "estimate", "both", "model-alone"}
    assert tools_for("model-alone", []) == []


def test_model_alone_streams_answer_deltas_without_tools():
    client = _Client([[_chunk(content="From "), _chunk(content="general knowledge.")]])
    events = asyncio.run(_collect(run_turn_stream(client, "Hello", [], None)))

    assert events == [
        ("delta", {"text": "From "}),
        ("delta", {"text": "general knowledge."}),
        ("done", {"answer": "From general knowledge.", "trace": []}),
    ]
    request = client.chat.completions.seen[0]
    assert request["stream"] is True
    assert "tools" not in request
    assert "reasoning_effort" not in request


def test_tool_calls_are_reassembled_and_traced_before_streaming_the_answer():
    client = _Client(
        [
            [
                _chunk(
                    tool_calls=[
                        _tool_call(0, call_id="call-1", name="search_notes", arguments='{"query":'),
                    ]
                ),
                _chunk(
                    tool_calls=[
                        _tool_call(0, arguments=' "residual sugar"}'),
                    ]
                ),
            ],
            [_chunk(content="Residual sugar is left after fermentation.")],
        ]
    )
    tools = [
        {
            "type": "function",
            "function": {
                "name": "search_notes",
                "description": "Search the wine notes.",
                "parameters": {"type": "object", "properties": {}},
            },
        }
    ]

    events = asyncio.run(
        _collect(run_turn_stream(client, "What is residual sugar?", tools, None))
    )

    assert ("delta", {"text": "Residual sugar is left after fermentation."}) in events
    assert events[-1][0] == "done"
    assert events[-1][1]["trace"][0]["tool"] == "search_notes"
    assert events[-1][1]["trace"][0]["arguments"] == {"query": "residual sugar"}
    assert client.chat.completions.seen[0]["stream"] is True


def test_thinking_mode_requests_reasoning_effort_and_emits_returned_reasoning():
    client = _Client([[_chunk(reasoning="Let me consider this."), _chunk(content="Answer.")]])
    events = asyncio.run(
        _collect(
            run_turn_stream(
                client,
                "Question",
                [],
                None,
                thinking_mode=True,
            )
        )
    )

    assert client.chat.completions.seen[0]["reasoning_effort"] == "high"
    assert ("reasoning", {"text": "Let me consider this."}) in events
    assert ("delta", {"text": "Answer."}) in events


def test_stream_response_encodes_deltas_and_completion_as_sse():
    client = _Client([[_chunk(content="Hello.")]])
    body = AskRequest(question="Hi", mode="model-alone")
    events = asyncio.run(_collect(_stream_response(body, client)))

    assert events[0] == 'event: delta\ndata: {"text": "Hello."}\n\n'
    assert events[1] == (
        'event: done\ndata: {"answer": "Hello.", "trace": [], "mode": "model-alone"}\n\n'
    )


def test_stream_response_reports_provider_errors_as_sse():
    client = SimpleNamespace(chat=SimpleNamespace(completions=_FailingCompletions()))
    body = AskRequest(question="Hi", mode="model-alone")
    events = asyncio.run(_collect(_stream_response(body, client)))

    assert events == [
        'event: error\ndata: {"message": "provider unavailable"}\n\n'
    ]
