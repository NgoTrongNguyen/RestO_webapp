import { useState } from 'react';
import { displayError } from '../accountApi.js';
import { ordersApi, usePolling, waitingMinutes } from './api.js';

const COLUMNS = [
  { status: 'waiting', title: 'Chờ chế biến', action: 'preparing', label: 'Bắt đầu làm' },
  { status: 'preparing', title: 'Đang chế biến', action: 'ready', label: 'Đã xong' },
  { status: 'ready', title: 'Đã xong, chờ phục vụ' },
];

function Ticket({ item, column, pending, onAdvance }) {
  const minutes = waitingMinutes(item.waiting_seconds);
  return (
    <li className={`ticket${item.late ? ' ticket--late' : ''}`}>
      <div className="ticket-head">
        <strong>{item.table_name}</strong>
        {item.waiting_seconds !== null && (
          <span className="ticket-time">{item.late ? `Trễ ${minutes} phút` : `${minutes} phút`}</span>
        )}
      </div>
      <p className="ticket-item">{item.quantity} × {item.name}</p>
      {item.note && <p className="ticket-note">Ghi chú: {item.note}</p>}
      {column.action && (
        <button type="button" disabled={pending} onClick={() => onAdvance(item.id, column.action)}>
          {column.label}
        </button>
      )}
    </li>
  );
}

export default function KitchenBoard({ onUnauthorized }) {
  const [{ data, error }, reload] = usePolling(
    (signal) => ordersApi('/kitchen', { signal }), 4000, 'kitchen', onUnauthorized,
  );
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState('');

  async function advance(itemId, status) {
    setPending(true);
    setActionError('');
    try {
      await ordersApi(`/items/${itemId}/status`, { method: 'PATCH', body: { status } });
    } catch (failure) {
      setActionError(displayError(failure));
    } finally {
      setPending(false);
      reload();
    }
  }

  const cancelled = (data ?? []).filter((item) => item.status === 'cancelled');
  return (
    <section aria-labelledby="kitchen-heading">
      <div className="panel-header">
        <h2 id="kitchen-heading">Bếp và pha chế</h2>
        <span className="status">Tự làm mới mỗi 4 giây</span>
      </div>
      {(error || actionError) && <p className="account-error" role="alert">{actionError || error}</p>}
      {cancelled.length > 0 && (
        <ul className="kitchen-cancelled" aria-label="Món vừa bị hủy">
          {cancelled.map((item) => (
            <li key={item.id} role="alert">
              <strong>Dừng làm:</strong> {item.table_name} – {item.quantity} × {item.name}
              {item.cancel_reason && ` (${item.cancel_reason})`}
            </li>
          ))}
        </ul>
      )}
      {data === null ? <p role="status">Đang tải…</p> : (
        <div className="kitchen-columns">
          {COLUMNS.map((column) => {
            const items = data.filter((item) => item.status === column.status);
            return (
              <section key={column.status} className="kitchen-column" aria-label={column.title}>
                <h3>{column.title} <span className="status">{items.length}</span></h3>
                {items.length === 0 ? <p className="account-caption">Không có món.</p> : (
                  <ul className="ticket-list">
                    {items.map((item) => (
                      <Ticket key={item.id} item={item} column={column} pending={pending} onAdvance={advance} />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
