import json
import pytest

from unittest.mock import Mock
from langchain_core.messages import AIMessage
from pydantic import ValidationError

from agentic.harness import Harness, Limits, HarnessStop
from agentic.tools import Tools, ToolDenied

from agentic.tool_adapter import (
    ToolRequest,
    adapt_tool_calls,
    validate_tool_request,
    execute_tool_request,
)


def request(name="search_documents", args=None):
    return ToolRequest(
        id="call-001",
        name=name,
        args=args if args is not None else {
            "query": "안전대",
            "limit": 4,
        },
    )


def provider_a():
    return AIMessage(
        content="",
        tool_calls=[{
            "id": "call-001",
            "name": "search_documents",
            "args": {
                "query": "안전대",
                "limit": 4,
            },
            "type": "tool_call",
        }],
    )


def provider_b():
    return {
        "tool_calls": [{
            "id": "call-001",
            "type": "function",
            "function": {
                "name": "search_documents",
                "arguments": json.dumps({
                    "query": "안전대",
                    "limit": 4,
                }, ensure_ascii=False),
            },
        }]
    }


def test_provider_equivalence():
    a = adapt_tool_calls(provider_a())
    b = adapt_tool_calls(provider_b())

    assert a == b
    assert len(a) == 1
    assert a[0].name == "search_documents"
    assert a[0].args["query"] == "안전대"


def test_empty_tool_calls():
    raw = AIMessage(content="도구 호출 없음")
    assert adapt_tool_calls(raw) == []


def test_invalid_json_arguments():
    raw = provider_b()
    raw["tool_calls"][0]["function"]["arguments"] = "{invalid"

    with pytest.raises(ValueError):
        adapt_tool_calls(raw)


def test_duplicate_call_ids():
    raw = provider_b()
    raw["tool_calls"].append(raw["tool_calls"][0])

    with pytest.raises(ValueError, match="Duplicate"):
        adapt_tool_calls(raw)


def test_unsupported_provider_output():
    with pytest.raises(TypeError):
        adapt_tool_calls("unsupported")


def test_valid_search_arguments():
    result = validate_tool_request(
        "retrieval",
        request(),
    )

    assert result == {
        "query": "안전대",
        "limit": 4,
    }


@pytest.mark.parametrize("args", [
    {"query": "안전대", "limit": "4"},
    {"query": "안전대", "limit": 0},
    {"query": "안전대", "limit": 9},
    {"query": "안전대", "limit": True},
    {"query": " " * 5, "limit": 4},
    {"query": "안전대", "unexpected": True},
    {"limit": 4},
])
def test_invalid_arguments(args):
    with pytest.raises((ValidationError, ValueError)):
        validate_tool_request(
            "retrieval",
            request(args=args),
        )


def test_unknown_tool_rejected():
    with pytest.raises(ToolDenied):
        validate_tool_request(
            "retrieval",
            request(name="delete_documents"),
        )


def test_role_permission_rejected():
    with pytest.raises(ToolDenied):
        validate_tool_request(
            "answer",
            request(),
        )


def test_verification_full_chunk_id():
    chunk_id = "a" * 64 + ":3:0"

    result = validate_tool_request(
        "verification",
        request(
            name="get_evidence",
            args={"chunk_ids": [chunk_id]},
        ),
    )

    assert result["chunk_ids"] == [chunk_id]


def test_invalid_chunk_id():
    with pytest.raises(ValidationError):
        validate_tool_request(
            "verification",
            request(
                name="get_evidence",
                args={"chunk_ids": ["FALL-01"]},
            ),
        )


def test_harness_required():
    tools = Mock()

    with pytest.raises(ValueError, match="Harness required"):
        execute_tool_request(
            tools,
            None,
            role="retrieval",
            request=request(),
        )

    tools.call.assert_not_called()


def test_denied_request_never_reaches_tools():
    tools = Mock()
    harness = Harness()

    with pytest.raises(ToolDenied):
        execute_tool_request(
            tools,
            harness,
            role="answer",
            request=request(),
        )

    tools.call.assert_not_called()
    assert harness.usage.tool_calls == 0


def test_invalid_args_never_reach_tools():
    tools = Mock()
    harness = Harness()

    with pytest.raises(ValidationError):
        execute_tool_request(
            tools,
            harness,
            role="retrieval",
            request=request(
                args={"query": "안전대", "limit": "4"}
            ),
        )

    tools.call.assert_not_called()
    assert harness.usage.tool_calls == 0


def test_existing_tool_registry_and_harness(monkeypatch):
    tools = Tools(backend=Mock())
    harness = Harness(Limits(max_tool_calls=1))

    search = Mock(return_value=[{
        "id": "synthetic-id",
        "source": "synthetic.pdf",
    }])

    monkeypatch.setattr(
        tools,
        "search_documents",
        search,
    )

    result = execute_tool_request(
        tools,
        harness,
        role="retrieval",
        request=request(),
    )

    assert len(result) == 1
    assert harness.usage.tool_calls == 1

    search.assert_called_once_with(
        query="안전대",
        limit=4,
    )

    with pytest.raises(HarnessStop) as exc:
        execute_tool_request(
            tools,
            harness,
            role="retrieval",
            request=request(),
        )

    assert exc.value.code == "MAX_TOOL_CALLS"
    assert search.call_count == 1
    assert harness.usage.tool_calls == 1
