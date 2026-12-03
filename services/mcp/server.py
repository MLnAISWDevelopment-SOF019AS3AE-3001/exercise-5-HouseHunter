"""MCP server for the wine-quality tool.

MCPServer is the MCP Python SDK's tool server. The tool the agent sees is
predict_quality: its name, its description, the input schema in
predict_quality.py, and the function that runs when the tool is called.
"""

from __future__ import annotations

import json
from typing import Any

from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.tools.base import Tool
from starlette.requests import Request
from starlette.responses import JSONResponse

try:
    from predict_quality import INPUT_SCHEMA, TOOL_DESCRIPTION, call_quality_service
except ImportError:
    from services.mcp.predict_quality import INPUT_SCHEMA, TOOL_DESCRIPTION, call_quality_service


def predict_quality(measurements: dict[str, Any]) -> str:
    """Run the quality handler and return its number as JSON."""
    quality = call_quality_service(measurements)
    return json.dumps({"quality": quality})


def build_tool() -> Tool:
    """Register predict_quality with the schema students edit."""
    tool = Tool.from_function(
        predict_quality,
        name="predict_quality",
        description=TOOL_DESCRIPTION,
        structured_output=False,
    )
    # The advertised schema is INPUT_SCHEMA, not the function signature.
    tool.parameters = INPUT_SCHEMA

    def validate_arguments(arguments: dict[str, Any] | None) -> dict[str, Any]:
        return {"measurements": dict(arguments or {})}

    # FuncMetadata is a Pydantic model, so the method is replaced this way.
    object.__setattr__(tool.fn_metadata, "validate_arguments", validate_arguments)
    return tool


mcp = MCPServer(
    name="exercise-5-quality",
    instructions="One tool, predict_quality, estimates wine quality from laboratory measurements.",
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
