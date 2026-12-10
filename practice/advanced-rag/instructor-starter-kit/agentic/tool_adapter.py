"""Provider-independent tool request adapter.

Chapter 02 advanced exercise.
Does not grant permissions or invoke external models.
"""

import json
from typing import Any

from langchain_core.messages import AIMessage
from pydantic import BaseModel, ConfigDict, Field

from agentic.tools import (
    ROLE_TOOLS,
    SearchArgs,
    EvidenceArgs,
    StatusArgs,
    ToolDenied,
)


class ToolRequest(BaseModel):
    model_config = ConfigDict(
        strict=True,
        extra="forbid",
    )

    id: str = Field(min_length=1, max_length=128)
    name: str = Field(min_length=1, max_length=128)
    args: dict[str, Any]


TOOL_SCHEMAS = {
    "search_documents": SearchArgs,
    "get_evidence": EvidenceArgs,
    "get_document_status": StatusArgs,
}


def adapt_tool_calls(raw):
    """Convert supported provider outputs to ToolRequest objects."""

    if isinstance(raw, AIMessage):
        if raw.invalid_tool_calls:
            raise ValueError("Invalid model tool calls")

        calls = [
            {
                "id": item.get("id"),
                "name": item.get("name"),
                "args": item.get("args"),
            }
            for item in raw.tool_calls
        ]

    elif isinstance(raw, dict):
        items = raw.get("tool_calls")

        if not isinstance(items, list):
            raise ValueError("Invalid tool call list")

        calls = []

        for item in items:
            if not isinstance(item, dict):
                raise ValueError("Invalid tool call")

            if item.get("type") != "function":
                raise ValueError("Unsupported tool call type")

            function = item.get("function")

            if not isinstance(function, dict):
                raise ValueError("Invalid function")

            arguments = function.get("arguments")

            if not isinstance(arguments, str):
                raise ValueError("Invalid function arguments")

            calls.append({
                "id": item.get("id"),
                "name": function.get("name"),
                "args": json.loads(arguments),
            })

    else:
        raise TypeError("Unsupported provider output")

    requests = [
        ToolRequest.model_validate(item)
        for item in calls
    ]

    ids = [request.id for request in requests]

    if len(ids) != len(set(ids)):
        raise ValueError("Duplicate tool call IDs")

    return requests


def validate_tool_request(role, request):
    """Reuse existing role permissions and argument schemas."""

    if request.name not in TOOL_SCHEMAS:
        raise ToolDenied("Unknown tool")

    if request.name not in ROLE_TOOLS.get(role, frozenset()):
        raise ToolDenied("Tool not permitted for role")

    schema = TOOL_SCHEMAS[request.name]

    validated = schema.model_validate(
        request.args,
        strict=True,
    )

    if request.name == "search_documents":
        if not validated.query.strip():
            raise ValueError("Blank search query")

    return validated.model_dump()


def execute_tool_request(
    tools,
    harness,
    *,
    role,
    request,
):
    """Execute through the existing authorized tool registry."""

    if harness is None:
        raise ValueError("Harness required")

    args = validate_tool_request(
        role,
        request,
    )

    return tools.call(
        role,
        request.name,
        args,
        harness=harness,
    )
