# Day 1 학생용 기준선 평가 기록

- 작성자: 이상재
- 실습 일자: 2026-12-08 ~ 2026-12-09
- 평가 범위: Chapter 01 Basic RAG
- 상태: 개인 DB 필수 Gate 및 최종 로컬 검증 완료
- 공식 개발셋 평가: HOLD
- Vercel Preview: NOT_RUN

MOCK은 API 계약과 안전한 보류를 확인하는 실습이며, Fixture는 합성 데이터 기반 규칙 검색 실습이다. LIVE 실제 문서 평가와 각각 구분하여 기록한다.

## 1. 실험 메타데이터

| 항목 | 실제 기록 |
|---|---|
| 기반 코드 SHA | eb72e8224091324c3d1e93b979ba2675fc384a63 |
| Working Tree | 미커밋 변경 존재 |
| 실행 환경 | Windows, PowerShell, Python 3.12.10, 로컬 FastAPI |
| PostgreSQL Adapter | psycopg 3.3.9 |
| 공통 문서 매니페스트 SHA256 | 25C505A42E9FD1AB4AF0DA2BA943B915A2A62B8289C26D06C3E88D1CBF5AEDCF |
| Fixture 버전 | fixture-v1 |
| Fixture 코드 SHA256 | 28F7C703BDF261694D67441A918B8B737CA4B7D0AC1EBF605A592AEE6B578330 |
| 개발 평가셋 버전 및 해시 | NOT_AVAILABLE |
| LLM | gpt-6-luna |
| Embedding | text-embedding-3-small |
| Embedding 차원 | 1536 |
| Top-K | 4 (LIVE), 3 (Fixture) |
| 검색 Backend | PostgreSQL 직접 연결 |
| 검색 방식 | 코사인 유사도 |
| LIVE 요청 상한 설정 | 프로세스당 30회 |
| 답변 생성 토큰 상한 | 800 |
| 전체 승인 예산 및 누적 비용 | 별도 확인 필요 |

### 실험 시점의 변경 파일

- `.env.example`
- `api/index.py`
- `scripts/ingest.py`
- `api/rag_db.py`
- `tests/test_rag_postgres.py`
- `src.jsx`
- `safety.css`
- `safety-icon.svg`
- `PORTFOLIO.md`
- `reports/chapter01/baseline_evaluation.md`

기반 코드 SHA 이후 미커밋 변경이 존재하므로 해당 SHA만으로 실험 코드 전체를 재현할 수 없다. 최종 커밋 이후 배포 대상 SHA를 추가 기록한다.

## 2. 공통 PDF 확보 및 검증

| 항목 | 결과 |
|---|---|
| 목표 문서 수 | 20 |
| 확보 문서 수 | 18 |
| 공식 매니페스트 PASS | 18/20 |
| 미확보 문서 | D04, D16 |
| 전체 검증 종료 코드 | 1 |
| 실제 적재 문서 | D18.pdf |
| 실제 적재 청크 | 3 |
| 전체 공통 코퍼스 기준선 | HOLD |

D04 및 D16은 공식 다운로드 링크 접근 문제로 미확보 상태다. 유사 문서로 임의 대체하지 않았다.

공식 매니페스트 검증과 실제 DB 적재는 별도의 작업이며, 확보한 18개 문서 전체를 적재하지 않았다.

## 3. 개인 DB 필수 Gate A1~A7

| 검증 항목 | 결과 |
|---|---|
| 개인 DB 필수 Gate A1~A7 | PASS |
| 학생 개인 DB 계정 연결 | PASS |
| 개인 DB 스키마 일치 | PASS |
| extensions 접근 권한 | PASS |
| 개인 poc_chunks 테이블 생성 | PASS |
| 1536차원 벡터 저장 | PASS |
| 다른 학생 계정 접근 격리 | PASS |
| 합성 벡터 INSERT 및 UPSERT | PASS |
| 코사인 유사도 검색 | PASS |
| 검색 순위 검증 | PASS |
| 트랜잭션 롤백 | PASS |
| PostgreSQL 직접 적재 및 검색 | PASS |
| 기존 기능 회귀 검증 | PASS |

A1~A7 필수 Gate는 학생 본인의 강의안 대조 및 완료 확인을 근거로 PASS 처리했다.

## 4. PDF 파싱 및 적재 검증

### D18.pdf

SHA256:

`d0b34baa035331385acc5dd6929ce5e0ec5a227505ade3c69f2a37f84b6bd83b`

| 검증 항목 | 결과 |
|---|---|
| 공식 매니페스트 | PASS |
| PDF 페이지 수 | 3 |
| pypdf | FAIL: 한글 추출 품질 오류 |
| pypdfium2 | PASS |
| 파서 자동 선택 | pypdf FAIL → pypdfium2 PASS |
| 레이아웃 참고 사항 | DROP_CAP_SPLIT 3건 |
| Chunk size / step / overlap | 1000 / 800 / 200 |
| Dry-run 청크 수 | 3 |
| Dry-run 임베딩 호출 / DB 쓰기 | 0 / 0 |
| Dry-run 종료 코드 | 0 |
| 실제 적재 종료 코드 | 0 |
| 실제 저장 청크 수 | 3 |
| 실제 벡터 차원 | 1536 |

### 실제 DB 저장 결과

| 페이지 | Dry-run 문자 수 | DB 저장 문자 수 | 벡터 차원 | 판정 |
|---|---:|---:|---:|---|
| 1 | 371 | 371 | 1536 | PASS |
| 2 | 476 | 476 | 1536 | PASS |
| 3 | 674 | 674 | 1536 | PASS |

개인 PostgreSQL 계정 및 스키마 일치를 확인했다.

Dry-run에서 생성한 청크와 실제 저장된 청크의 문자 수가 일치하며 총 3개 행이 저장되어 있음을 확인했다.

### 로컬 검증 보고서

- corpus-check-20261209-105417.json
- D18-dry-run-20261209-113915.json
- D18-live-ingest-20261209-122007.json

보고서 원본은 `C:\temp\advanced-rag-reports`에 보관한다.

## 5. MOCK 변경 전후 비교

| ID | 입력 | 변경 전 실제 결과 | 변경 후 실제 결과 | 판정 |
|---|---|---|---|---|
| M01 | 법령 | HTTP 200, regulation, 답변 보류, sources=[] | HTTP 200, regulation, 답변 보류, sources=[] | PASS |
| M02 | 예방 | HTTP 200, prevention, 답변 보류, sources=[] | HTTP 200, prevention, 답변 보류, sources=[] | PASS |
| M03 | 빈 질문 | HTTP 422 | HTTP 422 | PASS |
| M04 | 승인 없는 LIVE 요청 | HTTP 403 | HTTP 403 | PASS |

### 최종 MOCK 실행 결과

| 검증 항목 | 결과 |
|---|---|
| Health Check | status=ok, mode=instructor-poc |
| API 계약 | 4/4 PASS |
| M01 임베딩 호출 | 0 |
| M01 LLM 호출 | 0 |
| M02 임베딩 호출 | 0 |
| M02 LLM 호출 | 0 |
| M01 검색 후보 | 0개 |
| M02 검색 후보 | 0개 |
| 근거 부족 답변 보류 | PASS |
| 빈 입력 검증 | PASS |
| 승인 없는 LIVE 차단 | PASS |

MOCK 요청에서는 실제 RAG 검색 및 모델 호출을 실행하지 않는다.

변경 전후 API 응답 계약과 안전한 보류 동작이 유지됨을 확인했다.

## 6. Fixture 평가

| ID | 답변 정확도 | 근거 정확도 | Hit@K | 근거 커버리지 | 보류 적절성 | 판정 |
|---|---|---|---|---|---|---|
| Q01 | True | True | NOT_RUN | 1.0 | True | PASS |
| Q02 | True | True | NOT_RUN | 1.0 | True | PASS |
| Q03 | True | True | NOT_RUN | 1.0 | True | PASS |
| Q04 | True | True | NOT_RUN | N/A | True | PASS |
| Q05 | True | True | NOT_RUN | N/A | True | PASS |

### 실제 실행 결과

- 단일 질문: 실제 수량 8개, FALL-01
- 복합 질문: 실제 수량 8개 및 관리 절차 기록 확인, FALL-01과 MGMT-01
- 무관 질문: 근거 부족으로 보류
- 답변 정확도: 5/5
- 근거 정확도: 5/5
- 근거 커버리지: 적용 대상 3문항 모두 1.0
- 보류 판단 정확도: 5/5
- 단위 테스트: 7/7 PASS
- 모델 API 호출: 0회

Hit@K는 별도 산출하지 않았으므로 NOT_RUN으로 기록한다.

Fixture 결과를 실제 문서 RAG의 정확도로 해석하지 않는다.

## 7. LIVE 실제 문서 기준선

### 7.1 실행 조건

| 항목 | 실제 기록 |
|---|---|
| 모델 | gpt-6-luna |
| 임베딩 | text-embedding-3-small |
| Top-K | 4 |
| 실제 적재 범위 | D18.pdf, 3개 청크 |
| 실행 환경 | 로컬 FastAPI |
| 요청 인터페이스 | Swagger, PowerShell, React |
| LangSmith | APAC / Agent / Local |
| 실제 자동 Trace | 수신 확인 |
| 계획 개발 문항 수 | 30 |
| 검수 완료 개발 평가셋 | 미확보 |
| 실행한 고유 후보 질문 수 | 1 |
| 공식 채점 완료 문항 수 | 0 |
| 공식 기준선 | HOLD |

### 7.2 질문별 기록

| 질문 ID | 기대 근거 | 검색 후보 | Hit@4 | 근거 커버리지 | 답변 정확도 | 근거 충실도 | 보류 적절성 | 판정 |
|---|---|---|---|---|---|---|---|---|
| DEV-001 (미검수 후보) | 강사 검수 대기 | D18 p.3, p.1, p.2 | NOT_VERIFIED | NOT_VERIFIED | NOT_VERIFIED | NOT_VERIFIED | NOT_RUN | 실행 PASS / 채점 HOLD |

질문: 안전대 착용 전 점검사항은 무엇인가요?

### 7.3 검색 결과

| 순위 | 문서 | 페이지 | 코사인 유사도 (PowerShell 실행) |
|---|---|---:|---:|
| 1 | D18.pdf | 3 | 0.550841 |
| 2 | D18.pdf | 1 | 0.445817 |
| 3 | D18.pdf | 2 | 0.443772 |

검색 후보는 3개이며, 해당 답변에서 표시한 인용은 D18.pdf p.3이다.

검색 후보와 실제 인용을 구분한다.

### 7.4 PowerShell LIVE 실행 usage

| 항목 | 측정값 |
|---|---:|
| HTTP 응답 | 200 |
| Route | prevention |
| 검색 Backend | postgres |
| 검색 후보 수 | 3 |
| Embedding 호출 | 1 |
| LLM 호출 | 1 |
| Embedding HTTP 요청 | 1 |
| LLM HTTP 요청 | 1 |
| 입력 토큰 | 1369 |
| 출력 토큰 | 418 |
| 추론 토큰 | 96 |
| 종료 사유 | stop |
| 답변 잘림 | false |
| 빈 답변 | false |
| HTTP 요청 전체 시간 | 14.498초 |

### 7.5 평가 범위 및 한계

실제 RAG 실행, 검색 및 생성은 성공했다.

강사 검수 정답 및 필수 근거가 확보되지 않았으므로 공식 정확도, Hit@4, 근거 커버리지 및 근거 충실도를 산출하지 않는다.

고유 후보 질문 1개의 반복 실행 결과를 개발셋 전체 30문항 평가 결과로 보고하지 않는다.

최종 평가용 20문항은 열람하거나 튜닝에 사용하지 않았다.

## 8. LangSmith 및 성능 측정

### 8.1 LangSmith 연결 검증

| 검증 항목 | 결과 |
|---|---|
| APAC Endpoint 연결 | PASS |
| API Key 인증 | PASS |
| Agent 목적지 설정 | PASS |
| Local 실행 환경 | PASS |
| 합성 데이터 Trace | PASS |
| 실제 RAG 자동 Trace | PASS |
| LangGraph 노드별 관측 | PASS |
| 토큰 사용량 관측 | PASS |

기존 프로젝트와 Agent 목적지 충돌 문제를 해결했다.

실제 LIVE 검증 종료 후 LangSmith Tracing을 비활성화했다.

보호된 Trace URL 및 API Key는 공개 기록에 포함하지 않는다.

### 8.2 실제 실행 시간

| 실행 | Retrieval | 생성 노드 | 전체 |
|---|---:|---:|---:|
| 최초 | 12.47s | 4.07s | 16.68s |
| 반복 1 | 6.70s | 4.33s | 11.04s |
| 반복 2 | 5.28s | 3.41s | 약 8.69s |
| 반복 3 | 5.60s | 3.90s | 9.50s |

반복 2의 전체 시간은 노드별 소요 시간 합산 추정값이다.

- 반복 실행 평균 Retrieval: 5.86초
- 반복 실행 평균 생성 노드: 3.88초
- 반복 실행 평균 전체 시간: 약 9.74초
- 최초 ChatOpenAI 실행: 3.93초
- 최초 Trace 토큰: 약 1,767
- 최초 Trace 표시 비용: $0.0003701

LangSmith 표시 비용은 전체 임베딩 비용 및 실습 누적 비용과 구분한다.

## 9. 추가 실험: PostgreSQL 검색 지연 분석

강의안 필수 평가와 별도의 성능 진단 실험이다.

### 9.1 DB 연결 및 검색 단계 측정

| 측정 항목 | 시간 |
|---|---:|
| 라이브러리 초기 import | 1.875s |
| 임베딩 객체 초기화 | 0.080s |
| 임베딩 API | 1.537s |
| PostgreSQL search_chunks 별도 측정 | 6.513s |
| DB 사전 검증 전체 평균 | 2.048s |
| DB 연결 및 검증 평균 | 1.640s |

### 9.2 검색 함수 내부 정밀 측정

| 측정 항목 | Trial 1 | Trial 2 | Trial 3 | 평균 |
|---|---:|---:|---:|---:|
| 직렬화 | 0.0006 | 0.0008 | 0.0006 | 0.0007 |
| 연결 및 검증 | 1.6245 | 1.6159 | 1.6345 | 1.6250 |
| SQL 실행 및 통신 | 2.3982 | 4.0127 | 2.8308 | 3.0806 |
| Fetch | 0.0001 | 0.0000 | 0.0000 | 0.00003 |
| 연결 종료 | 0.2034 | 0.2016 | 0.2036 | 0.2029 |
| 전체 | 4.2267 | 5.8310 | 4.6696 | 4.9091 |

단위는 초(s)다.

일반 psycopg 커서의 execute 시간에는 서버 처리뿐 아니라 요청 전송 및 결과 수신 시간도 포함될 수 있다.

### 9.3 벡터 전송 방식 비교

동일 연결에서 저장된 벡터를 사용하여 조건별 3회 측정했다.

| 조건 | Trial 1 | Trial 2 | Trial 3 | 평균 요청 시간 |
|---|---:|---:|---:|---:|
| A: 문자열 벡터 2회 전송 | 4.1983 | 2.0620 | 2.6620 | 2.9741 |
| B: 문자열 벡터 1회 전송 | 2.1021 | 2.6033 | 1.2300 | 1.9785 |
| C: DB 내부 저장 벡터 사용 | 0.2023 | 0.2019 | 0.2020 | 0.2021 |

단위는 초(s)다.

| 조건 | 벡터 파라미터 크기 | 평균 서버 실행 시간 |
|---|---:|---:|
| A | 41,584B | 약 0.099ms |
| B | 20,792B | 약 0.066ms |
| C | 0B | 약 0.098ms |

- 모든 조건에서 3개 청크 반환 및 동일 페이지 순위 확인.
- B 조건은 A 대비 평균 SQL 요청 시간이 약 33.5% 감소했다.
- C는 외부 벡터 전송의 영향을 분리하기 위한 실험 대조군이며 실제 검색 대체 방법이 아니다.
- 측정된 SQL 서버 내부 실행 시간은 약 0.1ms로 현재 데이터 규모에서 벡터 연산은 주요 병목으로 관측되지 않았다.
- EXPLAIN ANALYZE의 실행 시간은 서버 내부 모든 요청 처리 비용을 포함하지 않는다.

### 9.4 파라미터 크기별 통신 측정

벡터 연산 없이 문자열의 octet_length를 계산하는 SQL을 크기별 3회 실행했다.

| 파라미터 크기 | 평균 지연 | 중앙값 |
|---:|---:|---:|
| 1 B | 0.2031s | 0.2031s |
| 1,024 B | 0.2031s | 0.2031s |
| 4,096 B | 0.5438s | 0.7115s |
| 6,148 B | 1.2535s | 1.4322s |
| 10,240 B | 1.3320s | 1.5579s |
| 20,792 B | 2.5634s | 2.6309s |
| 41,584 B | 3.0144s | 3.4439s |
| 65,536 B | 2.4208s | 2.4285s |

### 9.5 실험 환경

- Supabase 리전: AWS ap-southeast-2
- 연결 방식: Shared Session Pooler
- 연결 포트: 5432
- SSL: require
- 실제 저장 벡터: 3개
- 벡터 차원: 1536
- psycopg: 3.3.9

### 9.6 결론 및 한계

- 현재 DB 연결 및 파라미터 전송 과정에서 상당한 지연이 발생함을 확인했다.
- 데이터 전송량과 지연의 관계는 단순 선형이 아니다.
- 최초 실행과 반복 실행을 구분해야 한다.
- 네트워크와 Pooler 내부 동작 중 정확한 근본 원인은 미확정이다.
- 벡터 단일 전송, 바이너리 전송, 연결 재사용은 후속 개선 후보다.
- pgvector Python 0.5.1을 실험 목적으로 설치했으며 pip check를 통과했다.
- 바이너리 전송 성능 실험은 NOT_RUN이다.
- 성능 개선안을 실제 서비스 코드에 적용하지 않았다.
- SQL 단위 요청 시간 개선율을 전체 RAG 응답 시간 개선율로 해석하지 않는다.

## 10. React 개인화 및 UI 검증

서비스 이름: SAFETY / LAB

### 10.1 구현 내용

- 반응형 사이드바
- 메뉴별 화면 전환
- MOCK 및 LIVE 실행 모드 표시
- Markdown 답변 렌더링
- 검색 후보 문서명, 페이지, 순위, 유사도 표시
- 검색 후보가 없는 경우 안내
- API 응답 JSON 접기 및 펼치기
- 실행 중 로딩 상태 표시
- 브라우저 제목 및 파비콘 개인화
- 기존 Agent, PDF 등록, CRUD 화면 유지

### 10.2 UI 실제 검증 결과

| 검증 항목 | 실제 결과 | 판정 |
|---|---|---|
| 전체 화면 레이아웃 | 정상 표시 | PASS |
| 축소 화면 레이아웃 | 사이드바 자동 축소 | PASS |
| 질의응답 메뉴 | 정상 표시 | PASS |
| Agent 워크플로 메뉴 | 정상 표시 | PASS |
| PDF 등록 메뉴 | 정상 표시 | PASS |
| 데이터 관리 메뉴 | 정상 표시 | PASS |
| MOCK 예방 질문 | HTTP 200 | PASS |
| MOCK 법령 질문 | HTTP 200 | PASS |
| MOCK 답변 보류 | 정상 표시 | PASS |
| 검색 후보 빈 목록 | 정상 표시 | PASS |
| LIVE 질의응답 | HTTP 200 | PASS |
| LIVE 토큰 마스킹 | 정상 표시 | PASS |
| 실제 검색 후보 UI | 3개 후보 표시 | PASS |
| Markdown 답변 | 굵은 글씨 및 목록 표시 | PASS |
| 기존 JSON 출력 | 유지 | PASS |

### 10.3 LIVE 검색 후보 UI 검증

| 검색 순위 | 문서 | 페이지 | 코사인 유사도 |
|---|---|---:|---:|
| 1 | D18.pdf | 3 | 약 0.5509 |
| 2 | D18.pdf | 1 | 약 0.4459 |
| 3 | D18.pdf | 2 | 약 0.4439 |

실제 검색 결과가 프론트엔드에 전달되어 문서명, 페이지, 검색 순위 및 유사도가 표시되었다.

검색 후보는 검증된 인용이나 원본 PDF 링크가 아니라는 안내를 유지했다.

Agent, PDF 등록 및 CRUD 메뉴의 실제 기능 실행은 별도로 검증하지 않았으므로 NOT_RUN으로 기록한다.

## 11. 최종 자동 테스트 및 빌드

### 11.1 Backend 회귀 테스트

| 항목 | 결과 |
|---|---|
| HTTPBearer 변경 이후 회귀 테스트 | 363 passed in 16.89s |
| 최종 변경 이후 전체 회귀 테스트 | 전체 통과, 학생 확인 |
| 최종 테스트 수 | 363개 기준 |
| MOCK API 계약 | 4/4 PASS |
| Fixture 단위 테스트 | 7/7 PASS |

최종 pytest 실행 시간은 별도로 기록하지 않았다.

### 11.2 Frontend Production Build

| 항목 | 결과 |
|---|---|
| Vite 버전 | 6.4.6 |
| 변환 모듈 | 24 |
| v2 최초 빌드 | 443ms |
| 최종 빌드 | 416ms |
| HTML | 0.33KB |
| HTML gzip | 0.25KB |
| CSS | 10.20KB |
| CSS gzip | 2.95KB |
| JavaScript | 246.87KB |
| JavaScript gzip | 77.65KB |
| 빌드 결과 | PASS |

추가 npm 패키지 없이 React 및 CSS를 사용하여 개인화 UI를 구현했다.

### 11.3 최종 실행 환경

| 항목 | 상태 |
|---|---|
| LIVE_ENABLED | 0 |
| RAG_POSTGRES_QUERY_ENABLED | 0 |
| LANGSMITH_TRACING | false |
| MOCK 서버 복구 | PASS |
| Health Check | PASS |
| MOCK 외부 API 호출 | 0회 |

## 12. 학생 개발 및 배포 증거

| 항목 | 증거 | 상태 |
|---|---|---|
| 개인 DB 필수 Gate A1~A7 | 학생 본인 확인 | PASS |
| 개인 PostgreSQL 적재 및 검색 구현 | 실제 D18 적재 및 LIVE 응답 | PASS |
| Swagger 인증 개선 | HTTPBearer 적용, HTTP 200 | PASS |
| LangSmith 합성 Trace | 실제 수신 확인 | PASS |
| LangSmith LIVE 자동 Trace | 실제 LangGraph 실행 확인 | PASS |
| 검색 후보 UI 직접 구현 | MOCK 및 LIVE 브라우저 검증 | PASS |
| 기존 API 계약 보존 | M01~M04 회귀 검증 | PASS |
| 반응형 UI | 전체 및 축소 화면 검증 | PASS |
| PORTFOLIO.md | 작성 완료 | PASS |
| 기준선 평가 기록 | 부분 기준선 작성 완료 | PASS |
| 최종 pytest | 전체 통과 | PASS |
| 최종 npm build | 416ms | PASS |
| LIVE UI | 실제 답변 및 검색 후보 표시 | PASS |
| .env Git 제외 확인 | git check-ignore 및 git ls-files 확인 | PASS |
| 커밋 전 전체 비밀값 검사 | 수행 예정 | NOT_RUN |
| 개인 브랜치 | 생성 예정 | NOT_RUN |
| 최종 Commit SHA | 미확정 | NOT_RUN |
| 개인 PR | 생성 예정 | NOT_RUN |
| Vercel Preview Ready | 배포 예정 | NOT_RUN |
| Preview health | 배포 후 검증 예정 | NOT_RUN |
| Preview MOCK | 배포 후 검증 예정 | NOT_RUN |
| Preview UI | 배포 후 검증 예정 | NOT_RUN |

## 13. 미완료 사항 및 후속 작업

| 항목 | 상태 |
|---|---|
| D04, D16 공식 PDF 확보 및 검증 | HOLD |
| 전체 공통 문서 적재 | NOT_RUN |
| 강사 검수 개발 평가셋 확보 | HOLD |
| 공식 개발셋 30문항 평가 | HOLD |
| 전체 검색 품질 및 답변 정확도 산출 | HOLD |
| 바이너리 벡터 전송 비교 실험 | NOT_RUN |
| 실제 서비스 검색 성능 최적화 | NOT_RUN |
| Agent·PDF 등록·CRUD 실제 UI 실행 | NOT_RUN |
| 개인 브랜치 Commit 및 Push | NOT_RUN |
| 개인 PR | NOT_RUN |
| Vercel Preview 검증 | NOT_RUN |

## 14. 보안 및 공개 배포 원칙

- 실제 API Key 및 인증 토큰을 커밋하지 않는다.
- 개인 DB 비밀번호를 커밋하지 않는다.
- 원본 PDF는 Git 외부에 보관한다.
- 보호된 Trace URL을 공개하지 않는다.
- 실제 민감 문서 본문 및 질문을 공개하지 않는다.
- 공개 Preview에서는 LIVE 및 외부 Trace 전송을 비활성화한다.
- 공식 개발셋 평가와 합성 Fixture 평가를 합산하지 않는다.
- 실제로 검증하지 않은 결과를 PASS로 기록하지 않는다.

최종 로컬 검증은 완료했으며 공식 개발셋 평가 및 일부 공통 문서 확보는 보류 상태다. 배포 결과는 실제 Vercel Preview 검증 이후 추가 기록한다.

## 15. 최종 GitHub 및 Vercel 배포 검증

- 검증 일자: 2026-12-09
- 개인 브랜치: chapter01/sangjae-safety-rag
- Preview 검증 대상 Commit SHA: 142b9d5
- 변경 파일: 10개
- 변경 규모: 1,423줄 추가 / 25줄 삭제

| 검증 항목 | 실제 결과 | 판정 |
|---|---|---|
| .env Git 제외 | 확인 | PASS |
| Git diff 공백 오류 검사 | 오류 없음 | PASS |
| 주요 비밀값 패턴 검사 | 발견 없음 | PASS |
| 개인 브랜치 생성 | 완료 | PASS |
| Git Commit 및 Push | 완료 | PASS |
| Pull Request 생성 | 완료 | PASS |
| Vercel Preview 배포 | Ready | PASS |
| Preview 배포 SHA | 142b9d5 일치 | PASS |
| Preview 배포 시간 | 17초 | PASS |
| Preview Health Check | status=ok | PASS |
| Preview 법령 MOCK | HTTP 200, 답변 보류 | PASS |
| Preview 예방 MOCK | HTTP 200, 답변 보류 | PASS |
| Preview 검색 후보 빈 목록 | 정상 표시 | PASS |
| Preview 비인증 LIVE 요청 | HTTP 403 | PASS |
| Preview SAFETY / LAB UI | 정상 표시 | PASS |
| PR Merge | 완료 | PASS |
| 로컬 main 동기화 | 완료 | PASS |
| Production UI 반영 | 정상 표시 | PASS |
| Production 환경 안전 설정 | 학생 확인 완료 | PASS |
| Production API 검증 | 학생 확인 완료 | PASS |

### 배포 주소

- Preview: https://ai-agent-advanced-gqwciodnw-kant-01.vercel.app/
- Production: https://ai-agent-advanced-beryl.vercel.app/

### 최종 판정

본 절의 최종 배포 검증 결과는 이전 절의 배포 관련 NOT_RUN 상태를 갱신한다.

Chapter 01 로컬 구현, 개인 DB 필수 Gate A1~A7, 실제 RAG 실행, LangSmith 추적, 개인화 UI, 회귀 테스트 및 배포 실습을 완료했다.

공식 개발셋 평가는 검수 완료된 평가셋 확보 이후 진행한다.

### 별도 보류 및 후속 과제

- D04, D16 공식 PDF 확보: HOLD
- 전체 공통 코퍼스 적재: NOT_RUN
- 공식 개발셋 30문항 평가: HOLD
- 바이너리 벡터 전송 성능 실험: NOT_RUN
- 실제 서비스 성능 최적화: NOT_RUN

실행 성공, 검색 품질, 답변 정확도 및 성능 개선은 서로 다른 검증 항목으로 관리한다.