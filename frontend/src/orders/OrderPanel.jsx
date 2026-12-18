import { useState } from 'react';
import { displayError } from '../accountApi.js';
import {
  ITEM_STATUS, formatMoney, ordersApi, usePolling, waitingMinutes,
} from './api.js';

const MENU_NOTE = { sold_out: ' (hết)', paused: ' (tạm ngừng)' };

function AddItemForm({ menu, disabled, onAdd }) {
  const categories = [...new Set((menu ?? []).map((item) => item.category))];
  return (
    <form
      className="account-form order-add"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        void onAdd({
          menu_item_id: Number(data.get('menu_item_id')),
          quantity: Number(data.get('quantity')),
          note: String(data.get('note') ?? '').trim() || null,
        }).then((ok) => ok && form.reset());
      }}
    >
      <fieldset disabled={disabled || menu === null}>
        <label>
          Món
          <select name="menu_item_id" required defaultValue="">
            <option value="" disabled>Chọn món…</option>
            {categories.map((category) => (
              <optgroup key={category} label={category}>
                {menu.filter((item) => item.category === category).map((item) => (
                  <option key={item.id} value={item.id} disabled={item.status !== 'available'}>
                    {item.name}{MENU_NOTE[item.status] ?? ''} – {formatMoney(item.price)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="order-add-row">
          <label>
            Số lượng
            <input name="quantity" type="number" min="1" max="99" defaultValue="1" required />
          </label>
          <label>
            Ghi chú
            <input name="note" type="text" maxLength="200" placeholder="Ví dụ: ít đá, không hành" />
          </label>
        </div>
        <button type="submit">Thêm món</button>
      </fieldset>
    </form>
  );
}

function OrderItem({ item, canApprove, pending, onServe, onCancel }) {
  const cancellable = ['draft', 'waiting'].includes(item.status)
    || (canApprove && ['preparing', 'ready'].includes(item.status));
  return (
    <li className={`order-item order-item--${item.status}${item.late ? ' order-item--late' : ''}`}>
      <div className="order-item-main">
        <strong>{item.quantity} × {item.name}</strong>
        <span className="status">{ITEM_STATUS[item.status]}</span>
        {item.late && <span className="late-badge">Trễ {waitingMinutes(item.waiting_seconds)} phút</span>}
        {item.status === 'ready' && <span className="ready-badge">Mang ra bàn</span>}
      </div>
      <span className="account-caption">{formatMoney(item.unit_price * item.quantity)}</span>
      {item.note && <span className="account-caption">Ghi chú: {item.note}</span>}
      {item.status === 'cancelled' && item.cancel_reason && (
        <span className="account-caption">Lý do hủy: {item.cancel_reason}</span>
      )}
      <div className="account-actions">
        {item.status === 'ready' && (
          <button type="button" className="account-primary" disabled={pending} onClick={() => onServe(item)}>
            Đã phục vụ
          </button>
        )}
        {cancellable && (
          <button type="button" className="account-danger" disabled={pending} onClick={() => onCancel(item)}>
            Hủy món
          </button>
        )}
        {!cancellable && ['preparing', 'ready'].includes(item.status) && (
          <span className="account-caption">Cần quản lý để hủy món này.</span>
        )}
      </div>
    </li>
  );
}

function TargetForm({ summary, label, options, disabled, onSubmit }) {
  return (
    <details className="order-target">
      <summary>{summary}</summary>
      <form
        className="account-form"
        onSubmit={(event) => {
          event.preventDefault();
          void onSubmit(Number(new FormData(event.currentTarget).get('target')));
        }}
      >
        <fieldset disabled={disabled || options.length === 0}>
          <label>
            {label}
            <select name="target" required defaultValue="">
              <option value="" disabled>{options.length ? 'Chọn bàn…' : 'Không có bàn phù hợp'}</option>
              {options.map((table) => <option key={table.id} value={table.id}>{table.name}</option>)}
            </select>
          </label>
          <button type="submit">Xác nhận</button>
        </fieldset>
      </form>
    </details>
  );
}

export default function OrderPanel({ table, tables, permissions, onChanged, onUnauthorized }) {
  const orderId = table.order_id;
  const canApprove = permissions.includes('orders:approve_cancel');
  const [{ data: order, error }, reload] = usePolling(
    (signal) => ordersApi(`/${orderId}`, { signal }), 5000, orderId, onUnauthorized,
  );
  const [{ data: menu }] = usePolling(
    (signal) => ordersApi('/menu', { signal }), 60000, 'menu', onUnauthorized,
  );
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState('');

  async function run(request) {
    setPending(true);
    setActionError('');
    try {
      await request();
      return true;
    } catch (failure) {
      setActionError(displayError(failure));
      return false;
    } finally {
      setPending(false);
      reload();
      onChanged();
    }
  }

  const post = (path, body) => ordersApi(path, { method: 'POST', body });
  const drafts = order?.items.filter((item) => item.status === 'draft').length ?? 0;
  const available = tables.filter((other) => other.status === 'available');
  const occupied = tables.filter((other) => other.status === 'occupied' && other.id !== table.id);

  function cancel(item) {
    if (['preparing', 'ready'].includes(item.status)) {
      const reason = window.prompt(`Lý do hủy "${item.name}" (bếp sẽ được báo dừng làm):`);
      if (reason === null) return;
      void run(() => post(`/items/${item.id}/cancel`, { reason: reason.trim() }));
    } else if (window.confirm(`Hủy món "${item.name}"?`)) {
      void run(() => post(`/items/${item.id}/cancel`, {}));
    }
  }

  if (order === null) {
    return error ? <p className="account-error" role="alert">{error}</p> : <p role="status">Đang tải đơn…</p>;
  }
  return (
    <div className="order-panel">
      <div className="panel-header">
        <h3>Đơn tại {order.table_name}</h3>
        <strong>{formatMoney(order.total)}</strong>
      </div>
      {(actionError || error) && <p className="account-error" role="alert">{actionError || error}</p>}
      {order.items.length === 0 ? <p className="account-caption">Chưa có món nào.</p> : (
        <ul className="account-list">
          {order.items.map((item) => (
            <OrderItem
              key={item.id}
              item={item}
              canApprove={canApprove}
              pending={pending}
              onServe={(target) => run(() => ordersApi(`/items/${target.id}/status`, {
                method: 'PATCH', body: { status: 'served' },
              }))}
              onCancel={cancel}
            />
          ))}
        </ul>
      )}
      <AddItemForm menu={menu} disabled={pending} onAdd={(item) => run(() => post(`/${order.id}/items`, item))} />
      <div className="order-actions">
        <button
          type="button"
          className="account-primary"
          disabled={pending || drafts === 0}
          onClick={() => run(() => post(`/${order.id}/send`))}
        >
          Gửi bếp{drafts > 0 ? ` (${drafts} món mới)` : ''}
        </button>
        <TargetForm
          summary="Chuyển bàn"
          label="Bàn trống"
          options={available}
          disabled={pending}
          onSubmit={(target) => run(() => post(`/${order.id}/move`, { target_table_id: target }))}
        />
        <TargetForm
          summary="Gộp bàn"
          label="Gộp vào bàn đang phục vụ"
          options={occupied}
          disabled={pending}
          onSubmit={(target) => run(() => post(`/${order.id}/merge`, { target_table_id: target }))}
        />
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (window.confirm('Kết thúc đơn và trả bàn? Bàn sẽ chuyển sang chờ dọn.')) {
              void run(() => post(`/${order.id}/close`));
            }
          }}
        >
          Kết thúc đơn, trả bàn
        </button>
      </div>
      <p className="account-caption">Thanh toán và xuất hóa đơn sẽ do phân hệ Thanh toán xử lý.</p>
    </div>
  );
}
