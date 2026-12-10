
import pytest

from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableLambda

from api.rag_chain import (
    PROMPT,
    build_prompt_input,
    build_rag_chain,
    validate_citations,
)


EVIDENCE = [
    {
        "id": "FALL-01",
        "source": "synthetic.pdf",
        "page": 1,
        "content": "교육용 합성 안전대 실제 수량 8개",
    },
    {
        "id": "FALL-02",
        "source": "synthetic.pdf",
        "page": 2,
        "content": "교육용 합성 안전대 필요 수량 10개",
    },
]

MESSAGES = [
    ("system", "제공된 근거만 사용한다."),
    ("human", "안전대 실제 수량"),
]


def test_prompt_input():
    result = build_prompt_input(MESSAGES)

    assert result == {
        "system_text": "제공된 근거만 사용한다.",
        "human_text": "안전대 실제 수량",
    }


def test_prompt_preserves_messages():
    value = PROMPT.invoke(build_prompt_input(MESSAGES))
    messages = value.to_messages()

    assert [m.type for m in messages] == ["system", "human"]
    assert messages[0].content == MESSAGES[0][1]
    assert messages[1].content == MESSAGES[1][1]


def test_invalid_message_roles():
    with pytest.raises(ValueError):
        build_prompt_input([
            ("human", "wrong role"),
            ("system", "wrong role"),
        ])


def test_chain_preserves_answer_and_metadata():
    calls = []

    def mock_model(value):
        calls.append(value)

        return AIMessage(
            content="실제 수량은 8개입니다. [출처: FALL-01]",
            usage_metadata={
                "input_tokens": 20,
                "output_tokens": 10,
                "total_tokens": 30,
            },
            response_metadata={
                "finish_reason": "stop",
            },
        )

    chain = build_rag_chain(
        RunnableLambda(mock_model),
        lambda message: message.content,
    )

    result = chain.invoke(MESSAGES)

    assert len(calls) == 1
    assert result["answer"] == (
        "실제 수량은 8개입니다. [출처: FALL-01]"
    )
    assert isinstance(result["message"], AIMessage)
    assert result["message"].usage_metadata["total_tokens"] == 30
    assert result["message"].response_metadata["finish_reason"] == "stop"


def test_valid_citation():
    result = validate_citations(
        "실제 수량은 8개입니다. [출처: FALL-01]",
        EVIDENCE,
    )

    assert result["citations"] == [
        {
            "id": "FALL-01",
            "source": "synthetic.pdf",
            "page": 1,
        }
    ]

    assert result["validation"]["citation_membership"] == "PASS"
    assert result["validation"]["semantic_grounding"] == "NOT_RUN"


def test_unknown_citation_rejected():
    with pytest.raises(ValueError, match="Unknown citation ID"):
        validate_citations(
            "실제 수량은 8개입니다. [출처: UNKNOWN]",
            EVIDENCE,
        )


def test_duplicate_citations():
    result = validate_citations(
        "8개 [출처: FALL-01] [출처: FALL-01]",
        EVIDENCE,
    )

    assert len(result["citations"]) == 1
    assert result["validation"]["citation_count"] == 1


def test_multiple_citations():
    result = validate_citations(
        "실제 8개 [출처: FALL-01], 필요 10개 [출처: FALL-02]",
        EVIDENCE,
    )

    assert len(result["citations"]) == 2
    assert result["validation"]["citation_count"] == 2


def test_no_citation_not_marked_pass():
    result = validate_citations(
        "근거 부족으로 답변을 보류합니다.",
        [],
    )

    assert result["citations"] == []
    assert result["validation"]["citation_membership"] == "NOT_RUN"


def test_source_metadata_preserved():
    evidence = [{
        **EVIDENCE[0],
        "document_id": "DOC-01",
        "version": 1,
        "material": "synthetic",
        "page_start": 1,
        "page_end": 1,
    }]

    result = validate_citations(
        "8개 [출처: FALL-01]",
        evidence,
    )

    citation = result["citations"][0]

    assert citation["document_id"] == "DOC-01"
    assert citation["version"] == 1
    assert citation["material"] == "synthetic"
    assert citation["page_start"] == 1
    assert citation["page_end"] == 1


def test_schema_and_citation_do_not_prove_truth():
    result = validate_citations(
        "실제 수량은 99개입니다. [출처: FALL-01]",
        EVIDENCE,
    )

    assert result["validation"]["citation_membership"] == "PASS"
    assert result["validation"]["semantic_grounding"] == "NOT_RUN"


def test_model_failure_no_retry():
    calls = []

    def failing_model(value):
        calls.append(value)
        raise RuntimeError("Synthetic model failure")

    chain = build_rag_chain(
        RunnableLambda(failing_model),
        lambda message: message.content,
    )

    with pytest.raises(RuntimeError, match="Synthetic model failure"):
        chain.invoke(MESSAGES)

    assert len(calls) == 1
