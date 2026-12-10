# SAFETY / LAB - Persistent Project Handoff

Last updated: 2026-12-10

## 1. Project objective

Build one cumulative industrial safety RAG and Agent platform.
Each chapter adds reusable capabilities to the existing system.

The objective is not merely to complete isolated tutorial exercises.

## 2. Repository and runtime

Repository:
https://github.com/sangjae-lee97/ai-agent-advanced

Upstream:
https://github.com/GilbertMoon/ai-agent-practice

Local repository:
C:/dev/ai-agent-advanced

Starter Kit:
practice/advanced-rag/instructor-starter-kit

Python 3.12.10
langchain-core 1.9.0
langchain-openai 1.8.6
pydantic 2.14.4
langsmith 0.16.8

Do not upgrade dependencies without checking compatibility.

## 3. Current deployment baseline

Verified Chapter 02 implementation commit:
3fb84a29bc5b14372fe6995e34dbd79130a176f2

Documentation commit:
1012344

Production URL:
https://ai-agent-advanced-beryl.vercel.app/

Vercel Production health, MOCK regulation/prevention routes,
and unauthorized LIVE rejection were verified.

Production remains MOCK. Deployed code does not establish
a working Vercel-to-Supabase LIVE connection.

## 4. Existing implemented architecture

React frontend
    -> FastAPI /api/query
    -> authentication and execution limits
    -> deterministic route
    -> retrieval
    -> LCEL prompt/model/parser
    -> citation validation
    -> API response

Separate existing Agent, MCP, PDF registration and CRUD
execution paths must be preserved.

## 5. Chapter 01 capabilities

- PDF extraction and chunking.
- OpenAI embeddings.
- Personal PostgreSQL schema and pgvector retrieval.
- Direct PostgreSQL access through api/rag_db.py.
- Existing RAG and API authentication.
- Personalized SAFETY / LAB frontend.
- LangSmith APAC Agent.
- 363 backend regression tests.

Current verified personal corpus:
D18.pdf, three chunks, 1536-dimensional embeddings.

## 6. Chapter 02 capabilities

### api/rag_chain.py

- LCEL-based generation.
- Existing prompt construction preservation.
- Native structured output.
- Pydantic RAGAnswer schema.
- Raw AIMessage and usage metadata preservation.
- Citation ID membership validation.
- Abstention consistency checks.
- Parsing failure and incomplete structured response rejection.

### api/observability.py

- Reusable LangSmith Agent observation context.
- Explicit Agent destination.
- Existing APAC Agent preserved.
- External tracing requires explicit permission.
- Synthetic and real nested LCEL traces verified.
- Current scope is the generation chain, not the entire RAG pipeline.

### Frontend

- Validation status panel.
- Separate retrieval candidates and citations.
- Execution details and token usage.
- Existing Agent, PDF and CRUD panels preserved.
- MOCK and synthetic structured response rendering verified.

### Runtime configuration

RAG_OUTPUT_MODE=text or structured.
Default is text for compatibility.

RAG_TRACE_APPROVED=0 by default.
External RAG tracing also requires LANGSMITH_TRACING=true.

## 7. Tool Calling advanced extension

New reusable files:

agentic/tool_adapter.py
tests/test_tool_adapter.py

Implemented:

- ToolRequest normalized model output contract.
- LangChain AIMessage tool_calls adapter.
- JSON function-call output adapter.
- Duplicate call ID rejection.
- Existing ROLE_TOOLS permission checks.
- Strict Pydantic argument validation.
- Existing Harness and Tools.call integration.
- Mandatory harness for adapter execution.

Verified:

- 21/21 new unit tests.
- ChatOpenAI bind_tools with MockTransport.
- ToolMessage construction and call ID correlation.
- Existing tool-call budget enforcement.
- No external model calls or database writes during these tests.

IMPORTANT:

The adapter is implemented and locally tested.
It is not connected to the production Agent execution path.
Its deployment status must be checked against Git and Vercel.

Do not claim autonomous model tool selection is operational.

Do not recreate this adapter in later chapters.
Inspect and extend it where appropriate.

## 8. Existing Agent architecture

agentic/agents.py
agentic/graph.py
agentic/chains.py
agentic/tools.py
agentic/harness.py
agentic/mcp_server.py

The existing Agent workflow uses deterministic planning,
retrieval, evidence selection and verification.

The answer agent uses an LLM.

Existing capabilities include:

- LangGraph state and routing.
- Parallel retrieval subagents.
- Bounded replanning and answer regeneration.
- Structured AgentAnswer.
- Role-based tool permissions.
- Tool, token, cost and deadline limits.
- Read-only MCP tools.

Reuse this architecture rather than building a duplicate agent.

## 9. Critical integration gap

The personal RAG uses direct PostgreSQL credentials.

The inherited Agent/MCP LIVE backend uses a Supabase
service-role-based backend.

These are different execution paths.

Before activating Agent or MCP LIVE:

- Implement and verify personal PostgreSQL-compatible retrieval.
- Preserve account and schema isolation.
- Do not use shared service_role credentials.
- Preserve existing tool permission and harness checks.

Do not enable MCP LIVE merely because the adapter tests pass.

## 10. Verified test baselines

Chapter 01:
363 backend tests passed.

Chapter 02 main integration:
431 backend tests passed in 18.30 seconds.

Chapter 02 standalone labs:
23 tests passed in 1.571 seconds.

Tool Calling extension:
452 backend tests passed in 18.24 seconds.

Frontend production build:
468 milliseconds.

A new test result must be recorded when code changes.
Historical counts are baselines, not proof of current correctness.

## 11. Unresolved items

- B2 exact-string automatic factual check: FAIL.
- Automatic semantic grounding: NOT_RUN.
- Official development dataset evaluation: HOLD.
- D04 and D16 PDF acquisition: HOLD.
- Full corpus ingestion: NOT_RUN.
- Production LIVE integration: NOT_RUN.
- Tool Calling production Agent integration: NOT_RUN.
- Autonomous model tool selection: NOT_RUN.
- Full tool-call / tool-result / final-answer loop: NOT_RUN.
- Personal PostgreSQL Agent/MCP integration: NOT_RUN.
- Full RAG pipeline tracing: NOT_RUN.
- Actual retrieval performance optimization: NOT_RUN.

Do not silently mark these items as completed.

## 12. Recommended next development direction

For Chapter 03, inspect the new tutorial requirements and
existing document-processing and retrieval modules.

Extend the current document pipeline and retriever while preserving
the Chapter 01 baseline and Chapter 02 output/validation contracts.

For later Agent chapters, reuse tool_adapter.py, Tools, Harness,
existing LangGraph components and the shared observability module.

Do not introduce an unrestricted autonomous tool loop.

## 13. Detailed evidence

Chapter 01:
practice/advanced-rag/instructor-starter-kit/reports/chapter01/baseline_evaluation.md

Chapter 02:
book/lessons/advanced-rag/chapter02/validation_sangjae.md

Portfolio:
practice/advanced-rag/instructor-starter-kit/PORTFOLIO.md

Review actual source and test results when records disagree.
Never include real API keys, passwords, tokens or protected trace URLs.

## Chapter 02 - Local CLI and Online API Execution Policy

### Existing entrypoints

Local CLI:
- scripts/ingest.py
- scripts/batch_ingest.py
- scripts/eval_parsers.py

Online service:
- api/index.py
- src.jsx
- vercel.json

Reuse existing modules rather than creating duplicate pipelines.

### Runtime policy

| Policy | Local CLI | Online API |
|---|---|---|
| Execution | Sequential, batch, async | Invoke |
| Workload | Ingestion, evaluation, experiments | Individual queries |
| Concurrency | Initial proposed limit 2 | Requires load testing |
| Model calls | Explicit approval | MOCK only currently |
| Database | Personal PostgreSQL | LIVE connection not verified |
| Tracing | Approved execution only | Disabled |
| Automatic model retries | Disabled by default | Disabled by default |
| Secrets | Local .env | Server environment |

Vercel configuration specifies maxDuration=120.
This is a platform function setting, not a measured response time.

### Measurement evidence

B3 synthetic I/O delay of 50ms, three inputs:

- Invoke median: 152.27ms
- Batch median: 104.12ms
- Async median: 64.10ms

At zero synthetic delay, sequential invocation was fastest.

Do not generalize synthetic measurements to actual provider performance.

### Integration constraints

The target architecture shares retrieval, LCEL, validation,
observability and tool contracts across execution environments.

Full shared-core integration is not yet verified.

The tool adapter is locally verified but not connected to the
operational Agent execution path.

The inherited Agent and MCP LIVE backends require personal
PostgreSQL integration before activation.

Do not expose local ingestion or administrative operations
through public endpoints without separate authorization and validation.

This exercise establishes the execution policy.
No new runtime functionality or external calls were introduced.

## Chapter 02 - Tutor PR 68/69 selective integration (2026-12-10)

- Upstream: https://github.com/GilbertMoon/ai-agent-practice/pull/68 and https://github.com/GilbertMoon/ai-agent-practice/pull/69.
- Adopted the conservative synthetic quantity evaluator, strict JSON schema/raw response parsing, usage reporting, endpoint allowlists, and regression cases.
- Retained local B3 synthetic delay, warm-up, repetitions, median/min/max and CLI options; retained separate B4 trace policy and existing APAC Agent observability. No production application modules changed.
- Historical B2 LIVE result remains FAIL under the original exact-string contract (exit 1). The recorded answer “안전대의 실제 수량은 8개입니다.” matches the revised quantity pattern; the previously verified source/abstention contract also matches. This is retrospective evaluation of an existing response, not a new LIVE execution. General semantic grounding remains NOT_RUN.
- Added offline GitHub Actions regression on main pushes, PRs and manual dispatch. Initial run: https://github.com/sangjae-lee97/ai-agent-advanced/actions/runs/48495231140 (completed SUCCESS; 29/29 offline unit tests in 1.555s, fixture CLI PASS, unknown source rejected, external model calls=0, DB writes=0).
- No new external model calls or DB writes. Production remains MOCK. Latest full backend baseline remains 452/452; rerun after future application changes.
