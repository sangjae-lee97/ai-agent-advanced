
"""Chapter 02 LCEL integration for the existing RAG service."""

import re

from langchain_core.messages import AIMessage
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.runnables import RunnableLambda
from pydantic import BaseModel, ConfigDict, model_validator


CITATION_PATTERN = re.compile(
    r"\[출처:\s*([^\[\]\r\n]+)\]"
)

EXTENDED_CITATION_PATTERN = re.compile(
    r"【출처:[^】\r\n]*?\bID\s*`([^`\r\n]+)`[^】\r\n]*】"
)

STRUCTURED_INSTRUCTION = (
    "\n\n답변은 지정된 구조화 출력 스키마를 따른다."
    "\n- answer: 제공된 근거만 사용한 한국어 답변."
    "\n- sources: 답변에 실제 사용한 evidence의 전체 id 목록."
    "\n- abstained: 근거 부족으로 답변을 전부 보류하면 true."
    "\n- 답변이 보류되면 sources는 빈 목록이어야 한다."
    "\n- 답변이 보류되지 않으면 sources에 근거 ID가 있어야 한다."
    "\n- answer 본문에는 출처 표기를 직접 생성하지 않는다."
    "\n- 출처는 sources 필드로만 반환한다."
)

ABSTENTION_ANSWER = (
    "검증된 근거가 없어 답변을 보류합니다. "
    "교육용 파일럿입니다."
)


class RAGAnswer(BaseModel):
    model_config = ConfigDict(
        strict=True,
        extra="forbid",
    )

    answer: str
    sources: list[str]
    abstained: bool

    @model_validator(mode="after")
    def validate_contract(self):
        if not self.answer.strip():
            raise ValueError("Empty answer")

        if self.abstained and self.sources:
            raise ValueError(
                "Abstention must not contain sources"
            )

        if not self.abstained and not self.sources:
            raise ValueError(
                "Non-abstained answer requires sources"
            )

        if any(
            not source.strip()
            or source != source.strip()
            for source in self.sources
        ):
            raise ValueError("Invalid source ID")

        if len(set(self.sources)) != len(self.sources):
            raise ValueError("Duplicate source IDs")

        return self


def build_prompt_input(messages):
    """Convert existing messages to LCEL prompt variables."""

    if len(messages) != 2:
        raise ValueError("Expected system and human messages")

    system, human = messages

    if system[0] != "system" or human[0] != "human":
        raise ValueError("Invalid message roles")

    if not isinstance(system[1], str):
        raise ValueError("Invalid system message")

    if not isinstance(human[1], str):
        raise ValueError("Invalid human message")

    return {
        "system_text": system[1],
        "human_text": human[1],
    }


def build_structured_prompt_input(messages):
    result = build_prompt_input(messages)

    system = result["system_text"]

    replacements = (
        (
            "제공된 근거만 사용하고 출처 ID를 표시한다.",
            "제공된 근거만 사용하고 실제 사용한 출처 ID를 sources에 반환한다.",
        ),
        (
            "각 사실 바로 뒤에 그 사실이 적힌 evidence의 id 전체를 [출처: id] 형식으로 표시한다.",
            "각 사실의 근거가 되는 evidence의 id 전체를 sources에 반환한다.",
        ),
    )

    for before, after in replacements:
        system = system.replace(before, after)

    result["system_text"] = system + STRUCTURED_INSTRUCTION

    return result


PROMPT = ChatPromptTemplate.from_messages([
    ("system", "{system_text}"),
    ("human", "{human_text}"),
])


def extract_citation_ids(answer):
    """Recognize the known legacy citation formats."""

    if not isinstance(answer, str):
        raise ValueError("Invalid answer type")

    matches = []

    for pattern in (
        CITATION_PATTERN,
        EXTENDED_CITATION_PATTERN,
    ):
        for match in pattern.finditer(answer):
            matches.append(
                (match.start(), match.group(1).strip())
            )

    matches.sort(key=lambda item: item[0])

    return list(dict.fromkeys(
        value for _, value in matches
    ))


def validate_source_ids(source_ids, evidence):
    """Validate citation membership against retrieved candidates."""

    candidates = {}

    for row in evidence:
        chunk_id = row["id"]

        if not isinstance(chunk_id, str) or not chunk_id:
            raise ValueError("Invalid candidate ID")

        candidates[chunk_id] = row

    cited_ids = list(dict.fromkeys(source_ids))

    if any(
        chunk_id not in candidates
        for chunk_id in cited_ids
    ):
        raise ValueError("Unknown citation ID")

    citations = []

    for chunk_id in cited_ids:
        row = candidates[chunk_id]

        citation = {
            "id": row["id"],
            "source": row["source"],
            "page": row["page"],
        }

        for field in (
            "document_id",
            "version",
            "material",
            "page_start",
            "page_end",
        ):
            if field in row:
                citation[field] = row[field]

        citations.append(citation)

    return {
        "citations": citations,
        "validation": {
            "citation_membership": (
                "PASS" if cited_ids else "NOT_RUN"
            ),
            "semantic_grounding": "NOT_RUN",
            "candidate_count": len(candidates),
            "citation_count": len(citations),
        },
    }


def validate_citations(answer, evidence):
    """Backward-compatible legacy citation validation."""

    return validate_source_ids(
        extract_citation_ids(answer),
        evidence,
    )


def validate_structured_answer(answer, evidence):
    """Validate schema, source membership and abstention contract."""

    if isinstance(answer, RAGAnswer):
        payload = answer.model_dump()
    else:
        payload = answer

    parsed = RAGAnswer.model_validate(payload)

    if re.search(r"[\[【]\s*출처\s*:", parsed.answer):
        raise ValueError(
            "Structured answer must not contain inline citations"
        )

    result = validate_source_ids(
        parsed.sources,
        evidence,
    )

    result["validation"]["schema"] = "PASS"
    result["validation"]["abstention_contract"] = "PASS"
    result["validation"]["output_mode"] = "structured"

    result["abstained"] = parsed.abstained

    result["answer"] = (
        ABSTENTION_ANSWER
        if parsed.abstained
        else parsed.answer
    )

    return result


def parse_structured_message(result):
    """Keep the parsed answer and original AIMessage."""

    if not isinstance(result, dict):
        raise ValueError("Invalid structured output")

    if not {"raw", "parsed", "parsing_error"}.issubset(result):
        raise ValueError("Incomplete structured output envelope")

    raw = result["raw"]
    parsed = result["parsed"]
    error = result["parsing_error"]

    if error is not None:
        raise ValueError("Structured output parsing failed")

    if not isinstance(raw, AIMessage):
        raise ValueError("Missing raw AIMessage")

    metadata = raw.response_metadata or {}

    if (
        metadata.get("finish_reason") == "length"
        or metadata.get("status") == "incomplete"
    ):
        raise ValueError("Incomplete structured model response")

    if parsed is None:
        raise ValueError("Missing parsed answer")

    if isinstance(parsed, RAGAnswer):
        payload = parsed.model_dump()
    else:
        payload = parsed

    parsed = RAGAnswer.model_validate(payload)

    return {
        "message": raw,
        "answer": parsed.answer,
        "structured": parsed,
    }


def build_rag_chain(model, text_extractor):
    """Existing LCEL text generation path."""

    def parse_message(message):
        return {
            "message": message,
            "answer": str(text_extractor(message)),
        }

    return (
        RunnableLambda(
            build_prompt_input,
            name="BuildPromptInput",
        )
        | PROMPT
        | model
        | RunnableLambda(
            parse_message,
            name="AnswerAndMetadataParser",
        )
    )


def build_structured_rag_chain(model):
    """Native structured output with raw metadata preserved."""

    structured_model = model.with_structured_output(
        RAGAnswer,
        method="json_schema",
        include_raw=True,
        strict=True,
    )

    return (
        RunnableLambda(
            build_structured_prompt_input,
            name="BuildStructuredPromptInput",
        )
        | PROMPT
        | structured_model
        | RunnableLambda(
            parse_structured_message,
            name="StructuredAnswerAndMetadataParser",
        )
    )
