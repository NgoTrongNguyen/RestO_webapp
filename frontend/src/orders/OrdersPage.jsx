import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Armchair } from 'lucide-react';
import { displayError } from '../accountApi.js';
import KitchenBoard from './KitchenBoard.jsx';
import OrderPanel from './OrderPanel.jsx';
import {
  TABLE_STATUS, formatDateTime, formatMoney, ordersApi, usePolling,
} from './api.js';
import './orders.css';

function TableCard({ table, selected, onSelect }) {
  return (
    <li>
      <button
        type="button"
        className={`table-card table-card--${table.status}`}
        aria-pressed={selected}
        onClick={() => onSelect(table.id)}
      >
        <span className="table-card-heading"><Armchair size={20} aria-hidden="true" /><strong>{table.name}</strong></span>
        <span>{table.seats} chỗ · {TABLE_STATUS[table.status]}</span>
        {table.status === 'occupied' && <span>{formatMoney(table.order_total)}</span>}
        {table.status === 'reserved' && table.reservation && (
          <span>{table.reservation.customer_name}, {formatDateTime(table.reservation.arrival_time)}</span>
        )}
        {table.ready_count > 0 && <span className="ready-badge">{table.ready_count} món đã xong</span>}
        {table.late_count > 0 && <span className="late-badge">{table.late_count} món trễ</span>}
      </button>
    </li>
  );
}

function ReservationForm({ table, disabled, onSubmit }) {
  return (
    <details className="order-target">
      <summary>Đặt bàn trước</summary>
      <form
        className="account-form"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void onSubmit({
            table_id: table.id,
            customer_name: String(data.get('customer_name')).trim(),
            phone: String(data.get('phone')).trim(),
            party_size: Number(data.get('party_size')),
            arrival_time: new Date(String(data.get('arrival_time'))).toISOString(),
          });
        }}
      >
        <fieldset disabled={disabled}>
          <label>Tên khách<input name="customer_name" required maxLength="100" /></label>
          <label>Số điện thoại<input name="phone" type="tel" required maxLength="15" /></label>
          <label>Số người<input name="party_size" type="number" min="1" max={table.seats} defaultValue="2" required /></label>
          <label>Giờ đến<input name="arrival_time" type="datetime-local" required /></label>
          <button type="submit">Lưu đặt bàn</button>
        </fieldset>
      </form>
    </details>
  );
}

function AddTableForm({ onCreate }) {
  const [error, setError] = useState('');
  return (
    <details className="account-create">
      <summary>Thêm bàn</summary>
      <form
        className="account-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          setError('');
          try {
            await onCreate({ name: String(data.get('name')).trim(), seats: Number(data.get('seats')) });
            form.reset();
          } catch (failure) {
            setError(displayError(failure));
          }
        }}
      >
        <fieldset>
          {error && <p className="account-error" role="alert">{error}</p>}
          <label>Tên bàn<input name="name" required maxLength="40" placeholder="Ví dụ: Bàn 5" /></label>
          <label>Số chỗ<input name="seats" type="number" min="1" max="50" defaultValue="4" required /></label>
          <button type="submit" className="account-primary">Thêm bàn</button>
        </fieldset>
      </form>
    </details>
  );
}

function TablePanel({ table, tables, permissions, onChanged, onUnauthorized }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function run(request) {
    setPending(true);
    setError('');
    try {
      await request();
    } catch (failure) {
      setError(displayError(failure));
    } finally {
      setPending(false);
      onChanged();
    }
  }

  const post = (path, body) => ordersApi(path, { method: 'POST', body });
  const reservation = table.reservation;
  return (
    <section className="panel table-panel" aria-labelledby="table-heading">
      <div className="panel-header">
        <h2 id="table-heading">{table.name}</h2>
        <span className="status">{TABLE_STATUS[table.status]} · {table.seats} chỗ</span>
      </div>
      {error && <p className="account-error" role="alert">{error}</p>}

      {table.status === 'available' && (
        <div className="order-actions">
          <button type="button" className="account-primary" disabled={pending}
            onClick={() => run(() => post(`/tables/${table.id}/open`))}>
            Nhận khách, mở đơn
          </button>
          <ReservationForm table={table} disabled={pending} onSubmit={(body) => run(() => post('/reservations', body))} />
        </div>
      )}

      {table.status === 'reserved' && reservation && (
        <>
          <p>
            <strong>{reservation.customer_name}</strong> · {reservation.phone}<br />
            {reservation.party_size} người · đến lúc {formatDateTime(reservation.arrival_time)}
          </p>
          <div className="order-actions">
            <button type="button" className="account-primary" disabled={pending}
              onClick={() => run(() => post(`/reservations/${reservation.id}/seat`))}>
              Khách đã đến, mở đơn
            </button>
            <button type="button" className="account-danger" disabled={pending}
              onClick={() => window.confirm('Hủy đặt bàn này?') && run(() => post(`/reservations/${reservation.id}/cancel`))}>
              Hủy đặt bàn
            </button>
          </div>
        </>
      )}

      {table.status === 'needs_cleaning' && (
        <div className="order-actions">
          <button type="button" className="account-primary" disabled={pending}
            onClick={() => run(() => post(`/tables/${table.id}/clean`))}>
            Đã dọn xong
          </button>
        </div>
      )}

      {table.status === 'occupied' && table.order_id && (
        <OrderPanel
          key={`${table.id}:${table.order_id}`}
          table={table}
          tables={tables}
          permissions={permissions}
          onChanged={onChanged}
          onUnauthorized={onUnauthorized}
        />
      )}
    </section>
  );
}

function TablesView({ permissions, onUnauthorized }) {
  const [{ data: tables, error }, reload] = usePolling(
    (signal) => ordersApi('/tables', { signal }), 5000, 'tables', onUnauthorized,
  );
  const [selectedId, setSelectedId] = useState(null);
  const selected = tables?.find((table) => table.id === selectedId) ?? null;

  return (
    <section aria-labelledby="tables-heading">
      <div className="panel-header">
        <h2 id="tables-heading">Sơ đồ bàn</h2>
        <span className="status">Tự làm mới mỗi 5 giây</span>
      </div>
      {error && <p className="account-error" role="alert">{error}</p>}
      {tables === null ? <p role="status">Đang tải sơ đồ bàn…</p> : (
        <div className="orders-layout">
          <div>
            {tables.length === 0 && (
              <p className="account-caption">
                Chưa có bàn nào.{' '}
                {permissions.includes('orders:manage') ? 'Hãy thêm bàn bên dưới.' : 'Nhờ quản lý thêm bàn.'}
              </p>
            )}
            <ul className="table-grid">
              {tables.map((table) => (
                <TableCard key={table.id} table={table} selected={table.id === selectedId} onSelect={setSelectedId} />
              ))}
            </ul>
            {permissions.includes('orders:manage') && (
              <AddTableForm onCreate={async (body) => {
                await ordersApi('/tables', { method: 'POST', body });
                reload();
              }} />
            )}
          </div>
          {selected ? (
            <TablePanel
              key={selected.id}
              table={selected}
              tables={tables}
              permissions={permissions}
              onChanged={reload}
              onUnauthorized={onUnauthorized}
            />
          ) : <p className="account-caption">Chọn một bàn để xem hoặc gọi món.</p>}
        </div>
      )}
    </section>
  );
}

export default function OrdersPage({ account, refreshAccount }) {
  const [view, setView] = useState('tables');
  const onUnauthorized = () => void refreshAccount().catch(() => {});

  if (!account.permissions.includes('orders:write')) {
    return (
      <>
        <Link className="back-link" to="/">← Tất cả phân hệ</Link>
        <h1>Đơn hàng và bàn ăn</h1>
        <p className="account-error" role="alert">Bạn không có quyền sử dụng phân hệ này.</p>
      </>
    );
  }
  return (
    <>
      <Link className="back-link" to="/">← Tất cả phân hệ</Link>
      <p className="module-code">UC2</p>
      <h1>Đơn hàng và bàn ăn</h1>
      <div className="orders-tabs" role="tablist" aria-label="Màn hình">
        <button type="button" role="tab" aria-selected={view === 'tables'} onClick={() => setView('tables')}>
          Phục vụ bàn
        </button>
        <button type="button" role="tab" aria-selected={view === 'kitchen'} onClick={() => setView('kitchen')}>
          Bếp và pha chế
        </button>
      </div>
      <div className="panel">
        {view === 'tables'
          ? <TablesView permissions={account.permissions} onUnauthorized={onUnauthorized} />
          : <KitchenBoard onUnauthorized={onUnauthorized} />}
      </div>
    </>
  );
}
