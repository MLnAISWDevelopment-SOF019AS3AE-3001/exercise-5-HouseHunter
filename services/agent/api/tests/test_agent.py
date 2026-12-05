"""The agent loop and housing tool modes. These do not call Aitta or FastAPI."""

import asyncio
import json
from types import SimpleNamespace

from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.routers import agent as agent_router
from api.routers.agent import (
    MODES,
    AskRequest,
    _stream_response,
    _housing_tool_specs,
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


class _HousingSession:
    async def call_tool(self, name, arguments):
        assert name == "predict_housing_price"
        assert arguments == {
            "Vuosi": 2025,
            "Postinumero": "00100",
            "Talotyyppi": "Kerrostalo yksiöt",
        }
        return SimpleNamespace(
            content=[
                SimpleNamespace(
                    text='{"predicted_price_eur_m2": 8123.45, "unit": "EUR/m2"}'
                )
            ],
            isError=False,
        )


async def _collect(events):
    return [event async for event in events]


def test_mode_names_exist():
    assert set(MODES) == {"estimate", "model-alone"}
    housing_tools = [
        {"function": {"name": "predict_housing_price"}},
        {"function": {"name": "calculate_mortgage"}},
    ]
    assert tools_for("estimate", housing_tools) == housing_tools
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
                        _tool_call(
                            0,
                            call_id="call-1",
                            name="predict_housing_price",
                            arguments='{"Vuosi":2025,"Postinumero":"00100",',
                        ),
                    ]
                ),
                _chunk(
                    tool_calls=[
                        _tool_call(
                            0,
                            arguments='"Talotyyppi":"Kerrostalo yksiöt"}',
                        ),
                    ]
                ),
            ],
            [_chunk(content="The predicted price is 8123.45 EUR/m2.")],
        ]
    )
    tool_schema = {
        "type": "object",
        "properties": {
            "Vuosi": {"type": "integer"},
            "Postinumero": {"type": "string"},
            "Talotyyppi": {"type": "string"},
        },
        "required": ["Vuosi", "Postinumero", "Talotyyppi"],
    }
    listed = SimpleNamespace(
        tools=[
            SimpleNamespace(
                name="predict_housing_price",
                description="Predict price per square metre.",
                input_schema=tool_schema,
            )
        ]
    )
    tools = _housing_tool_specs(listed, ("predict_housing_price",))
    session = _HousingSession()

    events = asyncio.run(
        _collect(
            run_turn_stream(
                client,
                "Estimate a one-bedroom apartment in 00100 for 2025.",
                tools,
                session,
            )
        )
    )

    assert ("delta", {"text": "The predicted price is 8123.45 EUR/m2."}) in events
    assert events[-1][0] == "done"
    assert events[-1][1]["trace"][0]["tool"] == "predict_housing_price"
    assert events[-1][1]["trace"][0]["arguments"] == {
        "Vuosi": 2025,
        "Postinumero": "00100",
        "Talotyyppi": "Kerrostalo yksiöt",
    }
    assert client.chat.completions.seen[0]["stream"] is True


def test_agent_dispatches_mortgage_tool_and_traces_its_result():
    arguments = {
        "purchase_price_eur": 240000,
        "down_payment_eur": 40000,
        "annual_interest_rate_percent": 4,
        "term_years": 25,
    }

    class MortgageSession:
        def __init__(self):
            self.called = None

        async def call_tool(self, name, actual_arguments):
            self.called = (name, actual_arguments)
            return SimpleNamespace(
                content=[SimpleNamespace(text='{"monthly_payment_eur": 1055.67}')],
                isError=False,
            )

    client = _Client(
        [
            [
                _chunk(
                    tool_calls=[
                        _tool_call(
                            0,
                            call_id="call-mortgage",
                            name="calculate_mortgage",
                            arguments=json.dumps(arguments),
                        )
                    ]
                )
            ],
            [_chunk(content="The illustrative monthly payment is €1,055.67.")],
        ]
    )
    tool_schema = {
        "type": "object",
        "properties": {"purchase_price_eur": {"type": "number"}},
    }
    tools = [
        {
            "type": "function",
            "function": {
                "name": "calculate_mortgage",
                "parameters": tool_schema,
            },
        }
    ]
    session = MortgageSession()

    events = asyncio.run(
        _collect(
            run_turn_stream(
                client,
                "Estimate a mortgage payment.",
                tools_for("estimate", tools),
                session,
            )
        )
    )

    assert session.called == ("calculate_mortgage", arguments)
    assert events[-1][1]["trace"][0]["tool"] == "calculate_mortgage"
    assert events[-1][1]["trace"][0]["result"] == '{"monthly_payment_eur": 1055.67}'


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


def test_estimate_mode_offers_supported_tools_from_mcp(monkeypatch):
    prediction_schema = {
        "type": "object",
        "properties": {
            "Vuosi": {"type": "integer"},
            "Postinumero": {"type": "string"},
            "Talotyyppi": {"type": "string"},
        },
        "required": ["Vuosi", "Postinumero", "Talotyyppi"],
    }
    mortgage_schema = {
        "type": "object",
        "properties": {
            "purchase_price_eur": {"type": "number"},
            "down_payment_eur": {"type": "number"},
            "annual_interest_rate_percent": {"type": "number"},
            "term_years": {"type": "integer"},
        },
        "required": [
            "purchase_price_eur",
            "down_payment_eur",
            "annual_interest_rate_percent",
            "term_years",
        ],
    }

    class ListedSession:
        async def list_tools(self):
            return SimpleNamespace(
                tools=[
                    SimpleNamespace(
                        name="predict_housing_price",
                        description="Predict price per square metre.",
                        input_schema=prediction_schema,
                    ),
                    SimpleNamespace(
                        name="calculate_mortgage",
                        description="Calculate an illustrative mortgage payment.",
                        input_schema=mortgage_schema,
                    ),
                ]
            )

    async def open_session(_stack):
        return ListedSession()

    monkeypatch.setattr("api.routers.agent._open_housing_session", open_session)
    client = _Client([[_chunk(content="Provide the year and housing type.")]])
    body = AskRequest(
        question="Estimate an apartment in postal code 00100.",
        mode="estimate",
    )

    events = asyncio.run(_collect(_stream_response(body, client)))

    offered = client.chat.completions.seen[0]["tools"]
    assert [tool["function"]["name"] for tool in offered] == [
        "predict_housing_price",
        "calculate_mortgage",
    ]
    assert offered[0]["function"]["parameters"] == prediction_schema
    assert offered[1]["function"]["parameters"] == mortgage_schema
    assert events[-1] == (
        "event: done\ndata: "
        '{"answer": "Provide the year and housing type.", "trace": [], "mode": "estimate"}\n\n'
    )


def test_stream_response_reports_provider_errors_as_sse():
    client = SimpleNamespace(chat=SimpleNamespace(completions=_FailingCompletions()))
    body = AskRequest(question="Hi", mode="model-alone")
    events = asyncio.run(_collect(_stream_response(body, client)))

    assert events == [
        'event: error\ndata: {"message": "provider unavailable"}\n\n'
    ]


def test_mobile_prediction_endpoint_requires_course_password_and_calls_mcp(monkeypatch):
    monkeypatch.setenv("COURSE_PASSWORD", "mobile-test-password")
    app = FastAPI()
    app.include_router(agent_router.router, prefix="/chat")

    class PredictionSession:
        async def call_tool(self, name, arguments):
            assert name == "predict_housing_price"
            assert arguments == {
                "Vuosi": 2025,
                "Postinumero": "00100",
                "Talotyyppi": "Kerrostalo yksiöt",
            }
            return SimpleNamespace(
                isError=False,
                content=[
                    SimpleNamespace(
                        text='{"predicted_price_eur_m2": 8123.45, "unit": "EUR/m2"}'
                    )
                ],
            )

    async def open_session(_stack):
        return PredictionSession()

    monkeypatch.setattr(agent_router, "_open_housing_session", open_session)

    with TestClient(app) as client:
        unauthorized = client.post(
            "/chat/predict",
            json={
                "Vuosi": 2025,
                "Postinumero": "00100",
                "Talotyyppi": "Kerrostalo yksiöt",
            },
        )
        response = client.post(
            "/chat/predict",
            headers={"x-course-password": "mobile-test-password"},
            json={
                "Vuosi": 2025,
                "Postinumero": "00100",
                "Talotyyppi": "Kerrostalo yksiöt",
            },
        )

    assert unauthorized.status_code == 401
    assert response.status_code == 200
    assert response.json() == {
        "predicted_price_eur_m2": 8123.45,
        "unit": "EUR/m2",
    }


def test_mobile_prediction_endpoint_rejects_unsupported_inputs(monkeypatch):
    monkeypatch.setenv("COURSE_PASSWORD", "mobile-test-password")
    app = FastAPI()
    app.include_router(agent_router.router, prefix="/chat")

    with TestClient(app) as client:
        response = client.post(
            "/chat/predict",
            headers={"x-course-password": "mobile-test-password"},
            json={
                "Vuosi": 2026,
                "Postinumero": "0010",
                "Talotyyppi": "Detached homes",
            },
        )

    assert response.status_code == 422
