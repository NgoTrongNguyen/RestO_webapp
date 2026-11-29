import { useEffect, useState } from 'react';

/** Tải một danh sách và cho phép tải lại sau khi thêm hoặc sửa. */
export function useList(loader, key) {
  const [state, setState] = useState({ status: 'loading', items: [], error: '' });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    loader(controller.signal).then(
      (items) => {
        if (!controller.signal.aborted) setState({ status: 'ready', items, error: '' });
      },
      (error) => {
        if (!controller.signal.aborted) setState({ status: 'error', items: [], error: error.message });
      },
    );
    return () => controller.abort();
    // loader được tạo lại mỗi lần render; key xác định khi nào cần tải lại.
  }, [key, version]);

  return { ...state, reload: () => setVersion((previous) => previous + 1) };
}

export function ListState({ list, empty, children }) {
  if (list.status === 'loading') return <p role="status">Đang tải…</p>;
  if (list.status === 'error') {
    return (
      <div className="inv-inline">
        <p role="alert" className="inv-error">{list.error}</p>
        <button type="button" onClick={list.reload}>Thử lại</button>
      </div>
    );
  }
  if (list.items.length === 0) return <p className="inv-muted">{empty}</p>;
  return children(list.items);
}

export function Field({ label, hint, ...inputProps }) {
  return (
    <label className="inv-field">
      <span>{label}</span>
      <input {...inputProps} />
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function ActiveBadge({ active }) {
  return (
    <span className={`status ${active ? 'status--ok' : ''}`}>
      {active ? 'Đang dùng' : 'Ngừng dùng'}
    </span>
  );
}

/** Gửi form: khóa nút khi đang lưu và hiện lỗi từ API. */
export function useSubmit() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(action) {
    setSaving(true);
    setError('');
    try {
      await action();
      return true;
    } catch (failure) {
      setError(failure.message);
      return false;
    } finally {
      setSaving(false);
    }
  }

  return { saving, error, setError, submit };
}
