import CrudPanel from './CrudPanel.jsx';
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';

// Turns a fetch outcome into one of: network failure, HTTP response with JSON body, HTTP response without JSON body.
async function callQuery(question, live, token) {
  let response;
  try {
    response = await fetch('/api/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(live ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify({ question, live }),
    });
  } catch {
    return { kind: 'network', status: null, body: null };
  }
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return {
    kind: body !== null && typeof body === 'object' ? 'json' : 'non-json',
    status: response.status,
    ok: response.ok,
    traceId: response.headers.get('X-Trace-Id'),
    body,
  };
}

function statusLine(result) {
  if (result.kind === 'network') return '네트워크 오류 — 서버에 연결하지 못했습니다 (HTTP 응답 없음)';
  const label = result.ok ? '성공' : '오류';
  const suffix = result.kind === 'non-json' ? ' · JSON이 아닌 응답 (프록시/플랫폼 오류 가능)' : '';
  return `HTTP ${result.status} · ${label}${suffix}`;
}

async function asJson(response) {
  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { kind: body !== null ? 'json' : 'non-json', status: response.status, ok: response.ok, body };
}

// Gate C: one PDF per request. Mock mode sends the PDF in the request body; supabase mode (C-3) asks the API for a
// one-time upload ticket, uploads the PDF straight to the private Storage bucket through the signed URL (the PDF never
// passes through the API function), then asks the API to verify and process it. The ticket secret and signed URL stay
// in this function's memory only and are never displayed.
async function registerPdf(file, token) {
  const auth = { Authorization: 'Bearer ' + token };
  try {
    const policy = await asJson(await fetch('/api/documents/policy'));
    if (policy.body?.upload !== 'signed-url') {
      return await asJson(await fetch('/api/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/pdf', 'X-Filename': encodeURIComponent(file.name), ...auth },
        body: file,
      }));
    }
    const ticket = await asJson(await fetch('/api/documents/uploads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth },
      body: JSON.stringify({ filename: file.name, size: file.size }),
    }));
    if (ticket.status !== 201) return ticket;
    const put = await fetch(ticket.body.upload_url, { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: file });
    if (!put.ok) return { kind: 'storage', status: put.status, ok: false, body: { status: 'UPLOAD_FAILED', reason: 'STORAGE_HTTP_' + put.status } };
    return await asJson(await fetch(`/api/documents/uploads/${encodeURIComponent(ticket.body.upload_id)}/complete`, {
      method: 'POST',
      headers: { 'X-Upload-Secret': ticket.body.upload_secret, ...auth },
    }));
  } catch {
    return { kind: 'network', status: null, body: null };
  }
}

function DocumentRegistration() {
  const [file, setFile] = useState(null);
  const [token, setToken] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    try {
      setResult(await registerPdf(file, token));
    } finally {
      setBusy(false);
    }
  }

  const docStatus = result?.body?.status;
  return (
    <div className="tool-layout">
      <section className="tool-card">
        <h2>PDF 등록</h2>
        <form className="stack-form" onSubmit={submit}>
          <label className="file-picker">
            <input type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <span className="file-symbol"><NavIcon id="documents" /></span>
            <strong>{file ? file.name : '등록할 PDF를 선택하세요'}</strong>
            <span>{file ? `${(file.size / 1024).toLocaleString('ko-KR', { maximumFractionDigits: 1 })} KB · 클릭하여 파일 변경` : '내 기기에서 파일 찾기'}</span>
          </label>
          <label className="stack-field">PoC 토큰<input type="password" placeholder="인증 토큰 입력" value={token} onChange={(e) => setToken(e.target.value)} /></label>
          <div className="tool-actions"><button disabled={busy || !file}>{busy ? '처리 중' : '문서 등록'}</button></div>
        </form>
      {result && (
        <div>
          <p id="doc-status" role="status" data-doc-status={docStatus ?? ''} data-http-status={result.status ?? ''}
             style={{ fontWeight: 600, color: result.ok && docStatus === 'DONE' ? '#14532d' : '#991b1b' }}>
            {result.kind === 'network' ? '네트워크 오류' : `HTTP ${result.status} · ${docStatus ?? '오류'}`}
            {result.body?.reason ? ` · ${result.body.reason}` : ''}
          </p>
          {result.body !== null && <pre id="doc-body" style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(result.body, null, 2)}</pre>}
        </div>
      )}
      </section>
      <aside className="tool-card guide-card">
        <h2>등록 기준</h2>
        <dl className="policy-list">
          <div><dt>허용 형식</dt><dd>PDF 문서</dd></div>
          <div><dt>요청당 파일</dt><dd>1개</dd></div>
        </dl>
        <div className="guide-note"><strong>로컬 처리가 필요한 문서</strong><p>크기·쪽수 한도를 넘거나 문자 인식(OCR)이 필요하면 등록 결과에 <code>LOCAL_REQUIRED</code>가 표시됩니다.</p></div>
      </aside>
    </div>
  );
}

// ---- Gate D: integrated agent (separate endpoints /api/agent/*; /api/query above is unchanged) ----
async function agentHeaders(live, token, user) {
  if (!live) return { 'X-Agent-User': user || 'instructor' };
  const s = await asJson(await fetch('/api/agent/session', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ user: user || 'instructor' }),
  }));
  if (!s.ok) throw new Error(`session HTTP ${s.status}`);
  return { 'X-Agent-Session': s.body.session, Authorization: `Bearer ${token}` };
}

async function streamAgent(question, live, headers, onEvent) {
  const r = await fetch('/api/agent/runs/stream', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ question, live }),
  });
  if (!r.ok || !r.body) return { status: r.status, body: await r.text() };
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const kind = /^event: (.*)$/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (kind && data) onEvent(kind, JSON.parse(data));
    }
  }
  return { status: r.status };
}

function LiveSwitch({ live, onChange }) {
  return (
    <label className="live-switch">
      <input type="checkbox" role="switch" checked={live} onChange={e => onChange(e.target.checked)} />
      LIVE (승인된 환경만)
    </label>
  );
}

function AgentPanel() {
  const [question, setQuestion] = useState('');
  const [live, setLive] = useState(false);
  const [token, setToken] = useState('');
  const [user, setUser] = useState('instructor');
  const [nodes, setNodes] = useState([]);
  const [threadId, setThreadId] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [hdrs, setHdrs] = useState(null);

  async function run(e) {
    e.preventDefault();
    setBusy(true); setNodes([]); setResult(null); setError(''); setThreadId('');
    try {
      const h = await agentHeaders(live, token, user);
      setHdrs(h);
      const r = await streamAgent(question, live, h, (kind, data) => {
        if (kind === 'start') setThreadId(data.thread_id);
        else if (kind === 'node') setNodes((n) => [...n, data]);
        else if (kind === 'result') setResult(data);
        else setError(`${kind}: ${JSON.stringify(data)}`);
      });
      if (r.status !== 200) setError(`HTTP ${r.status}`);
    } catch (err) {
      setError(String(err.message || err));
    } finally {
      setBusy(false);
    }
  }

  async function action(kind) {
    if (!threadId || !hdrs) return;
    const q = live ? '?live=true' : '';
    const r = await asJson(await fetch(`/api/agent/runs/${encodeURIComponent(threadId)}${kind === 'status' ? '' : `/${kind}`}${q}`,
      { method: kind === 'status' ? 'GET' : 'POST', headers: hdrs }));
    if (kind === 'status' || !r.ok) setError(`${kind}: HTTP ${r.status} ${JSON.stringify(r.body)}`);
    else setResult(r.body);
  }

  const synthetic = (result?.materials ?? []).some((m) => m.material === 'synthetic');
  const unclassified = (result?.materials ?? []).some((m) => m.material === 'unclassified');
  return (
    <div className="tool-layout">
      <section className="tool-card">
        <div className="panel-heading"><h2>질문 실행</h2><span className="mode-label" data-live={live}>{live ? 'LIVE' : 'MOCK'}</span></div>
        <form onSubmit={run} className="stack-form">
          <label className="stack-field" htmlFor="agent-question">Agent에게 보낼 질문
            <textarea id="agent-question" placeholder="예: 보호구 착용 기준과 점검 절차를 함께 찾아줘." required maxLength={1000} value={question} onChange={(e) => setQuestion(e.target.value)} />
          </label>
          <div className="agent-settings">
            <label className="stack-field">사용자<input placeholder="사용자" value={user} onChange={(e) => setUser(e.target.value)} /></label>
            <LiveSwitch live={live} onChange={setLive} />
          </div>
          {live && <label className="stack-field">PoC 토큰<input type="password" placeholder="PoC token" value={token} onChange={(e) => setToken(e.target.value)} /></label>}
          <div className="tool-actions"><button id="agent-run" disabled={busy}>{busy ? '실행 중' : 'Agent 실행'}</button></div>
        </form>
      </section>
      <aside className="tool-card guide-card">
        <h2>실행 기록</h2>
        {threadId && <p className="thread-ref">thread_id={threadId}</p>}
        {nodes.length > 0 ? (
          <ol id="agent-nodes" className="node-log">{nodes.map((n, i) => <li key={i}><strong>{n.node}</strong>{n.status && <small>{n.status}</small>}</li>)}</ol>
        ) : <div className="empty-state"><NavIcon id="agent" /><strong>{busy ? '첫 실행 기록을 기다리고 있습니다' : '질문 실행 대기 중'}</strong><span>질문을 실행하면 처리 단계가 순서대로 표시됩니다.</span></div>}
        <div className="record-actions">
          <button type="button" disabled={!threadId} onClick={() => action('status')}>상태</button>
          <button type="button" disabled={!threadId || !busy} onClick={() => action('cancel')}>취소</button>
          <button type="button" disabled={!threadId || busy} onClick={() => action('resume')}>재개</button>
        </div>
      </aside>
      {(result || error) && <section className="tool-card agent-result"><h2>실행 결과</h2>
      {error && <p role="alert" style={{ color: '#991b1b' }}>{error}</p>}
      {result && (
        <div>
          <p id="agent-status" role="status" data-status={result.status} data-decision={result.decision ?? ''}
             style={{ fontWeight: 600, color: result.status === 'DONE' ? '#14532d' : '#991b1b' }}>
            {result.status} · {result.decision ?? '-'}{result.reason ? ` · ${result.reason}` : ''}
            {result.qtype ? ` · ${result.qtype} (서브에이전트 ${result.subagents?.length ?? 0})` : ''}
          </p>
          {synthetic && (
            <p id="agent-material-notice" role="note" style={{ background: '#fef3c7', padding: '0.5rem', fontWeight: 600 }}>
              합성 교육 자료를 근거로 한 답변입니다. 실제 법령이나 산업안전 기준이 아닙니다.
            </p>
          )}
          {unclassified && (
            <p role="note" style={{ background: '#e0e7ff', padding: '0.5rem' }}>분류되지 않은 자료가 포함되어 있습니다. 실제 기준으로 간주하지 마십시오.</p>
          )}
          {result.answer && <p id="agent-answer" style={{ whiteSpace: 'pre-wrap' }}>{result.answer}</p>}
          {(result.unanswered ?? []).length > 0 && <p>근거가 없어 답하지 못한 부분: {result.unanswered.join(', ')}</p>}
          <details><summary>근거·검증·사용량</summary>
            <pre id="agent-body" style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>
              {JSON.stringify({ sources: result.sources, verification: result.verification, usage: result.usage,
                                subagents: result.subagents, context: result.context }, null, 2)}
            </pre>
          </details>
        </div>
      )}
      </section>}
    </div>
  );
}

import './safety.css';

const navigation = [
  ['query', '질의응답', '01', 'Knowledge search'],
  ['agent', 'Agent 워크플로', '02', 'Agent workflow'],
  ['documents', '문서 등록', '03', 'Document intake'],
  ['data', '데이터 관리', '04', 'Database tools'],
];

const pageIntro = {
  query: ['안전의 근거를 찾다', '산업안전 문서를 기반으로 검색하고, 답변의 근거를 확인하세요.'],
  documents: ['안전 문서 등록', '검색에 사용할 PDF를 등록하고 처리 결과를 확인하세요.'],
  agent: ['Agent 워크플로', '복합 질문에 대해 Agent가 근거를 찾고 검증하는 과정을 따라가세요.'],
  data: ['데이터 관리', '개인 스키마의 레코드를 조회하고 내용을 편집하세요.'],
};

// Render a deliberately small Markdown subset as React text, never raw HTML.
function inlineMarkdown(text) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> :
    part.startsWith('`') && part.endsWith('`') ? <code key={i}>{part.slice(1, -1)}</code> : part);
}
function MarkdownAnswer({ text }) {
  const blocks = [];
  let list = null;
  function flush() { if (list) { blocks.push(list); list = null; } }
  for (const line of text.split(/\r?\n/)) {
    const bullet = /^\s*[-*+]\s+(.+)$/.exec(line);
    const numbered = /^\s*(\d+)[.)]\s+(.+)$/.exec(line);
    if (bullet || numbered) {
      const type = bullet ? 'ul' : 'ol';
      if (!list || list.type !== type) { flush(); list = { type, items: [], start: numbered ? Number(numbered[1]) : undefined }; }
      list.items.push(bullet ? bullet[1] : numbered[2]);
    } else {
      flush();
      const heading = /^#{1,6}\s+(.+)$/.exec(line);
      if (line.trim()) blocks.push({type: heading ? 'heading' : 'p', text: heading ? heading[1] : line});
    }
  }
  flush();
  return <div className="answer-text">{blocks.map((block, i) => {
    if (block.type === 'ul' || block.type === 'ol') {
      const Tag = block.type;
      return <Tag key={i} start={block.start}>{block.items.map((item,j) => <li key={j}>{inlineMarkdown(item)}</li>)}</Tag>;
    }
    return block.type === 'heading' ? <h4 key={i}>{inlineMarkdown(block.text)}</h4> : <p key={i}>{inlineMarkdown(block.text)}</p>;
  })}</div>;
}
function NavIcon({ id }) {
  const paths = {
    query: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,
    agent: <><rect x="9" y="2" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="16" y="16" width="6" height="6" rx="1"/><path d="M12 8v4M5 16v-4h14v4"/></>,
    documents: <><path d="M14 2H5v20h14V7zM14 2v5h5M8 12h8M8 16h8"/></>,
    data: <><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/></>,
  };
  return <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[id]}</svg>;
}

// Search candidates are retrieved evidence, not verified citations.
function SearchCandidates({ sources }) {
  const candidates = Array.isArray(sources) ? sources : [];
  return (
    <div aria-label="검색 후보 문서">
      <h3>검색 후보 문서 ({candidates.length}개)</h3>
      <p className="muted">검색된 후보이며 답변의 검증된 인용이나 원본 PDF 링크가 아닙니다.</p>
      {candidates.length === 0 ? (
        <p id="source-empty" className="muted">검색 후보가 없습니다.</p>
      ) : (
        <ol id="source-list" className="candidate-list">
          {candidates.map((source, i) => (
            <li key={`${source.id ?? 'candidate'}-${i}`}>
              <strong>{i + 1}. {source.source ?? '문서명 미제공'}</strong>
              <div className="candidate-meta">
                PDF 페이지: {source.page ?? '미제공'}
                {typeof source.similarity === 'number' && Number.isFinite(source.similarity)
                  ? ` · 코사인 유사도: ${source.similarity.toFixed(4)}` : ''}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}


// Chapter 02: distinguish citation membership from semantic grounding.
function ValidationPanel({ validation, abstained }) {
  if (!validation || typeof validation !== 'object') return null;

  const checks = [
    ['스키마 검증', validation.schema],
    ['출처 ID 검증', validation.citation_membership],
    ['보류 계약', validation.abstention_contract],
    ['의미적 근거 검증', validation.semantic_grounding],
  ];

  const statusClass = (value) =>
    value === 'PASS' ? 'pass' :
    value === 'FAIL' ? 'fail' : 'pending';

  return (
    <section className="ch02-section" aria-label="응답 검증">
      <div className="ch02-heading">
        <h3>응답 검증</h3>
        {validation.output_mode && (
          <span className="ch02-mode">
            {validation.output_mode === 'structured'
              ? 'STRUCTURED' : validation.output_mode}
          </span>
        )}
      </div>

      <div className="ch02-validation-grid">
        {checks.map(([label, value]) => (
          <div className="ch02-check" key={label}>
            <span>{label}</span>
            <strong data-status={statusClass(value)}>
              {value ?? 'NOT_RUN'}
            </strong>
          </div>
        ))}
      </div>

      {abstained === true && (
        <p className="ch02-notice" role="note">
          근거 부족으로 답변을 보류했습니다.
        </p>
      )}

      <p className="muted">
        출처 ID 일치와 답변의 의미적 정확성은 별개의 검증입니다.
      </p>
    </section>
  );
}


function CitationSources({ citations, validation }) {
  if (!Array.isArray(citations)) return null;

  return (
    <section className="ch02-section" aria-label="인용 출처">
      <div className="ch02-heading">
        <h3>인용 출처 ({citations.length}개)</h3>
      </div>

      {citations.length === 0 ? (
        <p className="muted">
          표시할 인용 출처가 없습니다.
        </p>
      ) : (
        <ul className="ch02-citation-list">
          {citations.map((citation, i) => (
            <li key={`${citation.id ?? 'citation'}-${i}`}>
              <span className="ch02-source-icon">
                <NavIcon id="documents" />
              </span>

              <div className="ch02-source-content">
                <strong>
                  {citation.source ?? '문서명 미제공'}
                </strong>

                <span>
                  PDF 페이지: {citation.page ?? '미제공'}
                </span>

                {citation.id && (
                  <details className="ch02-source-id">
                    <summary>청크 ID</summary>
                    <code>{citation.id}</code>
                  </details>
                )}
              </div>

              {validation?.citation_membership === 'PASS' && (
                <span className="ch02-citation-state">
                  ID 일치
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      <p className="muted">
        모델이 반환한 인용 출처입니다.
        원본 PDF 링크나 의미 검증 결과를 의미하지 않습니다.
      </p>
    </section>
  );
}


function ExecutionDetails({ data }) {
  const usage = data?.usage;

  if (!usage || typeof usage !== 'object') return null;

  const items = [
    ['실행 모드', data.mode],
    ['질문 분류', data.route],
    ['출력 방식',
      data.validation?.output_mode ??
      (data.mode === 'LIVE' ? 'text' : null)],
    ['검색 Backend', usage.retrieval?.backend],
    ['임베딩 호출', usage.embedding_calls],
    ['LLM 호출', usage.llm_calls],
    ['입력 토큰', usage.input_tokens],
    ['출력 토큰', usage.output_tokens],
    ['Reasoning 토큰', usage.reasoning_tokens],
    ['종료 사유', usage.finish_reason],
  ].filter(([, value]) =>
    value !== null && value !== undefined
  );

  return (
    <section className="ch02-section" aria-label="실행 정보">
      <h3>실행 정보</h3>

      <dl className="ch02-execution-grid">
        {items.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {typeof value === 'number'
                ? value.toLocaleString('ko-KR')
                : String(value)}
            </dd>
          </div>
        ))}
      </dl>

      {usage.truncated === true && (
        <p className="ch02-warning" role="alert">
          모델 응답이 잘렸습니다.
        </p>
      )}
    </section>
  );
}


function App() {
  const [question, setQuestion] = useState('');
  const [live, setLive] = useState(false);
  const [token, setToken] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState('query');
  const [collapsed, setCollapsed] = useState(null);
  React.useEffect(() => { document.title = 'SAFETY / LAB — 산업안전 AI'; const link = document.querySelector('link[rel="icon"]') || document.createElement('link'); link.rel = 'icon'; link.href = new URL('./safety-icon.svg', import.meta.url).href; document.head.appendChild(link); }, []);

  async function ask(e) {
    e.preventDefault();
    setBusy(true);
    try {
      setResult(await callQuery(question, live, token));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`safety-app ${collapsed === true ? 'is-collapsed' : collapsed === false ? 'is-expanded' : 'auto-sidebar'}`}>
      <aside className="sidebar">
        <div className="brand"><img className="brand-mark" src={new URL('./safety-icon.svg', import.meta.url).href} alt=""/><div><strong>SAFETY / LAB</strong><small>Knowledge workspace</small></div></div>
        <button type="button" className="sidebar-toggle" aria-label="사이드바 접기 또는 펼치기" title="사이드바 접기 또는 펼치기" onClick={() => setCollapsed(value => value === null ? !window.matchMedia('(max-width: 1100px)').matches : !value)}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg><span>사이드바 전환</span></button>
        <div className="nav-label">WORKSPACE</div>
        <nav aria-label="주 메뉴">{navigation.map(([id, label, number, en]) => (
          <button key={id} className={'nav-item ' + (active === id ? 'selected' : '')} aria-current={active === id ? 'page' : undefined} title={label} aria-label={label} onClick={() => setActive(id)}><NavIcon id={id}/><span className="nav-copy">{label}<small>{en}</small></span></button>
        ))}</nav>
        <div className="sidebar-foot"><span>AX · CHAPTER 02</span><p>산업안전 RAG 교육용 파일럿</p></div>
      </aside>
      <main className="workspace">
        <div className="topbar"><span>워크스페이스 <span className="slash">/</span> <strong>{navigation.find(n => n[0] === active)?.[1]}</strong></span><span className="workspace-tag">교육용 파일럿</span></div>
        <header className={'hero hero-' + active}>
          <div className="hero-copy">
            <h1>{pageIntro[active][0]}{active === 'query' && <span>.</span>}</h1>
            <p>{pageIntro[active][1]}</p>
            <div className="safety-notice">교육용 파일럿 · 현장 안전 판단을 대체하지 않습니다.</div>
          </div>
          <div className="hero-art" aria-hidden="true" />
        </header>
        <div className="workspace-grid" hidden={active !== 'query'}>
        <div className="query-card">
      <div className="query-heading">
        <h2>산업안전 질의응답</h2>
        <span className="mode-label" data-live={live}>{live ? 'LIVE' : 'MOCK'}</span>
      </div>
      <p className="muted">질문을 입력하면 답변, 검색 후보, 인용 출처 및 검증 결과를 확인할 수 있습니다.</p>
      <form onSubmit={ask}>
        <label className="field-label" htmlFor="rag-question">질문</label>
        <textarea id="rag-question" aria-label="산업안전 질문" placeholder="예: 작업 전 안전모를 점검할 때 무엇을 확인해야 하나요?" required maxLength={1000} value={question} onChange={(e) => setQuestion(e.target.value)} style={{ width: '100%' }} />
        <div className="form-actions">
          <div className="mode-controls">
            <LiveSwitch live={live} onChange={setLive} />
            {live && <input type="password" placeholder="PoC token" value={token} onChange={(e) => setToken(e.target.value)} />}
          </div>
          <div className="submit-controls"><span className="muted">{question.length} / 1000</span><button disabled={busy}>{busy ? <><span className="loading-spinner" aria-hidden="true"/> 실행 중</> : <>질문 <span aria-hidden="true">↗</span></>}</button></div>
        </div>
      </form>
      {busy && <p className="loading-message" role="status">질문을 처리하고 있습니다…</p>}
      {result && (
        <section aria-busy={busy}>
          <p id="status" role="status" data-kind={result.kind} data-http-status={result.status ?? ''}
             style={{ fontWeight: 600, color: result.ok ? '#14532d' : '#991b1b' }}>
            {statusLine(result)}
            {result.traceId ? ` · trace_id=${result.traceId}` : ''}
          </p>
          {(result.body?.materials ?? []).filter((m) => m.material === 'synthetic').length > 0 && (
            <p id="material-notice" role="note" style={{ background: '#fef3c7', padding: '0.5rem', fontWeight: 600 }}>
              합성 교육 자료를 근거로 한 답변입니다. 실제 법령이나 산업안전 기준이 아닙니다.
              {[...new Set(result.body.materials.filter((m) => m.notice).map((m) => m.notice))].map((n) => (
                <span key={n} style={{ display: 'block', fontWeight: 400 }}>문서 고지: {n}</span>
              ))}
            </p>
          )}
          {result.ok && typeof result.body?.answer === 'string' && (
            <div>
              <h3>답변</h3>
              <MarkdownAnswer text={result.body.answer}/>
              <ValidationPanel
                validation={result.body.validation}
                abstained={result.body.abstained}
              />
              <CitationSources
                citations={result.body.citations}
                validation={result.body.validation}
              />
              <SearchCandidates sources={result.body.sources} />
              <ExecutionDetails data={result.body} />
            </div>
          )}
          {result.body !== null && <details className="raw-response"><summary>API 응답 JSON</summary><pre id="body" style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(result.body, null, 2)}</pre></details>}
        </section>
      )}
      </div>
        <aside className="context-card">
          <h2>검색 워크플로</h2>
          <ol className="pipeline"><li><span>01</span><div><strong>질문 분류</strong><small>규칙 기반 라우팅</small></div></li><li><span>02</span><div><strong>근거 검색</strong><small>PostgreSQL · pgvector</small></div></li><li><span>03</span><div><strong>답변 생성</strong><small>LCEL · 구조화 출력 지원</small></div></li></ol>
          <div className="context-note"><strong>실행 모드 안내</strong><p>MOCK은 외부 모델을 호출하지 않습니다. LIVE는 승인된 로컬 환경에서만 사용하세요.</p></div>
          <h3>최근 응답</h3><dl className="metrics"><div><dt>모드</dt><dd>{result?.body?.mode ?? '—'}</dd></div><div><dt>검색 후보</dt><dd>{Array.isArray(result?.body?.sources) ? result.body.sources.length : '—'}</dd></div><div><dt>임베딩 호출</dt><dd>{result?.body?.usage?.embedding_calls ?? '—'}</dd></div><div><dt>LLM 호출</dt><dd>{result?.body?.usage?.llm_calls ?? '—'}</dd></div></dl>
        </aside>
        </div>
        <div className="tool-pane" hidden={active !== 'agent'}><AgentPanel /></div>
        <div className="tool-pane" hidden={active !== 'documents'}><DocumentRegistration /></div>
        <div className="tool-pane" hidden={active !== 'data'}><CrudPanel /></div>
        <footer className="footer">SAFETY / LAB <span>Chapter 02 · Educational prototype</span></footer>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
