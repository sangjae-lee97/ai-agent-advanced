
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

    if (!window.confirm(`Delete item ${id}?`)) return;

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
    <section style={{
      marginTop: 32,
      borderTop: '1px solid #ddd',
      paddingTop: 16
    }}>

      <h2>Supabase CRUD Test</h2>

      <p>
        Manage data in your personal database schema.
      </p>

      <p>CRUD API Token</p>

      <input
        type="password"
        autoComplete="off"
        placeholder="Enter your CRUD token"
        value={token}
        onChange={changeToken}
        disabled={busy}
        style={{
          width: '100%',
          padding: 8,
          boxSizing: 'border-box'
        }}
      />

      <form onSubmit={submit}>

        <p>
          {editingId === null
            ? 'Content'
            : `Editing item ${editingId}`}
        </p>

        <textarea
          required
          maxLength={1000}
          rows={4}
          placeholder="Enter test data"
          value={content}
          disabled={busy}
          onChange={(e) => setContent(e.target.value)}
          style={{
            width: '100%',
            boxSizing: 'border-box'
          }}
        />

        <p style={{
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap'
        }}>

          <button
            disabled={
              busy ||
              !token.trim() ||
              !content.trim()
            }
          >
            {busy
              ? 'Processing...'
              : editingId === null
                ? 'INSERT'
                : 'UPDATE'}
          </button>

          {editingId !== null && (
            <button
              type="button"
              disabled={busy}
              onClick={cancelEdit}
            >
              CANCEL
            </button>
          )}

          <button
            type="button"
            disabled={busy || !token.trim()}
            onClick={refresh}
          >
            REFRESH
          </button>

        </p>
      </form>

      {/* Mutation result */}
      {result && (
        <section>

          <p role="status" style={{
            fontWeight: 600,
            color: result.ok ? '#14532d' : '#991b1b'
          }}>
            {result.body?.operation ?? 'CRUD'}
            {result.ok ? ' PASS' : ' FAIL'}
            {' - HTTP '}
            {result.status ?? 'Network Error'}
          </p>

          <pre style={{
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            background: '#f5f5f5',
            padding: 12
          }}>
            {JSON.stringify(result.body, null, 2)}
          </pre>

        </section>
      )}

      {/* READ result */}
      {listResult && (
        <p role="status" style={{
          color: listResult.ok ? '#14532d' : '#991b1b'
        }}>
          {listResult.ok
            ? `READ PASS - HTTP ${listResult.status}`
            : `READ FAIL - ${listResult.status ?? 'Network Error'}`}
        </p>
      )}

      {listResult && !listResult.ok && (
        <p>{listResult.body?.detail}</p>
      )}

      <h3>Stored Data</h3>

      <p>Showing up to 100 latest records.</p>

      {items.length === 0 ? (
        <p>No data displayed. Click REFRESH.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>

          <table style={{
            width: '100%',
            borderCollapse: 'collapse'
          }}>

            <thead>
              <tr style={{ background: '#f5f5f5' }}>
                <th style={{ padding: 8 }}>ID</th>
                <th style={{ padding: 8 }}>Content</th>
                <th style={{ padding: 8 }}>Created At</th>
                <th style={{ padding: 8 }}>Actions</th>
              </tr>
            </thead>

            <tbody>

              {items.map((item) => (
                <tr key={item.id} style={{
                  borderBottom: '1px solid #ddd'
                }}>

                  <td style={{ padding: 8 }}>
                    {item.id}
                  </td>

                  <td style={{
                    padding: 8,
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'anywhere'
                  }}>
                    {item.content}
                  </td>

                  <td style={{
                    padding: 8,
                    fontSize: 12
                  }}>
                    {new Date(item.created_at).toLocaleString()}
                  </td>

                  <td style={{ padding: 8 }}>

                    <button
                      disabled={busy || !token.trim()}
                      onClick={() => editItem(item)}
                    >
                      EDIT
                    </button>

                    {' '}

                    <button
                      disabled={busy || !token.trim()}
                      onClick={() => deleteItem(item.id)}
                      style={{ color: '#991b1b' }}
                    >
                      DELETE
                    </button>

                  </td>

                </tr>
              ))}

            </tbody>
          </table>
        </div>
      )}

    </section>
  );
}
