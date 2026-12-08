"""MCP server for housing-price predictions.

MCPServer is the MCP Python SDK's tool server. The tool the agent sees is
predict_housing_price: its name, description, input schema, and handler.
"""

from __future__ import annotations

import json
import hmac
import logging
import os
from typing import Any

from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError, UnexpectedToolError
from mcp.server.mcpserver.tools.base import Tool
from mcp.shared.exceptions import MCPError
from mcp.types import CallToolResult
from starlette.requests import Request
from starlette.responses import JSONResponse

logger = logging.getLogger(__name__)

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
    from lookup_postal_codes import (
        INPUT_SCHEMA as POSTAL_INPUT_SCHEMA,
        TOOL_DESCRIPTION as POSTAL_TOOL_DESCRIPTION,
        call_postal_lookup,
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
    from services.mcp.lookup_postal_codes import (
        INPUT_SCHEMA as POSTAL_INPUT_SCHEMA,
        TOOL_DESCRIPTION as POSTAL_TOOL_DESCRIPTION,
        call_postal_lookup,
    )


def predict_housing_price(inputs: dict[str, Any]) -> str:
    """Run the housing handler and return its response as JSON."""
    return json.dumps(call_housing_service(inputs))


def calculate_mortgage(inputs: dict[str, Any]) -> str:
    """Run the mortgage calculator and return its response as JSON."""
    return json.dumps(calculate_mortgage_result(inputs))


def lookup_postal_codes(inputs: dict[str, Any]) -> str:
    """Return source-backed postal code matches as JSON."""
    return json.dumps(call_postal_lookup(inputs), ensure_ascii=False)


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


def build_postal_tool() -> Tool:
    return _build_tool(
        lookup_postal_codes,
        name="lookup_postal_codes",
        description=POSTAL_TOOL_DESCRIPTION,
        schema=POSTAL_INPUT_SCHEMA,
    )


mcp = MCPServer(
    name="exercise-5-housing",
    instructions=(
        "Tools: predict_housing_price estimates Helsinki housing prices per square "
        "metre; calculate_mortgage provides an illustrative annuity-payment "
        "calculation using user-supplied assumptions; lookup_postal_codes finds "
        "postal codes from Helsinki area names."
    ),
    tools=[build_tool(), build_mortgage_tool(), build_postal_tool()],
)


@mcp.custom_route("/health", methods=["GET"])
async def health(_request: Request) -> JSONResponse:
    return JSONResponse({"status": "ok"})


@mcp.custom_route("/mobile/postal-codes/lookup", methods=["POST"])
async def mobile_postal_lookup(request: Request) -> JSONResponse:
    expected = os.environ.get("COURSE_KEY", "")
    if not expected:
        return JSONResponse({"detail": "Course key is not configured."}, status_code=503)
    if not hmac.compare_digest(request.headers.get("X-Course-Key", "").encode(), expected.encode()):
        return JSONResponse({"detail": "Course key required."}, status_code=401)

    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > 2048:
            return JSONResponse({"detail": "Request is too large."}, status_code=413)
    try:
        payload = json.loads(body)
    except (ValueError, UnicodeDecodeError):
        return JSONResponse({"detail": "Invalid JSON."}, status_code=400)
    if (
        not isinstance(payload, dict)
        or set(payload) != {"area"}
        or not isinstance(payload["area"], str)
        or not payload["area"].strip()
        or len(payload["area"]) > 200
    ):
        return JSONResponse({"detail": "Provide a valid area name."}, status_code=422)
    try:
        result = await mcp.call_tool("lookup_postal_codes", {"area": payload["area"].strip()})
        if not isinstance(result, CallToolResult) or result.is_error:
            raise ValueError("Invalid MCP tool result")
        text = "\n".join(block.text for block in result.content if block.type == "text")
        data = json.loads(text)
        if not isinstance(data, dict) or not isinstance(data.get("matches"), list):
            raise ValueError("Invalid MCP tool response")
    except (ToolError, UnexpectedToolError, MCPError, ValueError):
        logger.exception("Mobile postal lookup failed")
        return JSONResponse({"detail": "Postal code lookup failed."}, status_code=502)
    return JSONResponse(data)


if __name__ == "__main__":
    mcp.run(
        transport="streamable-http",
        host="0.0.0.0",
        port=8000,
        stateless_http=True,
        json_response=True,
    )
