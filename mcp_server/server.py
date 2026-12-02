"""MCP server for HouseHunter.

MCPServer is the MCP Python SDK's tool server. The agent sees predict_price:
its name, its description, the input schema in predict_price.py, and the
function that runs when the tool is called. area_info is added later.
"""

from __future__ import annotations

import json
from typing import Any

from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.tools.base import Tool
from starlette.requests import Request
from starlette.responses import JSONResponse

try:
    from predict_price import INPUT_SCHEMA, TOOL_DESCRIPTION, call_price_service
except ImportError:
    from mcp_server.predict_price import INPUT_SCHEMA, TOOL_DESCRIPTION, call_price_service


def predict_price(inputs: dict[str, Any]) -> str:
    """Run the price handler and return its number as JSON."""
    price = call_price_service(inputs)
    return json.dumps({"price_per_m2": price})


def build_tool() -> Tool:
    """Register predict_price with its input schema."""
    tool = Tool.from_function(
        predict_price,
        name="predict_price",
        description=TOOL_DESCRIPTION,
        structured_output=False,
    )
    # The advertised schema is INPUT_SCHEMA, not the function signature.
    tool.parameters = INPUT_SCHEMA

    def validate_arguments(arguments: dict[str, Any] | None) -> dict[str, Any]:
        return {"inputs": dict(arguments or {})}

    # FuncMetadata is a Pydantic model, so the method is replaced this way.
    object.__setattr__(tool.fn_metadata, "validate_arguments", validate_arguments)
    return tool


mcp = MCPServer(
    name="househunter-tools",
    instructions="predict_price estimates the price per m2 for a Helsinki postcode area, house type and year.",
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
