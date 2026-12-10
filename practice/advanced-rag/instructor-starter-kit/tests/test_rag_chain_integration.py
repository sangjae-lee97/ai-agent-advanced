
"""Chapter 02 LCEL API integration tests.

Real FastAPI and LCEL execution with synthetic retrieval
and model responses. No external API or database calls.
"""

import pytest

from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableLambda

import langchain_openai
import api.index as poc


client = TestClient(poc.app)

TOKEN = "synthetic-test-token"

EVIDENCE = [
    {
        "id": "FALL-01",
        "source": "synthetic.pdf",
        "page": 1,
        "content": "교육용 합성 안전대 실제 수량 8개",
        "similarity": 0.9,
    },
    {
        "id": "FALL-02",
        "source": "synthetic.pdf",
        "page": 2,
        "content": "교육용 합성 안전대 필요 수량 10개",
        "similarity": 0.8,
    },
]


@pytest.fixture
def live_env(monkeypatch):
    monkeypatch.setenv("LIVE_ENABLED", "1")
    monkeypatch.setenv("POC_TOKEN", TOKEN)
    monkeypatch.setenv("LIVE_MAX_REQUESTS", "10")
    monkeypatch.setenv("CHAT_MODEL", "synthetic-model")
    monkeypatch.setenv("CHAT_MAX_TOKENS", "400")
    monkeypatch.setenv("RAG_DATA_MODE", "legacy")
    monkeypatch.setenv("LANGSMITH_TRACING", "false")
    monkeypatch.setenv("LANGCHAIN_TRACING_V2", "false")

    monkeypatch.delenv(
        "ONLINE_INGEST_MODE",
        raising=False,
    )

    monkeypatch.setattr(poc, "_live_admitted", 0)


def ask(live=True, authorized=True):
    headers = {}

    if authorized:
        headers["Authorization"] = f"Bearer {TOKEN}"

    return client.post(
        "/api/query",
        json={
            "question": "안전대 실제 수량",
            "live": live,
        },
        headers=headers,
    )


def install_retrieval(monkeypatch, evidence):
    calls = []

    def fake_retrieve(state):
        calls.append(state)

        return {
            "evidence": evidence,
            "usage": {
                "embedding_calls": 1,
                "llm_calls": 0,
                "http_requests": {
                    "embedding": 1,
                },
            },
        }

    monkeypatch.setattr(poc, "retrieve", fake_retrieve)

    return calls


def install_model(
    monkeypatch,
    answer=None,
    fail=False,
):
    calls = []
    settings = []

    def invoke_model(value):
        calls.append(value)

        if fail:
            raise RuntimeError("Synthetic model failure")

        return AIMessage(
            content=answer,
            usage_metadata={
                "input_tokens": 20,
                "output_tokens": 10,
                "total_tokens": 30,
            },
            response_metadata={
                "finish_reason": "stop",
            },
        )

    def factory(**kwargs):
        settings.append(kwargs)

        return RunnableLambda(invoke_model)

    monkeypatch.setattr(
        langchain_openai,
        "ChatOpenAI",
        factory,
    )

    return calls, settings


def test_live_lcel_valid_citation(
    monkeypatch,
    live_env,
):
    retrieval_calls = install_retrieval(
        monkeypatch,
        EVIDENCE,
    )

    model_calls, settings = install_model(
        monkeypatch,
        "실제 수량은 8개입니다. [출처: FALL-01]",
    )

    response = ask()

    assert response.status_code == 200

    result = response.json()

    assert result["mode"] == "LIVE"
    assert result["route"] == "prevention"
    assert len(retrieval_calls) == 1
    assert len(model_calls) == 1

    assert settings[0]["max_retries"] == 0
    assert settings[0]["max_tokens"] == 400

    assert result["usage"]["embedding_calls"] == 1
    assert result["usage"]["llm_calls"] == 1
    assert result["usage"]["input_tokens"] == 20
    assert result["usage"]["output_tokens"] == 10

    # Existing sources remain retrieval candidates.
    assert len(result["sources"]) == 2

    # Citations contain only the cited candidate.
    assert len(result["citations"]) == 1
    assert result["citations"][0]["id"] == "FALL-01"
    assert result["citations"][0]["source"] == "synthetic.pdf"
    assert result["citations"][0]["page"] == 1

    assert (
        result["validation"]["citation_membership"]
        == "PASS"
    )

    assert (
        result["validation"]["semantic_grounding"]
        == "NOT_RUN"
    )


def test_unknown_citation_blocked(
    monkeypatch,
    live_env,
):
    install_retrieval(monkeypatch, EVIDENCE)

    model_calls, _ = install_model(
        monkeypatch,
        "8개입니다. [출처: UNKNOWN]",
    )

    response = ask()

    assert response.status_code == 503
    assert len(model_calls) == 1
    assert response.headers.get("x-trace-id")


def test_empty_evidence_skips_model(
    monkeypatch,
    live_env,
):
    install_retrieval(monkeypatch, [])

    model_calls, settings = install_model(
        monkeypatch,
        "unexpected answer",
    )

    response = ask()

    assert response.status_code == 200

    result = response.json()

    assert "보류" in result["answer"]
    assert result["sources"] == []
    assert result["citations"] == []
    assert result["usage"]["llm_calls"] == 0
    assert model_calls == []
    assert settings == []


def test_unauthorized_skips_retrieval_and_model(
    monkeypatch,
    live_env,
):
    retrieval_calls = install_retrieval(
        monkeypatch,
        EVIDENCE,
    )

    model_calls, settings = install_model(
        monkeypatch,
        "unexpected answer",
    )

    response = ask(authorized=False)

    assert response.status_code == 403
    assert retrieval_calls == []
    assert model_calls == []
    assert settings == []


def test_request_limit_skips_retrieval_and_model(
    monkeypatch,
    live_env,
):
    monkeypatch.setenv(
        "LIVE_MAX_REQUESTS",
        "0",
    )

    retrieval_calls = install_retrieval(
        monkeypatch,
        EVIDENCE,
    )

    model_calls, settings = install_model(
        monkeypatch,
        "unexpected answer",
    )

    response = ask()

    assert response.status_code == 429
    assert retrieval_calls == []
    assert model_calls == []
    assert settings == []


def test_model_failure_does_not_retry(
    monkeypatch,
    live_env,
):
    install_retrieval(monkeypatch, EVIDENCE)

    model_calls, settings = install_model(
        monkeypatch,
        fail=True,
    )

    response = ask()

    assert response.status_code == 503
    assert len(model_calls) == 1
    assert settings[0]["max_retries"] == 0


def test_mock_contract_unchanged(
    monkeypatch,
    live_env,
):
    model_calls, settings = install_model(
        monkeypatch,
        "unexpected answer",
    )

    response = ask(
        live=False,
        authorized=False,
    )

    assert response.status_code == 200

    result = response.json()

    assert set(result) == {
        "mode",
        "route",
        "answer",
        "sources",
        "usage",
    }

    assert result["mode"] == "MOCK"
    assert result["sources"] == []
    assert result["usage"]["embedding_calls"] == 0
    assert result["usage"]["llm_calls"] == 0

    assert model_calls == []
    assert settings == []
