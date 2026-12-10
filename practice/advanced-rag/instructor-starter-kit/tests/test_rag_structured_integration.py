"""Chapter 02 structured RAG API integration tests."""

import pytest

from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableLambda

import langchain_openai
import api.index as poc

from api.rag_chain import RAGAnswer


client = TestClient(poc.app)
TOKEN = "synthetic-structured-test-token"

EVIDENCE = [
    {
        "id": "FALL-01",
        "source": "synthetic.pdf",
        "page": 1,
        "content": "Synthetic evidence: 8 items.",
        "similarity": 0.9,
    },
    {
        "id": "FALL-02",
        "source": "synthetic.pdf",
        "page": 2,
        "content": "Synthetic evidence: 10 items.",
        "similarity": 0.8,
    },
]


@pytest.fixture
def live_env(monkeypatch):
    settings = {
        "LIVE_ENABLED": "1",
        "POC_TOKEN": TOKEN,
        "LIVE_MAX_REQUESTS": "10",
        "CHAT_MODEL": "synthetic-model",
        "CHAT_MAX_TOKENS": "400",
        "RAG_OUTPUT_MODE": "structured",
        "RAG_DATA_MODE": "legacy",
        "LANGSMITH_TRACING": "false",
        "LANGCHAIN_TRACING_V2": "false",
    }

    for name, value in settings.items():
        monkeypatch.setenv(name, value)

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

    def retrieve(state):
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

    monkeypatch.setattr(poc, "retrieve", retrieve)

    return calls


def install_model(
    monkeypatch,
    answer=None,
    sources=None,
    abstained=False,
    parsing_error=None,
    finish_reason="stop",
    fail=False,
):
    calls = []
    settings = []

    class FakeModel:
        def with_structured_output(self, schema, **kwargs):
            assert schema is RAGAnswer
            assert kwargs["include_raw"] is True
            assert kwargs["strict"] is True
            assert kwargs["method"] == "json_schema"

            def invoke(value):
                calls.append(value)

                if fail:
                    raise RuntimeError(
                        "Synthetic model failure"
                    )

                parsed = {
                    "answer": answer,
                    "sources": sources,
                    "abstained": abstained,
                }

                return {
                    "raw": AIMessage(
                        content="",
                        usage_metadata={
                            "input_tokens": 20,
                            "output_tokens": 10,
                            "total_tokens": 30,
                        },
                        response_metadata={
                            "finish_reason": finish_reason,
                        },
                    ),
                    "parsed": parsed,
                    "parsing_error": parsing_error,
                }

            return RunnableLambda(invoke)

    def factory(**kwargs):
        settings.append(kwargs)
        return FakeModel()

    monkeypatch.setattr(
        langchain_openai,
        "ChatOpenAI",
        factory,
    )

    return calls, settings


def test_structured_live_success(monkeypatch, live_env):
    retrieval = install_retrieval(
        monkeypatch,
        EVIDENCE,
    )

    calls, settings = install_model(
        monkeypatch,
        answer="실제 수량은 8개입니다.",
        sources=["FALL-01"],
    )

    response = ask()

    assert response.status_code == 200

    data = response.json()

    assert data["mode"] == "LIVE"
    assert data["route"] == "prevention"
    assert data["answer"] == "실제 수량은 8개입니다."
    assert data["abstained"] is False

    assert len(data["sources"]) == 2
    assert len(data["citations"]) == 1
    assert data["citations"][0]["id"] == "FALL-01"

    assert data["validation"]["schema"] == "PASS"
    assert data["validation"]["citation_membership"] == "PASS"
    assert data["validation"]["semantic_grounding"] == "NOT_RUN"
    assert data["validation"]["output_mode"] == "structured"

    assert data["usage"]["llm_calls"] == 1
    assert data["usage"]["embedding_calls"] == 1
    assert data["usage"]["input_tokens"] == 20
    assert data["usage"]["output_tokens"] == 10

    assert len(retrieval) == 1
    assert len(calls) == 1
    assert settings[0]["max_retries"] == 0
    assert settings[0]["max_tokens"] == 400


def test_structured_unknown_source(monkeypatch, live_env):
    install_retrieval(monkeypatch, EVIDENCE)

    calls, _ = install_model(
        monkeypatch,
        answer="8개",
        sources=["UNKNOWN"],
    )

    response = ask()

    assert response.status_code == 503
    assert response.headers.get("x-trace-id")
    assert len(calls) == 1


def test_structured_missing_sources(monkeypatch, live_env):
    install_retrieval(monkeypatch, EVIDENCE)

    calls, _ = install_model(
        monkeypatch,
        answer="8개",
        sources=[],
        abstained=False,
    )

    assert ask().status_code == 503
    assert len(calls) == 1


def test_structured_abstention(monkeypatch, live_env):
    install_retrieval(monkeypatch, EVIDENCE)

    calls, _ = install_model(
        monkeypatch,
        answer="근거 부족",
        sources=[],
        abstained=True,
    )

    response = ask()

    assert response.status_code == 200

    data = response.json()

    assert data["abstained"] is True
    assert data["citations"] == []
    assert "보류" in data["answer"]
    assert data["validation"]["abstention_contract"] == "PASS"
    assert len(calls) == 1


def test_structured_empty_evidence(monkeypatch, live_env):
    install_retrieval(monkeypatch, [])

    calls, settings = install_model(monkeypatch)

    response = ask()

    assert response.status_code == 200

    data = response.json()

    assert data["abstained"] is True
    assert data["sources"] == []
    assert data["citations"] == []
    assert data["usage"]["llm_calls"] == 0
    assert data["validation"]["schema"] == "NOT_RUN"
    assert calls == []
    assert settings == []


def test_structured_parsing_failure(monkeypatch, live_env):
    install_retrieval(monkeypatch, EVIDENCE)

    calls, _ = install_model(
        monkeypatch,
        parsing_error=RuntimeError(
            "Synthetic parsing failure"
        ),
    )

    assert ask().status_code == 503
    assert len(calls) == 1


def test_structured_truncated_response(monkeypatch, live_env):
    install_retrieval(monkeypatch, EVIDENCE)

    calls, _ = install_model(
        monkeypatch,
        answer="8개",
        sources=["FALL-01"],
        finish_reason="length",
    )

    assert ask().status_code == 503
    assert len(calls) == 1


def test_structured_no_fallback(monkeypatch, live_env):
    install_retrieval(monkeypatch, EVIDENCE)

    calls, settings = install_model(
        monkeypatch,
        fail=True,
    )

    assert ask().status_code == 503
    assert len(calls) == 1
    assert len(settings) == 1
    assert settings[0]["max_retries"] == 0


def test_invalid_output_mode_before_retrieval(
    monkeypatch,
    live_env,
):
    monkeypatch.setenv(
        "RAG_OUTPUT_MODE",
        "invalid-mode",
    )

    retrieval = install_retrieval(
        monkeypatch,
        EVIDENCE,
    )

    calls, settings = install_model(monkeypatch)

    assert ask().status_code == 503
    assert retrieval == []
    assert calls == []
    assert settings == []


def test_structured_unauthorized(monkeypatch, live_env):
    retrieval = install_retrieval(
        monkeypatch,
        EVIDENCE,
    )

    calls, settings = install_model(monkeypatch)

    assert ask(authorized=False).status_code == 403
    assert retrieval == []
    assert calls == []
    assert settings == []


def test_structured_request_limit(monkeypatch, live_env):
    monkeypatch.setenv("LIVE_MAX_REQUESTS", "0")

    retrieval = install_retrieval(
        monkeypatch,
        EVIDENCE,
    )

    calls, settings = install_model(monkeypatch)

    assert ask().status_code == 429
    assert retrieval == []
    assert calls == []
    assert settings == []


def test_structured_mode_mock_contract(
    monkeypatch,
    live_env,
):
    calls, settings = install_model(monkeypatch)

    response = ask(
        live=False,
        authorized=False,
    )

    assert response.status_code == 200

    data = response.json()

    assert set(data) == {
        "mode",
        "route",
        "answer",
        "sources",
        "usage",
    }

    assert data["mode"] == "MOCK"
    assert data["usage"]["embedding_calls"] == 0
    assert data["usage"]["llm_calls"] == 0
    assert calls == []
    assert settings == []
