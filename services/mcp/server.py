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
    from predict_housing_price import (
        INPUT_SCHEMA,
        TOOL_DESCRIPTION,
        call_housing_service,
    )
except ImportError:
    from services.mcp.predict_housing_price import (
        INPUT_SCHEMA,
        TOOL_DESCRIPTION,
        call_housing_service,
    )


def predict_housing_price(inputs: dict[str, Any]) -> str:
    """Run the housing handler and return its response as JSON."""
    return json.dumps(call_housing_service(inputs))


def build_tool() -> Tool:
    """Register predict_housing_price with the housing API schema."""
    tool = Tool.from_function(
        predict_housing_price,
        name="predict_housing_price",
        description=TOOL_DESCRIPTION,
        structured_output=False,
    )
    tool.parameters = INPUT_SCHEMA

    def validate_arguments(arguments: dict[str, Any] | None) -> dict[str, Any]:
        return {"inputs": dict(arguments or {})}

    object.__setattr__(tool.fn_metadata, "validate_arguments", validate_arguments)
    return tool


mcp = MCPServer(
    name="exercise-5-housing",
    instructions="One tool, predict_housing_price, estimates Helsinki housing prices per square metre.",
    tools=[build_tool()],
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
