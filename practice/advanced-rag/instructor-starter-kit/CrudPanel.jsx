
import React, { useState } from 'react';

export default function CrudPanel() {
  const [token, setToken] = useState('');
  const [content, setContent] = useState('');
  const [items, setItems] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [result, setResult] = useState(null);
  const [listResult, setListResult] = useState(null);
  const [busy, setBusy] = useState(false);

  // Common API request
  async function request(method, id = null, data = null) {
    const url = id === null
      ? '/api/crud'
      : `/api/crud/${encodeURIComponent(id)}`;

    try {
      const response = await fetch(url, {
        method,
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token.trim()
        },
        ...(data !== null
          ? { body: JSON.stringify(data) }
          : {})
      });

      const body = await response.json().catch(() => null);

      return {
        ok: response.ok,
        status: response.status,
        body
      };

    } catch {
      return {
        ok: false,
        status: null,
        body: {
          detail: 'Network connection failed'
        }
      };
    }
  }

  // READ
  async function loadItems() {
    const response = await request('GET');

    setListResult(response);

    if (response.ok) {
      setItems(response.body.items ?? []);
    } else {
      setItems([]);
    }
  }

  async function refresh() {
    if (!token.trim() || busy) return;

    setBusy(true);

    try {
      await loadItems();
    } finally {
      setBusy(false);
    }
  }

  // CREATE or UPDATE
  async function submit(e) {
    e.preventDefault();

    if (!token.trim() || !content.trim() || busy) return;

    setBusy(true);
    setResult(null);

    try {
      const response = await request(
        editingId === null ? 'POST' : 'PUT',
        editingId,
        { content: content.trim() }
      );

      setResult(response);

      if (response.ok) {
        setContent('');
        setEditingId(null);
        await loadItems();
      }

    } finally {
      setBusy(false);
    }
  }

  // Start editing
  function editItem(item) {
    setEditingId(item.id);
    setContent(item.content);
    setResult(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setContent('');
  }

  // DELETE
  async function deleteItem(id) {
    if (!token.trim() || busy) return;

    if (!window.confirm(`레코드 ${id}을(를) 삭제할까요?`)) return;

    setBusy(true);
    setResult(null);

    try {
      const response = await request('DELETE', id);

      setResult(response);

      if (response.ok) {
        if (editingId === id) {
          cancelEdit();
        }

        await loadItems();
      }

    } finally {
      setBusy(false);
    }
  }

  function changeToken(e) {
    setToken(e.target.value);
    setItems([]);
    setResult(null);
    setListResult(null);
    cancelEdit();
  }

  return (
    <div className="tool-layout data-layout">
      <section className="tool-card">
        <h2>{editingId === null ? '레코드 작성' : '레코드 편집'}</h2>
        <form className="stack-form" onSubmit={submit}>
          <label className="stack-field">CRUD API 토큰
            <input type="password" autoComplete="off" placeholder="인증 토큰 입력" value={token} onChange={changeToken} disabled={busy} />
          </label>
          <label className="stack-field">{editingId === null ? '내용' : `편집 중 · ${editingId}`}
            <textarea required maxLength={1000} rows={4} placeholder="저장할 내용을 입력하세요." value={content} disabled={busy} onChange={(e) => setContent(e.target.value)} />
          </label>
          <div className="tool-actions">
            <small>{content.length} / 1000</small>
            {editingId !== null && <button type="button" disabled={busy} onClick={cancelEdit}>편집 취소</button>}
            <button disabled={busy || !token.trim() || !content.trim()}>{busy ? '처리 중' : editingId === null ? '레코드 등록' : '변경 저장'}</button>
          </div>
        </form>
        {result && <div><p role="status">{result.body?.operation ?? 'CRUD'} · {result.ok ? '성공' : '오류'} · {result.status ?? '네트워크 오류'}</p><pre>{JSON.stringify(result.body, null, 2)}</pre></div>}
      </section>
      <section className="tool-card">
        <div className="panel-heading"><h2>저장된 레코드</h2><button type="button" disabled={busy || !token.trim()} onClick={refresh}>새로고침</button></div>
        <p className="muted">최신 레코드부터 최대 100개까지 표시합니다.</p>
        {listResult && <p role="status">{listResult.ok ? '조회 성공' : '조회 오류'} · {listResult.status ?? '네트워크 오류'}{listResult.ok && ` · ${items.length}개`}</p>}
        {listResult && !listResult.ok && <p role="alert">{listResult.body?.detail}</p>}
        {items.length > 0 ? (
          <div className="record-table"><table>
            <thead><tr><th>ID</th><th>내용</th><th>생성 시각</th><th>작업</th></tr></thead>
            <tbody>{items.map(item => <tr key={item.id}>
              <td>{item.id}</td><td className="record-content">{item.content}</td><td>{new Date(item.created_at).toLocaleString()}</td>
              <td><div className="record-actions"><button type="button" disabled={busy || !token.trim()} onClick={() => editItem(item)}>편집</button><button className="delete-action" type="button" disabled={busy || !token.trim()} onClick={() => deleteItem(item.id)}>삭제</button></div></td>
            </tr>)}</tbody>
          </table></div>
        ) : (!listResult || listResult.ok) && <div className="empty-state">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/></svg>
          <strong>{listResult ? '저장된 레코드가 없습니다' : '목록 조회 대기 중'}</strong><span>{listResult ? '작성한 레코드를 등록하면 이곳에 표시됩니다.' : 'CRUD API 토큰을 입력하고 새로고침을 누르세요.'}</span>
        </div>}
      </section>
    </div>
  );
}
