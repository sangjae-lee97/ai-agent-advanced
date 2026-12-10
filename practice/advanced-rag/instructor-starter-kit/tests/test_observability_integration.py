"""Verify observability integration with the RAG execution path."""

from contextlib import contextmanager

import pytest
import langchain_openai

from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableLambda

import api.index as poc


@pytest.mark.parametrize("approval,expected", [
    (None, False),
    ("0", False),
    ("1", True),
    ("true", False),
])
def test_observability_approval_gate(
    monkeypatch, approval, expected
):
    monkeypatch.setenv("RAG_OUTPUT_MODE", "text")
    monkeypatch.setenv("RAG_DATA_MODE", "legacy")
    monkeypatch.setenv("CHAT_MODEL", "synthetic-model")
    monkeypatch.delenv("ONLINE_INGEST_MODE", raising=False)

    if approval is None:
        monkeypatch.delenv(
            "RAG_TRACE_APPROVED", raising=False
        )
    else:
        monkeypatch.setenv(
            "RAG_TRACE_APPROVED", approval
        )

    observed = []
    model_calls = []

    @contextmanager
    def fake_observe(**kwargs):
        observed.append(kwargs)
        yield

    def fake_model(value):
        model_calls.append(value)

        return AIMessage(
            content="8 items. [source: FALL-01]",
            usage_metadata={
                "input_tokens": 20,
                "output_tokens": 10,
                "total_tokens": 30,
            },
            response_metadata={
                "finish_reason": "stop",
            },
        )

    monkeypatch.setattr(poc, "observe", fake_observe)

    monkeypatch.setattr(
        langchain_openai,
        "ChatOpenAI",
        lambda **kwargs: RunnableLambda(fake_model),
    )

    result = poc.specialist({
        "question": "Synthetic question",
        "live": True,
        "route": "prevention",
        "evidence": [{
            "id": "FALL-01",
            "source": "synthetic.pdf",
            "page": 1,
            "content": "8 items",
        }],
    })

    assert len(observed) == 1
    assert observed[0]["allow_external"] is expected
    assert observed[0]["chapter"] == "02"
    assert observed[0]["component"] == "lcel"
    assert observed[0]["mode"] == "LIVE"

    assert len(model_calls) == 1
    assert result["usage"]["llm_calls"] == 1


@pytest.mark.parametrize("live,evidence", [
    (False, []),
    (False, [{"id": "FALL-01"}]),
    (True, []),
])
def test_no_observability_for_early_abstention(
    monkeypatch, live, evidence
):
    def forbidden(*args, **kwargs):
        raise AssertionError("Unexpected execution")

    monkeypatch.setattr(poc, "observe", forbidden)
    monkeypatch.setattr(
        langchain_openai, "ChatOpenAI", forbidden
    )

    result = poc.specialist({
        "question": "Synthetic question",
        "live": live,
        "route": "prevention",
        "evidence": evidence,
    })

    assert isinstance(result["answer"], str)
    assert result["answer"]
