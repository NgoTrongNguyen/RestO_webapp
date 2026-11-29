import { useEffect, useId, useRef, useState } from 'react';

/** Hộp thoại dạng modal (thẻ <dialog> của trình duyệt): Esc hoặc nút × để đóng. */
export function Dialog({ title, onClose, children, footer, size = 'large' }) {
  const ref = useRef(null);
  const headingId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`inv-dialog inv-dialog--${size}`}
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="inv-dialog-header">
        <h2 id={headingId}>{title}</h2>
        <button type="button" className="inv-icon-button" onClick={onClose} aria-label="Đóng">×</button>
      </div>
      <div className="inv-dialog-body">{children}</div>
      {footer && <div className="inv-dialog-footer">{footer}</div>}
    </dialog>
  );
}

export function SelectField({ label, children, ...selectProps }) {
  return (
    <label className="inv-field">
      <span>{label}</span>
      <select {...selectProps}>{children}</select>
    </label>
  );
}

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

export function Field({ label, hint, multiline = false, ...inputProps }) {
  return (
    <label className="inv-field">
      <span>{label}</span>
      {multiline ? <textarea rows={2} {...inputProps} /> : <input {...inputProps} />}
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** Giải thích vì sao có dòng có nút Xóa, có dòng không. */
export function UsageNote() {
  return (
    <p className="inv-muted inv-toolbar-note">
      Mục chưa có trong phiếu nhập nào thì xóa được (coi là nhập nhầm). Mục đã có trong phiếu nhập thì
      không xóa được, chỉ ngừng dùng, và mọi lần sửa đều được ghi lại.
    </p>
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
