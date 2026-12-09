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
    <section style={{ marginTop: 32, borderTop: '1px solid #ddd', paddingTop: 16 }}>
      <h2>PDF 등록 (온라인 소량)</h2>
      <p>요청당 PDF 1개. 크기·쪽수 한도를 넘거나 OCR이 필요하면 LOCAL_REQUIRED(로컬 처리 대상)로 안내합니다.</p>
      <form onSubmit={submit}>
        <input type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <input type="password" placeholder="PoC token" value={token} onChange={(e) => setToken(e.target.value)} />
        <button disabled={busy || !file}>{busy ? '처리 중' : '등록'}</button>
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
    <section style={{ marginTop: 32, borderTop: '1px solid #ddd', paddingTop: 16 }}>
      <h2>Agent 모드 (LangGraph · 근거 검증 · 체크포인트)</h2>
      <p>복합 질문은 하위 질문으로 나뉘어 검색 서브에이전트가 병렬 실행됩니다. 근거 검증을 통과하지 못하면 답변을 보류합니다.</p>
      <form onSubmit={run}>
        <textarea id="agent-question" required maxLength={1000} value={question} onChange={(e) => setQuestion(e.target.value)} style={{ width: '100%' }} />
        <p>
          <label><input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> LIVE (승인된 환경만)</label>{' '}
          <input placeholder="사용자" value={user} onChange={(e) => setUser(e.target.value)} />{' '}
          {live && <input type="password" placeholder="PoC token" value={token} onChange={(e) => setToken(e.target.value)} />}
        </p>
        <button id="agent-run" disabled={busy}>{busy ? '실행 중' : 'Agent 실행'}</button>{' '}
        <button type="button" disabled={!threadId} onClick={() => action('status')}>상태</button>{' '}
        <button type="button" disabled={!threadId || !busy} onClick={() => action('cancel')}>취소</button>{' '}
        <button type="button" disabled={!threadId || busy} onClick={() => action('resume')}>재개</button>
      </form>
      {threadId && <p style={{ fontSize: 12 }}>thread_id={threadId}</p>}
      {nodes.length > 0 && (
        <ol id="agent-nodes" style={{ fontSize: 13 }}>
          {nodes.map((n, i) => <li key={i}>{n.node}{n.status ? ` · ${n.status}` : ''}</li>)}
        </ol>
      )}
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
    </section>
  );
}

import './safety.css';

const navigation = [
  ['query', '질의응답', '01', 'Knowledge search'],
  ['agent', 'Agent 워크플로', '02', 'Agent workflow'],
  ['documents', '문서 등록', '03', 'Document intake'],
  ['data', '데이터 관리', '04', 'Database tools'],
];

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
        <div className="brand"><span className="brand-mark" aria-hidden="true">S</span><div><strong>SAFETY / LAB</strong><small>Knowledge workspace</small></div></div>
        <button type="button" className="sidebar-toggle" aria-label="사이드바 접기 또는 펼치기" title="사이드바 접기 또는 펼치기" onClick={() => setCollapsed(value => value === null ? !window.matchMedia('(max-width: 1100px)').matches : !value)}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg><span>사이드바 전환</span></button>
        <div className="nav-label">WORKSPACE</div>
        <nav aria-label="주 메뉴">{navigation.map(([id, label, number, en]) => (
          <button key={id} className={'nav-item ' + (active === id ? 'selected' : '')} aria-current={active === id ? 'page' : undefined} title={label} aria-label={label} onClick={() => setActive(id)}><NavIcon id={id}/><span className="nav-copy">{label}<small>{en}</small></span></button>
        ))}</nav>
        <div className="sidebar-foot"><span>AX · CHAPTER 01</span><p>산업안전 RAG 교육용 파일럿</p></div>
      </aside>
      <main className="workspace">
        <div className="topbar"><span>Workspace <span className="slash">/</span> {navigation.find(n => n[0] === active)?.[1]}</span><span className="workspace-tag">EDUCATION</span></div>
        <header className="hero">
          <div className="eyebrow">SAFETY INTELLIGENCE / 01</div>
          <h1>안전의 근거를 찾다<span>.</span></h1>
          <p>산업안전 문서를 기반으로 검색하고, 답변의 근거를 확인하세요.</p>
          <div className="safety-notice">교육용 파일럿 · 현장 안전 판단을 대체하지 않습니다.</div>
        </header>
        <div className="workspace-grid" hidden={active !== 'query'}>
        <div className="query-card">
      <div className="query-heading">
        <h2>산업안전 질의응답</h2>
        <span className="mode-label">{live ? 'LIVE' : 'MOCK'}</span>
      </div>
      <p className="muted">질문을 입력하면 검색 후보와 응답을 함께 확인할 수 있습니다.</p>
      <form onSubmit={ask}>
        <label className="field-label" htmlFor="rag-question">질문</label>
        <textarea id="rag-question" aria-label="산업안전 질문" placeholder="산업안전 관련 질문을 입력하세요." required maxLength={1000} value={question} onChange={(e) => setQuestion(e.target.value)} style={{ width: '100%' }} />
        <p>
          <label>
            <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> LIVE (승인된 환경만)
          </label>
        </p>
        {live && <input type="password" placeholder="PoC token" value={token} onChange={(e) => setToken(e.target.value)} />}
        <div className="form-actions"><span className="muted">{question.length} / 1000</span><button disabled={busy}>{busy ? <><span className="loading-spinner" aria-hidden="true"/> 실행 중</> : <>질문 <span aria-hidden="true">↗</span></>}</button></div>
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
              <SearchCandidates sources={result.body.sources} />
            </div>
          )}
          {result.body !== null && <details className="raw-response"><summary>API 응답 JSON</summary><pre id="body" style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(result.body, null, 2)}</pre></details>}
        </section>
      )}
      </div>
        <aside className="context-card">
          <div className="eyebrow">RETRIEVAL CONTEXT</div><h2>검색 워크플로</h2>
          <ol className="pipeline"><li><span>01</span><div><strong>질문 분류</strong><small>규칙 기반 라우팅</small></div></li><li><span>02</span><div><strong>근거 검색</strong><small>PostgreSQL · pgvector</small></div></li><li><span>03</span><div><strong>답변 생성</strong><small>검색 문서 기반 응답</small></div></li></ol>
          <div className="context-note"><strong>실행 모드 안내</strong><p>MOCK은 외부 모델을 호출하지 않습니다. LIVE는 승인된 로컬 환경에서만 사용하세요.</p></div>
          <div className="eyebrow">LAST RESPONSE</div><dl className="metrics"><div><dt>모드</dt><dd>{result?.body?.mode ?? '—'}</dd></div><div><dt>검색 후보</dt><dd>{Array.isArray(result?.body?.sources) ? result.body.sources.length : '—'}</dd></div><div><dt>임베딩 호출</dt><dd>{result?.body?.usage?.embedding_calls ?? '—'}</dd></div><div><dt>LLM 호출</dt><dd>{result?.body?.usage?.llm_calls ?? '—'}</dd></div></dl>
        </aside>
        </div>
        <div className="tool-pane" hidden={active !== 'agent'}><AgentPanel /></div>
        <div className="tool-pane" hidden={active !== 'documents'}><DocumentRegistration /></div>
        <div className="tool-pane" hidden={active !== 'data'}><CrudPanel /></div>
        <footer className="footer">SAFETY / LAB <span>Chapter 01 · Educational prototype</span></footer>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
