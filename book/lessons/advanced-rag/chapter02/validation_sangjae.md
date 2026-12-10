# Chapter 02 — LangChain 및 기존 RAG 통합 검증 기록

## 1. 실험 메타데이터

- 작성자: 이상재
- 실습 기간: 2026-12-09 ~ 2026-12-10
- 서비스: SAFETY / LAB
- 개발 브랜치: main
- Python: 3.12.10
- langchain-core: 1.9.0
- langchain-openai: 1.8.6
- pydantic: 2.14.4
- langsmith: 0.16.8
- 실제 모델: gpt-6-luna
- DB: 기존 개인 PostgreSQL 스키마
- 기존 Chapter 01 기준선 기록 유지

## 2. 기본 및 확장 실습 결과

| ID | 작업 | 실제 결과 | 판정 |
|---|---|---|---|
| S01 | 환경 확인 | 고정 버전 일치, 의존성 충돌 없음 | PASS |
| B0 | 개인 DB 인계 | 계정 및 스키마 일치, vector 연산 정상, 청크 3개 | PASS |
| S02 | Message | system/human 역할 확인 | PASS |
| S03 | Prompt Template | 변수 치환 및 KeyError 확인 | PASS |
| S04 | 가상 모델 | 8개 반환 | PASS |
| S05 | 단계별 입출력 | dict, ChatPromptValue, AIMessage, TextAccessor | PASS |
| S06 | LCEL 실행 | 10개 반환 | PASS |
| S07 | 직접 Python 비교 | 3/3 결과 일치 | PASS |
| S08 | 구조화 출력 | 정상 답변 및 보류 JSON 확인 | PASS |
| S09 | Pydantic 검증 | 형식 오류 거부, 의미 오류 통과 사례 확인 | PASS |
| S10 | 모델 어댑터 | AIMessage/dict 변환, 비지원 형식 거부 | PASS |
| B1 | 근거 포함 LCEL | 정상 출처, 미등록 출처 거부, 빈 근거 보류 | PASS |
| B2 | 실제 모델 연결 | 구조화 출력 성공, 문자열 완전 일치 실패 | FAIL |
| S11 | Batch | 3건 반환, 입력 순서 보존 | PASS |
| S12 | Async/Stream | Async 3건, Stream 2조각 | PASS |
| B3 | 실행 방식 측정 | 50ms/0ms 조건 비교, 모든 결과 일치 | PASS |
| S13 | 자동 테스트 | 23/23, 1.571초 | PASS |
| B4 | LangSmith 합성 Trace | 기존 Agent에서 중첩 노드 확인 | PASS |
| S14 | 수정 전 회귀 | Backend 363/363, 기존 API/DB/UI/Preview 확인 | PASS |
| B5 | 기존 RAG 통합 | 실제 Structured RAG 및 Trace 실행 | PASS |
| B6 | 수정 후 로컬 회귀 | Backend 431/431, Build 성공 | PASS |
| B6 | 신규 Preview 배포 검증 | 배포 후 기록 예정 | NOT_RUN |
| Q | 이해도 평가 | 별도 기록 예정 | NOT_RUN |

## 3. 개정 강의안과 저장소 차이 해결

튜터 원본 및 개인 Fork의 기존 Chapter 02 코드와 개정 강의안 사이에 구현 차이가 있었다.

- 모델 어댑터의 서로 다른 원시 출력 변환 기능이 누락되어 직접 구현했다.
- 기존 테스트 8개를 보존하고 어댑터 테스트 2개를 추가했다.
- 확장 실습 파일은 개정 강의안 부록 A의 코드를 반영했다.
- Preflight, 환경변수 로딩, 반복 측정 및 외부 호출 차단 기능을 검증했다.
- 기존 Chapter 01 기준선 기록의 미완성 버전 변경을 발견하고 커밋 914337d의 최종 기록으로 복구했다.

## 4. B2 실제 모델 구조화 출력 검증

| 항목 | 실제 결과 |
|---|---|
| Preflight | PASS |
| 모델 호출 시도 | 1회 |
| 자동 재시도 | 0회 |
| 스키마 검증 | PASS |
| 출처 계약 | PASS |
| 답변 의미 일치 | 수동 확인 PASS |
| 문자열 완전 일치 | FAIL |
| 종료 코드 | 1 |
| DB 쓰기 | 0건 |
| 토큰 및 비용 | 미확인 |

기대 문자열은 8개였으나 실제 모델은 같은 수량을 완전한 문장으로 반환했다.

따라서 모델 연결 및 구조화 출력은 성공했지만 기존 자동 평가 계약에는 실패했다.

평가 조건을 임의로 완화하거나 같은 실험을 재시도하지 않았다.

## 5. B3 실행 방식별 성능 실험

측정 조건: 워밍업 2회, 반복 5회.
Invoke, Batch, Async는 질문 3건을 사용하고 Stream은 질문 1건을 사용했다.
Batch의 동시성 상한은 2였다.

### 합성 지연 50ms

| 실행 방식 | 중앙값(ms) | 최소(ms) | 최대(ms) |
|---|---:|---:|---:|
| Invoke x3 | 152.27 | 152.10 | 152.38 |
| Batch c=2 | 104.12 | 103.05 | 105.42 |
| Async x3 | 64.10 | 61.94 | 65.80 |

### 합성 지연 0ms

| 실행 방식 | 중앙값(ms) | 최소(ms) | 최대(ms) |
|---|---:|---:|---:|
| Invoke x3 | 0.65 | 0.61 | 0.85 |
| Batch c=2 | 1.82 | 1.67 | 1.95 |
| Async x3 | 1.93 | 1.85 | 2.02 |

### Stream

| 조건 | 첫 조각 중앙값(ms) | 전체 중앙값(ms) | 조각 수 |
|---|---:|---:|---:|
| 50ms | 51.42 | 64.46 | 2 |
| 0ms | 0.27 | 0.29 | 2 |

모든 실행 방식에서 결과 일치 확인.
외부 모델 API 호출 0회, DB 쓰기 0건.

50ms 조건에서 Invoke 대비 Batch 중앙값은 약 31.6%, Async는 약 57.9% 감소했다.

0ms 조건에서는 동시 실행 준비 비용으로 인해 Invoke가 더 빨랐다.

Async와 Batch의 동시성 조건이 다르므로 실행 인터페이스 자체의 우위를 단정하지 않는다.

합성 실험 결과를 실제 SaaS 모델의 처리량이나 비용 개선율로 해석하지 않는다.

## 6. B5 기존 RAG 통합

### 구현 내용

- 기존 질의응답 LangGraph 실행 제어를 일반 Python 순차 실행으로 변경.
- ChatPromptTemplate과 LCEL 기반 답변 생성.
- 자연어 출력 및 구조화 출력 경로 지원.
- Pydantic RAGAnswer 스키마 도입.
- 원본 AIMessage 및 사용량 메타데이터 보존.
- 검색 후보 sources와 모델 인용 citations 분리.
- 출처 ID의 검색 후보 포함 여부 검증.
- 답변 보류 및 출처 일관성 검증.
- 파싱 실패, 미등록 출처 및 잘린 구조화 응답 차단.
- 기존 인증, 요청 한도, 재시도 제한 유지.
- PostgreSQL 검색, CRUD, Agent 및 MCP 관련 구현 보존.

### 신규 모듈

- api/rag_chain.py
- api/observability.py

## 7. 실제 PostgreSQL RAG 검증

기존 D18.pdf 청크 3개를 사용했다.

### 검색 결과 비교

| 순위 | 문서 | 페이지 | 코사인 유사도 |
|---|---|---:|---:|
| 1 | D18.pdf | 3 | 0.550841 |
| 2 | D18.pdf | 1 | 0.445817 |
| 3 | D18.pdf | 2 | 0.443772 |

Chapter 01 및 Chapter 02 실제 실행에서 동일한 검색 순위와 유사도가 확인됐다.

### 출력 방식별 결과

| 항목 | Chapter 01 | 자연어 LCEL | 구조화 LCEL |
|---|---:|---:|---:|
| 입력 토큰 | 1369 | 1369 | 1567 |
| 출력 토큰 | 418 | 470 | 353 |
| Reasoning 토큰 | 96 | 181 | 120 |
| 전체 토큰 | 1787 | 1839 | 1920 |
| 검색 후보 | 3 | 3 | 3 |
| 임베딩 호출 | 1 | 1 | 1 |
| LLM 호출 | 1 | 1 | 1 |
| 신규 인용 추출 수 | 해당 없음 | 0 | 1 |
| 출처 ID 검증 | 해당 없음 | NOT_RUN | PASS |

각각 개별 실행 결과이며 반복 성능 비교 실험이 아니다.

### 실제 Structured RAG 응답

| 검증 항목 | 결과 |
|---|---|
| HTTP | 200 |
| 전체 요청 시간 | 16.517초 |
| 검색 Backend | postgres |
| 출력 방식 | structured |
| Schema | PASS |
| Citation membership | PASS |
| Abstention contract | PASS |
| Semantic grounding | NOT_RUN |
| 인용 출처 | D18.pdf p.3 |
| 응답 잘림 | false |
| 빈 답변 | false |

## 8. 실패 및 복구 과정

### 인용 추출 실패

초기 자연어 LCEL은 대괄호 기반 출처 형식만 인식했다.

실제 모델은 다른 괄호 형식과 문서명, 페이지, 전체 청크 ID를 함께 반환해 인용 추출에 실패했다.

실제 실패 형식을 재현하는 회귀 테스트를 추가했다.

구조화 출력으로 출처 ID를 별도 필드에 반환하도록 개선한 후 실제 RAG에서 인용 출처 1개를 확인했다.

### 기존 회귀 테스트 실패

LangGraph 제거 이후 기존 graph.invoke 오류 주입 테스트 2개가 실패했다.

오류 주입 대상을 execute_query로 변경했다.

HTTP 503, Trace ID, 민감 질문 및 인증 토큰 노출 방지 검증 조건은 유지했다.

### 프롬프트 충돌

기존 본문 인용 지시와 신규 구조화 출력 지시 사이의 충돌 가능성을 확인했다.

Legacy 및 Hybrid 프롬프트를 구조화 모드에서만 조정하고 회귀 테스트 2개를 추가했다.

## 9. LangSmith 공통 Observability

기존 Chapter 01 APAC Agent 목적지를 유지했다.

별도 Project나 Agent를 생성하지 않았다.

### 실제 관측 결과

| 실행 | 결과 |
|---|---|
| ch02-synthetic-lcel | 합성 LCEL 하위 단계 확인 |
| ch02-observability-check | 공통 모듈의 실제 중첩 Trace 확인 |
| safety-rag-lcel | 실제 Structured RAG 생성 구간 중첩 Trace 확인 |

초기 운영 LCEL의 자동 Trace는 기존 Agent 화면에서 확인되지 않았다.

명시적 agent_address 및 tracing_context 기반 공통 모듈을 구현했다.

합성 실행으로 실제 수신을 확인한 후 운영 API에 연결했다.

실제 Structured RAG 중첩 Trace에서는 다음이 관측됐다.

- LCEL 실행 시간: 3.88초
- ChatOpenAI 실행 시간: 3.85초
- LangSmith 표시 토큰: 1895
- 프롬프트 구성 및 구조화 파싱 하위 단계 확인

위 Trace 수치는 7절의 16.517초 요청과 별도 실행에서 관측한 값이다.

관측 범위는 현재 LCEL 답변 생성 구간이며 전체 검색 파이프라인 추적을 의미하지 않는다.

실제 문서의 추적은 별도 승인 조건에서만 활성화한다.

## 10. Frontend 누적 기능

기존 SAFETY / LAB 디자인을 유지하면서 다음 기능을 추가했다.

- 구조화 출력 모드 표시.
- 스키마 검증 상태 표시.
- 출처 ID 검증 상태 표시.
- 보류 계약 상태 표시.
- 의미적 근거 검증 NOT_RUN 구분.
- 검색 후보와 별도의 인용 출처 카드.
- 문서명, PDF 페이지, 청크 ID 표시.
- 모델 및 임베딩 호출 수 표시.
- 입력, 출력, Reasoning 토큰 표시.

실제 로컬 MOCK 응답 및 브라우저 합성 Structured 응답으로 화면 렌더링을 확인했다.

실제 LIVE 브라우저 E2E와 합성 UI 검증은 구분한다.

## 11. 최종 자동 테스트 및 빌드

| 검증 항목 | 결과 |
|---|---|
| 수정 전 Backend | 363 passed in 16.62s |
| LCEL 최초 통합 | 373 passed, 2 failed |
| 오류 주입 대상 수정 후 | 375 passed in 15.89s |
| 구조화 출력 통합 | 401 passed in 16.31s |
| 구조화 출력 API 회귀 | 413 passed in 17.12s |
| 프롬프트 충돌 검사 추가 | 415 passed in 17.09s |
| Observability 통합 | 424 passed in 17.51s |
| 최종 Backend 회귀 | 431 passed in 18.30s |
| 별도 Chapter 02 실습 | 23 passed in 1.571s |
| pip check | No broken requirements found |
| Vite | 6.4.6 |
| 최종 Frontend Build | 468ms |
| JavaScript | 253.61KB / gzip 79.62KB |
| CSS | 17.98KB / gzip 4.83KB |
| Git diff --check | PASS |

기존 Backend 테스트 363개에 신규 테스트 68개를 추가했다.

## 12. 환경변수 및 보안

| 환경변수 | 공개 배포 기본 정책 |
|---|---|
| LIVE_ENABLED | 0 |
| RAG_OUTPUT_MODE | text |
| RAG_TRACE_APPROVED | 0 |
| LANGSMITH_TRACING | false |
| LANGCHAIN_TRACING_V2 | false |
| RAG_POSTGRES_QUERY_ENABLED | 0 |

실제 비밀키, 토큰, DB 비밀번호, 원문 문서 및 보호된 Trace URL은 기록하지 않는다.

## 13. 한계 및 후속 작업

- B2 자동 정답 검사 FAIL 기록 유지.
- 의미적 근거 자동 검증 NOT_RUN.
- 공식 개발셋 평가 HOLD.
- D04 및 D16 공식 PDF 확보 HOLD.
- 전체 공통 코퍼스 적재 NOT_RUN.
- 실제 모델 간 성능 우위 미검증.
- 실제 서비스 성능 최적화 미적용.
- 신규 Frontend의 실제 LIVE E2E 별도 검증 필요.
- 신규 Vercel 배포 검증 NOT_RUN.
- 이해도 평가 및 선택 심화 실습 별도 진행.

## 14. 최종 배포 증거

신규 배포 및 검증 완료 이후 실제 커밋 SHA, Preview URL, Ready 상태, Health Check 및 MOCK 결과를 추가한다.

## Chapter 02 최종 Production 배포 검증

- 검증 일자: 2026-12-10
- 구현 커밋: 3fb84a29bc5b14372fe6995e34dbd79130a176f2
- 브랜치: main
- 변경 파일: 20개
- 추가: 3516줄
- 삭제: 142줄
- Vercel 배포 환경: Production
- 배포 상태: Ready
- 배포 소요 시간: 24초
- 서비스 URL: https://ai-agent-advanced-beryl.vercel.app/

| 검증 항목 | 결과 |
|---|---|
| GitHub Commit 및 Push | PASS |
| 배포 대상 SHA 일치 | PASS |
| Production Ready | PASS |
| Health Check | PASS |
| MOCK 법령 regulation | PASS |
| MOCK 예방 prevention | PASS |
| 근거 부족 답변 보류 | PASS |
| 검색 후보 빈 목록 | PASS |
| MOCK 모델 호출 0회 | PASS |
| 비인증 LIVE 차단 HTTP 403 | PASS |
| 신규 UI 반영 | PASS |
| Production API 회귀 | PASS |

Chapter 02 구현 및 Production 배포 검증을 완료했다.

공개 배포 검증은 MOCK으로 수행했다.
실제 Vercel-Supabase LIVE 연결은 검증하지 않았다.
비인증 LIVE 차단은 확인했으나 실제 배포 환경변수
전체의 설정값을 검증한 것은 아니다.

강의안의 신규 Preview 및 PR 절차 대신 개인 main
직접 배포 방식을 사용했다. 신규 Preview는 NOT_RUN이다.

B2 자동 정답 검사 FAIL 및 의미적 근거 검증 NOT_RUN
기록은 유지한다.

이해도 평가와 선택 심화 실습은 별도로 진행한다.

## Chapter 02 심화 — Tool Calling 및 모델 독립성

### 기존 시스템 분석

기존 Agent는 개발자가 설계한 LangGraph 실행 구조를 사용한다.
Planner, Retrieval, Evidence, Verification은 규칙 기반으로
동작하며 Answer Agent에서만 LLM을 사용한다.

기존 Tools, ROLE_TOOLS, Pydantic 인자 스키마 및 Harness의
실행 제한 기능을 확인하고 재사용했다.

### 신규 구현

- agentic/tool_adapter.py
- tests/test_tool_adapter.py

서로 다른 모델의 원시 도구 호출 출력을 ToolRequest로 변환한다.

모델이 요청한 도구의 등록 여부, 역할별 실행 권한,
인자 자료형, 호출 한도를 검증한 후 기존 Tools.call을 실행한다.

### 검증 결과

| 항목 | 결과 |
|---|---|
| 모델 출력 계약 변환 | PASS |
| 비정상 JSON 인자 거부 | PASS |
| 중복 호출 ID 거부 | PASS |
| 엄격한 자료형 검사 | PASS |
| 미등록 도구 차단 | PASS |
| 역할별 권한 검사 | PASS |
| Harness 호출 제한 | PASS |
| ChatOpenAI bind_tools SDK 검증 | PASS |
| ToolMessage 호출 ID 연결 | PASS |
| 신규 단위 테스트 | 21/21 PASS |
| 전체 Backend 회귀 | 452 passed in 18.24s |
| 외부 모델 API 호출 | 0 |
| DB 쓰기 | 0 |

실제 SDK 검증에서는 MockTransport를 사용했다.

기존 운영 Agent의 실행 경로는 변경하지 않았다.
실제 LLM의 자율적 도구 선택 및 Tool Calling 반복 루프,
개인 PostgreSQL 기반 MCP LIVE 연결은 후속 검증 대상이다.

기존 Harness 및 Tools를 재사용하는 어댑터를 확보했으며
향후 Agent 통합 실습에서 활용한다.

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
