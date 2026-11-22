"""The agent loop and the four modes. These do not call Aitta or FastAPI."""

from types import SimpleNamespace

from api.routers.agent import MODES, run_turn, tools_for


def _completion(content=None, tool_calls=None):
    message = SimpleNamespace(content=content, tool_calls=tool_calls or [])
    return SimpleNamespace(choices=[SimpleNamespace(message=message)])


class _Completions:
    def __init__(self, replies):
        self.replies = list(replies)
        self.seen = []

    def create(self, **kwargs):
        self.seen.append(kwargs)
        return self.replies.pop(0)


class _Client:
    def __init__(self, replies):
        self.chat = SimpleNamespace(completions=_Completions(replies))


def test_modes_offer_the_matching_tools():
    quality = [
        {
            "type": "function",
            "function": {"name": "predict_quality", "description": "", "parameters": {}},
        }
    ]
    assert [tool["function"]["name"] for tool in tools_for("notes", quality)] == ["search_notes"]
    assert [tool["function"]["name"] for tool in tools_for("estimate", quality)] == ["predict_quality"]
    assert [tool["function"]["name"] for tool in tools_for("both", quality)] == [
        "search_notes",
        "predict_quality",
    ]
    assert tools_for("model-alone", quality) == []
    assert set(MODES) == {"notes", "estimate", "both", "model-alone"}


def test_model_alone_does_not_send_tools():
    client = _Client([_completion(content="From general knowledge.")])

    async def turn():
        return await run_turn(client, "Hello", [], None)

    import asyncio

    answer, trace = asyncio.run(turn())
    assert answer == "From general knowledge."
    assert trace == []
    assert "tools" not in client.chat.completions.seen[0]


def test_a_tool_call_is_traced_and_the_next_reply_is_the_answer():
    call = SimpleNamespace(
        id="call-1",
        function=SimpleNamespace(name="search_notes", arguments='{"query": "residual sugar"}'),
    )
    client = _Client(
        [
            _completion(tool_calls=[call]),
            _completion(content="Residual sugar is the sugar left after fermentation."),
        ]
    )

    async def turn():
        return await run_turn(
            client,
            "What is residual sugar?",
            tools_for("notes", []),
            None,
        )

    import asyncio

    answer, trace = asyncio.run(turn())
    assert "Residual sugar" in answer
    assert trace[0]["tool"] == "search_notes"
    assert trace[0]["arguments"] == {"query": "residual sugar"}
    assert "not indexed" in trace[0]["result"] or "wine notes" in trace[0]["result"].lower()
