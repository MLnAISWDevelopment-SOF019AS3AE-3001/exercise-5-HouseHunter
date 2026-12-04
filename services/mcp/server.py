"""MCP server for housing-price predictions.

MCPServer is the MCP Python SDK's tool server. The tool the agent sees is
predict_housing_price: its name, description, input schema, and handler.
"""

from __future__ import annotations

import json
from typing import Any

from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.tools.base import Tool
from starlette.requests import Request
from starlette.responses import JSONResponse

try:
    from calculate_mortgage import (
        INPUT_SCHEMA as MORTGAGE_INPUT_SCHEMA,
        TOOL_DESCRIPTION as MORTGAGE_TOOL_DESCRIPTION,
        calculate_mortgage as calculate_mortgage_result,
    )
    from predict_housing_price import (
        INPUT_SCHEMA,
        TOOL_DESCRIPTION,
        call_housing_service,
    )
except ImportError:
    from services.mcp.calculate_mortgage import (
        INPUT_SCHEMA as MORTGAGE_INPUT_SCHEMA,
        TOOL_DESCRIPTION as MORTGAGE_TOOL_DESCRIPTION,
        calculate_mortgage as calculate_mortgage_result,
    )
    from services.mcp.predict_housing_price import (
        INPUT_SCHEMA,
        TOOL_DESCRIPTION,
        call_housing_service,
    )


def predict_housing_price(inputs: dict[str, Any]) -> str:
    """Run the housing handler and return its response as JSON."""
    return json.dumps(call_housing_service(inputs))


def calculate_mortgage(inputs: dict[str, Any]) -> str:
    """Run the mortgage calculator and return its response as JSON."""
    return json.dumps(calculate_mortgage_result(inputs))


def _build_tool(function, *, name: str, description: str, schema: dict[str, Any]) -> Tool:
    tool = Tool.from_function(
        function,
        name=name,
        description=description,
        structured_output=False,
    )
    tool.parameters = schema

    def validate_arguments(arguments: dict[str, Any] | None) -> dict[str, Any]:
        return {"inputs": dict(arguments or {})}

    object.__setattr__(tool.fn_metadata, "validate_arguments", validate_arguments)
    return tool


def build_tool() -> Tool:
    """Register predict_housing_price with the housing API schema."""
    return _build_tool(
        predict_housing_price,
        name="predict_housing_price",
        description=TOOL_DESCRIPTION,
        schema=INPUT_SCHEMA,
    )


def build_mortgage_tool() -> Tool:
    """Register calculate_mortgage with its input schema."""
    return _build_tool(
        calculate_mortgage,
        name="calculate_mortgage",
        description=MORTGAGE_TOOL_DESCRIPTION,
        schema=MORTGAGE_INPUT_SCHEMA,
    )


mcp = MCPServer(
    name="exercise-5-housing",
    instructions=(
        "Tools: predict_housing_price estimates Helsinki housing prices per square "
        "metre; calculate_mortgage provides an illustrative annuity-payment "
        "calculation using user-supplied assumptions."
    ),
    tools=[build_tool(), build_mortgage_tool()],
)


@mcp.custom_route("/health", methods=["GET"])
async def health(_request: Request) -> JSONResponse:
    return JSONResponse({"status": "ok"})


if __name__ == "__main__":
    mcp.run(
        transport="streamable-http",
        host="0.0.0.0",
        port=8000,
        stateless_http=True,
        json_response=True,
    )
