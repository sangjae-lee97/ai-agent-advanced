# SAFETY / LAB — 산업안전 AI

> 안전의 근거를 찾다.

산업안전 문서를 기반으로 관련 근거를 검색하고 답변을 생성하는 RAG 기반 지식 검색 시스템이다.

교육용 파일럿으로 개발되었으며 실제 현장의 안전 판단을 대체하지 않는다.

## Chapter 01 — Basic RAG Baseline

- 개발자: 이상재
- 개발 기간: 2026.12.08 ~ 2026.12.09
- 개발 상태: Basic RAG 구현, 개인 UI 개발 및 최종 로컬 검증 완료
- 개인 DB 필수 Gate A1~A7: PASS
- 평가 상태: 실제 문서 부분 기준선 확보
- 배포 상태: Vercel Preview 검증 대기

## 1. 프로젝트 목적

- 산업안전 문서의 효율적인 정보 검색
- 검색 근거에 기반한 LLM 답변 생성
- 문서 및 페이지 단위의 검색 후보 확인
- 근거 부족 시 안전한 답변 보류
- 실행 과정, 비용, 응답 시간의 관측 및 평가
- 기존 API 계약을 유지하는 개인화 서비스 구현

## 2. 기술 스택

| 분류 | 기술 |
|---|---|
| Language | Python 3.12.10, JavaScript |
| Backend | FastAPI |
| Frontend | React, Vite, CSS |
| Orchestration | LangGraph |
| Database | Supabase PostgreSQL |
| Vector Search | pgvector |
| Database Adapter | psycopg 3.3.9 |
| LLM | gpt-6-luna |
| Embedding | text-embedding-3-small |
| PDF Parsing | pypdf, pypdfium2 |
| Observability | LangSmith APAC |
| Testing | pytest, unittest |
| Deployment | Vercel Preview (검증 예정) |

## 3. 시스템 아키텍처

### 3.1 문서 적재 파이프라인

```mermaid
flowchart TD
    A[공식 PDF 다운로드] --> B[Manifest 검증]
    B --> C[PDF 파싱 및 품질 검사]
    C --> D[청킹]
    D --> E[OpenAI Embedding]
    E --> F[PostgreSQL 개인 스키마]
    F --> G[pgvector 저장]
```

### 3.2 질의응답 파이프라인

```mermaid
flowchart TD
    A[React UI / Swagger / Terminal] --> B[FastAPI]
    B --> C[입력 검증]
    C --> D{MOCK / LIVE}
    D -->|MOCK| E[질문 분류 및 안전한 보류]
    D -->|LIVE| F[Bearer 인증 및 요청 제한]
    F --> G[LangGraph Route]
    G --> H[DB 사전 검증]
    H --> I[Question Embedding]
    I --> J[PostgreSQL Top-4 Search]
    J --> K{질문 유형}
    K --> L[Regulation]
    K --> M[Prevention]
    L --> N[근거 기반 LLM 응답]
    M --> N
    N --> O[답변 및 검색 후보 반환]
    E --> O
    G -.-> P[LangSmith Tracing]
    J -.-> P
    N -.-> P
```

Regulation과 Prevention은 질문 유형에 따른 실행 분기이며 현재 Basic RAG에서는 공통 생성 함수를 사용한다.

## 4. 주요 구현 내용

### 4.1 개인 PostgreSQL 스키마 기반 RAG

기존 Supabase REST API 중심의 적재 및 검색 구조를 학생별 PostgreSQL 직접 연결 방식으로 확장했다.

- psycopg 기반 DB 연결 모듈 구현
- DB 계정 및 스키마 일치 검증
- 학생별 개인 테이블 접근
- 파라미터 바인딩을 통한 SQL 실행
- 벡터 차원 및 유효성 검사
- UPSERT 기반 중복 적재 방지
- 코사인 유사도 기반 Top-4 검색
- 기존 MOCK 및 REST 경로 호환성 유지
- 유료 임베딩 호출 전 DB 사전 검증
- 개인 스키마 접근 격리 검증

합성 벡터를 활용하여 INSERT, UPSERT, 검색 순위 및 트랜잭션 롤백을 검증했다.

개인 DB 필수 Gate A1~A7은 학생 본인의 강의안 대조 및 확인을 기준으로 완료 처리했다.

### 4.2 PDF 파싱 품질 검증

D18 안전대 교육 자료에서 pypdf의 한글 추출 품질 오류를 확인했다.

파싱 품질 검사에 따라 pypdfium2로 자동 전환하여 정상적인 청크를 확보했다.

| 항목 | 결과 |
|---|---|
| PDF 페이지 | 3 |
| pypdf | FAIL |
| pypdfium2 | PASS |
| Chunk size | 1000 |
| Chunk step | 800 |
| Chunk overlap | 200 |
| 생성 청크 | 3 |
| 임베딩 차원 | 1536 |
| 실제 DB 적재 | 3개 성공 |

공통 PDF 20종 중 18종을 공식 매니페스트로 검증했다. D04와 D16은 공식 사이트 접근 문제로 미확보 상태이며 임의의 유사 문서로 대체하지 않았다.

실제 적재 및 LIVE 실습은 D18 한 문서를 대상으로 수행했다.

### 4.3 Swagger 인증 문제 해결

기존 FastAPI 코드에서는 Authorization을 일반 Header 파라미터로 선언하고 있었다.

Swagger에서 Bearer 토큰을 입력했음에도 실제 요청 헤더에 포함되지 않아 HTTP 403 오류가 발생했다.

HTTPBearer 및 Dependency 기반 인증 선언을 적용하여 Swagger의 정식 인증 기능을 활성화했다.

기존 LIVE 인증 조건과 요청 제한을 유지하면서 실제 LIVE 질의의 HTTP 200 응답을 확인했다.

변경 후 전체 회귀 테스트 363개를 통과했다.

### 4.4 LangSmith Observability

LangSmith APAC 리전에 개인 Agent를 구성하고 Local 실행 환경을 연결했다.

- 미국 리전에서 APAC 리전으로 실습 환경 전환
- 프로젝트와 Agent 목적지 설정 충돌 해결
- 합성 데이터 Trace 연결 검증
- 실제 LangGraph 실행 추적
- Retrieval 및 Generation 시간 분리
- 모델 토큰 사용량 확인
- 요청별 비용 및 실행 오류 관측

실제 LIVE 실행 후 추적을 비활성화하고 MOCK 환경으로 복구했다.

## 5. 성능 분석 및 병목 진단

최초 LIVE 실행에서 16.68초의 응답 시간이 측정되었다.

LangSmith 실행 기록을 분석한 결과, 답변 생성보다 Retrieval 단계에서 더 많은 시간이 소요되고 있음을 확인했다.

### 5.1 실행 시간 측정

| 항목 | 최초 실행 | 반복 실행 평균 |
|---|---:|---:|
| Retrieval | 12.47초 | 5.86초 |
| Generation Node | 4.07초 | 3.88초 |
| 전체 | 16.68초 | 약 9.74초 |

반복 실행의 전체 평균은 일부 노드 시간 합산 추정값을 포함한다.

최초 실행과 반복 실행의 차이가 확인되었으므로 최초 실행 결과만으로 정상 운영 성능을 판단하지 않는다.

### 5.2 병목 원인 분리 실험

LLM 및 임베딩 API와 별도로 DB 연결, 벡터 직렬화, SQL 요청 시간, 서버 내부 연산 시간을 측정했다.

| 측정 항목 | 결과 |
|---|---:|
| 초기 라이브러리 import | 1.875초 |
| 임베딩 객체 초기화 | 0.080초 |
| 임베딩 API | 1.537초 |
| DB 연결 및 검증 | 평균 1.640초 |
| 벡터 문자열 직렬화 | 약 0.7ms |
| PostgreSQL 내부 벡터 연산 | 약 0.1ms |
| DB 내부 벡터 검색 요청 | 평균 0.202초 |

EXPLAIN ANALYZE를 통해 현재 데이터 규모에서는 벡터 연산 자체가 주요 병목이 아니라는 사실을 확인했다.

### 5.3 벡터 전송 방식 비교

동일 연결 및 저장 벡터를 사용하여 각 조건을 3회 비교했다.

| 실험 조건 | 평균 요청 시간 |
|---|---:|
| 기존 벡터 문자열 2회 전송 | 2.974초 |
| 벡터 문자열 1회 전송 | 1.979초 |
| DB 내부 저장 벡터 활용 | 0.202초 |

벡터 단일 전송 실험에서 기존 대비 SQL 요청 시간이 약 33.5% 감소했다.

세 조건에서 동일한 페이지 검색 순위와 후보 수를 확인했다.

다만 제한된 데이터 및 실험 조건에서 측정한 SQL 요청 시간의 개선이며 전체 RAG 응답 시간의 개선을 의미하지 않는다.

실제 서비스 코드에는 개선안을 아직 적용하지 않았다.

### 5.4 데이터 전송량별 통신 지연

벡터 연산 없이 SQL 문자열 파라미터 크기만 변경하여 측정했다.

| 파라미터 크기 | 평균 지연 |
|---:|---:|
| 1 B | 0.2031초 |
| 1,024 B | 0.2031초 |
| 4,096 B | 0.5438초 |
| 6,148 B | 1.2535초 |
| 10,240 B | 1.3320초 |
| 20,792 B | 2.5634초 |
| 41,584 B | 3.0144초 |
| 65,536 B | 2.4208초 |

데이터 크기에 따라 통신 지연이 크게 증가하는 현상을 확인했다.

현재 실험 환경은 AWS 호주 시드니 리전의 Supabase Session Pooler를 사용한다.

네트워크, Pooler 및 프로토콜 처리 과정 중 정확한 근본 원인은 아직 확정하지 못했다.

### 5.5 후속 개선 후보

- 중복 DB 연결 제거
- Connection Pool 및 연결 재사용
- 벡터 단일 파라미터 전송
- Float32 바이너리 벡터 전송
- 초기 라이브러리 로딩 비용 감소

pgvector Python 패키지 0.5.1을 실험 목적으로 설치했으며 의존성 검사를 통과했다.

바이너리 전송 비교 실험은 아직 실행하지 않았다.

기존 검색 결과와 안전성을 유지하는 조건에서 향후 개선 효과를 검증한다.

## 6. SAFETY / LAB UI

기존 실습용 React 화면을 산업안전 지식 검색 워크스페이스로 재설계했다.

### 6.1 디자인 시스템

| 색상 | HEX |
|---|---|
| Forest Green | #203B32 |
| Moss Green | #365E4C |
| Lime | #D9EB9B |
| Ivory | #F5F4ED |

### 6.2 구현 기능

- 반응형 사이드바 및 메뉴 전환
- 화면 크기에 따른 아이콘 중심 레이아웃
- MOCK / LIVE 실행 모드 표시
- 질문 및 답변 영역 분리
- 기본 Markdown 답변 표현
- 검색 후보 문서명, 페이지, 순위, 유사도 표시
- 검색 결과가 없는 경우 안내
- API 응답 JSON 접기 및 펼치기
- 실행 중 로딩 상태 표시
- 브라우저 제목 및 파비콘 개인화
- 기존 Agent, PDF 등록, CRUD 입력 화면 유지

추가 npm 패키지 없이 기존 React와 CSS를 사용했다.

검색 후보는 검증된 인용이나 원본 PDF 링크와 구분하여 표시한다.

### 6.3 실제 LIVE UI 검증

React 화면에서 POC_TOKEN을 입력하고 LIVE 모드로 실제 질문을 실행했다.

HTTP 200 응답과 실제 답변 생성 및 검색 후보 표시를 확인했다.

| 검색 순위 | 문서 | 페이지 | 코사인 유사도 |
|---|---|---:|---:|
| 1 | D18.pdf | 3 | 약 0.5509 |
| 2 | D18.pdf | 1 | 약 0.4459 |
| 3 | D18.pdf | 2 | 약 0.4439 |

문서명, 페이지, 검색 순위, 유사도 및 Markdown 답변 표시를 확인했다.

LIVE UI 검증 후 MOCK 환경으로 복구했다.

## 7. 평가 및 검증 결과

### 7.1 PDF 및 데이터 검증

| 항목 | 결과 |
|---|---|
| 개인 DB 필수 Gate A1~A7 | PASS |
| 공식 PDF 매니페스트 | 18/20 PASS |
| D18 Dry-run | PASS |
| 실제 적재 청크 | 3/3 |
| DB 계정 및 스키마 일치 | PASS |
| 임베딩 차원 | 1536 |

### 7.2 Fixture 평가

| 항목 | 결과 |
|---|---|
| 답변 정확도 | 5/5 |
| 근거 정확도 | 5/5 |
| 보류 판단 정확도 | 5/5 |
| 근거 커버리지 | 적용 대상 3문항 모두 1.0 |
| 단위 테스트 | 7/7 |
| 외부 모델 호출 | 0 |

Fixture는 합성 데이터 기반 평가로 실제 문서 RAG 정확도와 구분한다.

### 7.3 LIVE RAG 검증

| 항목 | 결과 |
|---|---|
| HTTP 상태 | 200 |
| 검색 Backend | PostgreSQL |
| 검색 후보 | 3개 |
| 질문당 임베딩 호출 | 1회 |
| 질문당 LLM 호출 | 1회 |
| LangSmith 자동 추적 | PASS |
| Swagger LIVE 실행 | PASS |
| PowerShell LIVE 실행 | PASS |
| React LIVE 실행 | PASS |
| 공식 개발셋 정확도 | HOLD |

공식 개발 평가셋의 검수된 정답 및 필수 근거가 확보되지 않아 정확도, Hit@4 및 근거 충실도를 확정하지 않았다.

### 7.4 최종 MOCK API 계약 회귀 검증

| ID | 테스트 | 실제 결과 | 판정 |
|---|---|---|---|
| M01 | 법령 질문 | HTTP 200, regulation, 답변 보류 | PASS |
| M02 | 예방 질문 | HTTP 200, prevention, 답변 보류 | PASS |
| M03 | 빈 질문 | HTTP 422 | PASS |
| M04 | 승인 없는 LIVE 요청 | HTTP 403 | PASS |

M01 및 M02에서 검색 후보는 빈 배열이며 임베딩과 LLM 호출은 모두 0회였다.

Health Check 정상 응답을 확인했다.

### 7.5 최종 테스트 및 프론트엔드 빌드

| 항목 | 결과 |
|---|---|
| Backend 회귀 테스트 | 363/363 PASS |
| Fixture 단위 테스트 | 7/7 PASS |
| MOCK API 계약 | 4/4 PASS |
| React Production Build | PASS |
| 최종 Build 소요 시간 | 416ms |
| 변환 모듈 | 24개 |
| JavaScript gzip | 77.65KB |
| CSS gzip | 2.95KB |
| MOCK 예방 및 법령 UI | HTTP 200 |
| LIVE 검색 후보 표시 | PASS |
| Markdown 답변 표시 | PASS |
| 반응형 화면 | PASS |
| Agent·PDF·CRUD 메뉴 전환 | PASS |

Agent, PDF 등록 및 CRUD의 실제 기능 실행은 이번 UI 검증 범위에 포함하지 않았다.

## 8. 직접 수정한 주요 파일

| 파일 | 구현 내용 |
|---|---|
| api/rag_db.py | 개인 PostgreSQL 연결, UPSERT, 벡터 검색 |
| api/index.py | PostgreSQL 검색 경로, Swagger 인증 개선 |
| scripts/ingest.py | PostgreSQL 적재 경로 |
| tests/test_rag_postgres.py | PostgreSQL 관련 단위 테스트 |
| .env.example | 환경변수 설정 안내 |
| src.jsx | React 개인화 및 검색 후보 UI |
| safety.css | 반응형 디자인 시스템 |
| safety-icon.svg | 서비스 파비콘 |
| reports/chapter01/baseline_evaluation.md | 기준선 평가 및 성능 실험 기록 |
| PORTFOLIO.md | 구현 및 검증 성과 기록 |

## 9. 이번 Chapter에서 얻은 교훈

### 관측 가능한 시스템의 중요성

전체 실행 시간만으로 병목을 추측하면 잘못된 최적화 방향을 선택할 수 있다.

LangSmith와 별도의 계측 실험을 통해 실제 지연이 발생하는 구간을 분리했다.

### 모델 성능과 시스템 성능의 구분

RAG의 응답 시간은 LLM 성능에만 의존하지 않는다.

데이터베이스 연결, 네트워크, 파라미터 전송 방식, 실행 구조도 전체 시스템의 성능에 영향을 준다.

### 구현 성공과 평가 성공의 구분

HTTP 200 응답, 검색 성공, 답변 생성 성공이 답변 정확도까지 보장하지는 않는다.

검수된 정답과 근거를 기반으로 검색 품질, 답변 정확도, 근거 충실도를 별도로 평가해야 한다.

### 안전성과 성능의 균형

응답 속도를 높이기 위해 DB 계정 검증, 접근 격리, 인증 및 호출 제한을 제거하지 않는다.

개선안은 기존 안전성과 기능을 유지하는 조건에서 검증한다.

### 재현 가능한 실험의 중요성

최초 실행과 반복 실행을 구분하고, 비교 조건과 측정 범위를 명시한다.

SQL 단위 실험의 개선 수치를 전체 RAG 성능 개선으로 과장하지 않는다.

## 10. 현재 한계 및 후속 과제

- D04, D16 공통 PDF 미확보
- 전체 공통 문서 적재 미완료
- 공식 개발 평가셋 30문항 미확보
- 공식 개발셋 기반 정확도 및 검색 품질 평가 HOLD
- 실제 서비스 코드의 검색 성능 최적화 미실행
- Agent·PDF 등록·CRUD 실제 UI 실행 검증 미실행

## 11. 다음 Chapter 개선 방향

- LangChain 모델 및 메시지 인터페이스 이해
- Prompt Template과 Runnable 구조 이해
- LCEL 기반 실행 구성
- 구조화 출력 및 검증
- 검색 품질과 실행 성능의 독립적 평가
- 근거 추적 및 문서 메타데이터 확장
- 데이터베이스 통신 및 연결 구조 최적화

## 12. 배포 및 재현 정보

| 항목 | 실제 결과 |
|---|---|
| 최종 로컬 검증 | PASS |
| 개인 브랜치 | chapter01/sangjae-safety-rag |
| GitHub Pull Request | 생성 및 Merge 완료 |
| Preview 검증 대상 SHA | 142b9d5 |
| Vercel Preview | Ready |
| Preview 배포 소요 시간 | 17초 |
| Preview Health Check | PASS |
| Preview MOCK 법령·예방 질문 | HTTP 200 |
| Preview 비인증 LIVE 요청 | HTTP 403 |
| Preview 개인화 UI | PASS |
| main 브랜치 병합 | 완료 |
| 로컬 main 동기화 | 완료 |
| Production UI 반영 | PASS |
| Production 환경 안전 설정 | 학생 확인 완료 |
| Production API 검증 | 학생 확인 완료 |

### 배포 주소

- GitHub: https://github.com/sangjae-lee97/ai-agent-advanced
- Preview: https://ai-agent-advanced-gqwciodnw-kant-01.vercel.app/
- Production: https://ai-agent-advanced-beryl.vercel.app/

### 최종 실습 결과

개인 브랜치에서 구현 및 검증을 수행하고 Pull Request를 생성했다. Vercel Preview의 실제 UI, Health Check, MOCK 질의응답 및 비인증 LIVE 차단을 확인한 후 main 브랜치에 병합했다.

Production 배포 이후 개인화 UI 반영 및 로컬 저장소 동기화를 완료했다.

Chapter 01의 구현·회귀 검증·배포 실습을 완료했다.

단, D04·D16 공식 PDF 확보와 강사 검수 개발셋 평가를 별도 후속 과제로 남긴다.

상세 실험 기록: `reports/chapter01/baseline_evaluation.md`

공개 배포 환경에서는 LIVE 및 외부 Trace 전송을 비활성화하고 비밀키, 인증 토큰, DB 비밀번호, 원본 PDF 및 보호된 Trace URL을 공개하지 않는다.

---

# Chapter 02 — LCEL 및 Structured RAG 통합

## 개발 목표

Chapter 01에서 구축한 SAFETY / LAB을 유지하면서 LangChain 기반
실행 구조, 출력 검증 및 공통 관측 기능을 누적한다.

## 주요 구현 성과

- 일반 Python 실행 제어와 LCEL 기반 RAG 통합.
- 서로 다른 모델 원시 출력의 공통 어댑터 구현.
- Pydantic 기반 구조화 출력 및 출처 계약 검증.
- 실제 AIMessage의 토큰 사용량과 종료 정보 보존.
- 검색 후보와 모델 인용 출처를 별도 API 필드로 분리.
- 기존 PostgreSQL 검색 및 인증 정책 유지.
- 공통 Observability 모듈을 통한 LangSmith Agent 연동.
- Frontend 검증 상태, 인용 출처 및 실행 정보 추가.

## 문제 발견 및 개선

초기 자연어 LCEL에서는 실제 모델의 인용 형식이 기존 검사기와
일치하지 않아 인용 추출에 실패했다.

실제 실패 사례를 회귀 테스트로 추가하고 구조화 출력 방식으로 개선했다.

기존 LangGraph 오류 주입 테스트의 실패는 새로운 실행 진입점으로
검증 대상을 이전하여 해결했다.

기존 Agent에서 운영 LCEL Trace가 확인되지 않는 문제는 명시적
Agent 목적지와 공통 Observability 모듈을 통해 해결했다.

## 실제 검증 성과

| 항목 | 결과 |
|---|---|
| 기존 Backend 테스트 | 363개 |
| Chapter 02 신규 Backend 테스트 | 68개 |
| 최종 Backend 회귀 | 431/431 PASS |
| 독립 학습 모듈 테스트 | 23/23 PASS |
| 최종 Frontend Build | 468ms |
| 실제 PostgreSQL 검색 | 기존 순위 및 유사도 유지 |
| 실제 Structured RAG | HTTP 200 |
| Schema 검증 | PASS |
| 출처 ID 검증 | PASS |
| 실제 인용 출처 | D18.pdf p.3 |
| 실제 LangSmith 중첩 Trace | PASS |
| Frontend MOCK 및 합성 렌더링 | PASS |

## 성능 측정

합성 지연 50ms 조건에서 질문 3건 처리 중앙값은 다음과 같다.

- Invoke: 152.27ms
- Batch: 104.12ms
- Async: 64.10ms

합성 지연이 없는 조건에서는 Invoke가 가장 빨랐다.
실제 SaaS 모델의 성능 우위로 일반화하지 않는다.

## 한계

B2의 실제 모델 연결은 성공했으나 문자열 완전 일치 검사는 실패했다.

출처 ID 일치는 의미적 근거 정확성을 보장하지 않는다.

공식 평가셋 평가와 실제 서비스 성능 최적화는 후속 과제로 남긴다.

상세 기록:
`book/lessons/advanced-rag/chapter02/validation_sangjae.md`

신규 Vercel 배포 검증은 별도로 기록한다.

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
