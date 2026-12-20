import { useState } from 'react';
import { Link } from 'react-router-dom';
import { displayError } from '../accountApi.js';
import {
  PAYMENT_METHOD, billingApi, formatDateTime, formatMoney, invoiceCode, usePolling,
} from './api.js';
import './billing.css';

function InvoiceSheet({ invoice }) {
  return (
    <>
      <article className="invoice-sheet" aria-label={`Hóa đơn ${invoiceCode(invoice.id)}`}>
        <h3>RestO</h3>
        <p className="account-caption">
          {invoiceCode(invoice.id)} · {invoice.table_name} · {formatDateTime(invoice.paid_at)}
        </p>
        <ul className="bill-lines">
          {invoice.items.map((line, index) => (
            <li key={index}>
              <span>{line.name} × {line.quantity}</span>
              <span>{formatMoney(line.line_total)}</span>
            </li>
          ))}
        </ul>
        <p className="bill-total"><span>Tổng cộng</span><strong>{formatMoney(invoice.total)}</strong></p>
        <p className="account-caption">Thanh toán: {PAYMENT_METHOD[invoice.payment_method]}</p>
        {invoice.payment_method === 'cash' && (
          <p className="account-caption">
            Khách đưa {formatMoney(invoice.received_amount)} · Tiền thừa {formatMoney(invoice.change_amount)}
          </p>
        )}
      </article>
      <div className="order-actions">
        <button type="button" onClick={() => window.print()}>In hóa đơn</button>
      </div>
    </>
  );
}

function BillPanel({ orderId, onPaid, onUnauthorized }) {
  const [{ data: bill, error: loadError }] = usePolling(
    (signal) => billingApi(`/orders/${orderId}`, { signal }), 5000, `bill:${orderId}`, onUnauthorized,
  );
  const [method, setMethod] = useState('cash');
  const [received, setReceived] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  if (!bill) {
    return (
      <section className="panel">
        {loadError ? <p className="account-error" role="alert">{loadError}</p> : <p role="status">Đang tải hóa đơn…</p>}
      </section>
    );
  }

  const total = Number(bill.total);
  const receivedNumber = Number(received);
  const canPay = bill.items.length > 0 && (method !== 'cash' || (received !== '' && receivedNumber >= total));

  async function pay() {
    setPending(true);
    setError('');
    try {
      const invoice = await billingApi(`/orders/${orderId}/pay`, {
        method: 'POST',
        body: { method, received_amount: method === 'cash' ? receivedNumber : undefined },
      });
      onPaid(invoice);
    } catch (failure) {
      setError(displayError(failure));
      setPending(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="bill-heading">
      <div className="panel-header">
        <h2 id="bill-heading">{bill.table_name}</h2>
        <span className="status">Hóa đơn tạm tính</span>
      </div>
      {error && <p className="account-error" role="alert">{error}</p>}
      {loadError && <p className="account-error" role="alert">{loadError}</p>}
      {bill.items.length === 0 ? <p className="account-caption">Đơn chưa có món nào.</p> : (
        <ul className="bill-lines">
          {bill.items.map((line, index) => (
            <li key={index}>
              <span>{line.name} × {line.quantity}</span>
              <span>{formatMoney(line.line_total)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="bill-total"><span>Tổng cộng</span><strong>{formatMoney(bill.total)}</strong></p>
      {bill.unserved_count > 0 && (
        <p className="account-caption">Còn {bill.unserved_count} món chưa phục vụ xong.</p>
      )}

      <div className="bill-methods" role="group" aria-label="Hình thức thanh toán">
        {Object.entries(PAYMENT_METHOD).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={method === key} onClick={() => setMethod(key)}>
            {label}
          </button>
        ))}
      </div>

      {method === 'cash' && (
        <div className="account-form">
          <fieldset>
            <label>
              Tiền khách đưa (VND)
              <input
                type="number" min="0" step="1000" inputMode="numeric"
                value={received} onChange={(event) => setReceived(event.target.value)}
              />
            </label>
            <button type="button" onClick={() => setReceived(String(total))}>Khách đưa đủ</button>
            {received !== '' && (
              <p className="account-caption">
                {receivedNumber >= total
                  ? `Tiền thừa: ${formatMoney(receivedNumber - total)}`
                  : `Còn thiếu: ${formatMoney(total - receivedNumber)}`}
              </p>
            )}
          </fieldset>
        </div>
      )}

      <div className="order-actions">
        <button type="button" className="account-primary" disabled={!canPay || pending} onClick={pay}>
          Thanh toán {formatMoney(bill.total)}
        </button>
      </div>
    </section>
  );
}

function PayView({ onUnauthorized }) {
  const [{ data: orders, error }, reload] = usePolling(
    (signal) => billingApi('/orders', { signal }), 5000, 'open-orders', onUnauthorized,
  );
  const [selectedId, setSelectedId] = useState(null);
  const [paid, setPaid] = useState(null);

  function select(orderId) {
    setPaid(null);
    setSelectedId(orderId);
  }

  return (
    <section aria-labelledby="pay-heading">
      <div className="panel-header">
        <h2 id="pay-heading">Đơn chờ thanh toán</h2>
        <span className="status">Tự làm mới mỗi 5 giây</span>
      </div>
      {error && <p className="account-error" role="alert">{error}</p>}
      {orders === null ? <p role="status">Đang tải đơn hàng…</p> : (
        <div className="billing-layout">
          <div>
            {orders.length === 0 && <p className="account-caption">Chưa có đơn nào đang mở.</p>}
            <ul className="bill-orders">
              {orders.map((order) => (
                <li key={order.order_id}>
                  <button
                    type="button" className="bill-order-card"
                    aria-pressed={order.order_id === selectedId}
                    onClick={() => select(order.order_id)}
                  >
                    <strong>{order.table_name}</strong>
                    <span>{order.item_count} món · {formatMoney(order.total)}</span>
                    {order.unserved_count > 0 && <span>{order.unserved_count} món chưa xong</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {selectedId ? (
            <BillPanel
              key={selectedId}
              orderId={selectedId}
              onUnauthorized={onUnauthorized}
              onPaid={(invoice) => {
                setPaid(invoice);
                setSelectedId(null);
                reload();
              }}
            />
          ) : paid ? (
            <section className="panel" aria-labelledby="paid-heading">
              <h2 id="paid-heading">Đã thanh toán</h2>
              <InvoiceSheet invoice={paid} />
              <p className="account-caption">Bàn đã chuyển sang trạng thái chờ dọn.</p>
            </section>
          ) : <p className="account-caption">Chọn một bàn để thanh toán.</p>}
        </div>
      )}
    </section>
  );
}

function InvoiceDetail({ invoiceId, onUnauthorized }) {
  const [{ data: invoice, error }] = usePolling(
    (signal) => billingApi(`/invoices/${invoiceId}`, { signal }), 60000, `invoice:${invoiceId}`, onUnauthorized,
  );
  if (error) return <p className="account-error" role="alert">{error}</p>;
  if (!invoice) return <p role="status">Đang tải hóa đơn…</p>;
  return <section className="panel"><InvoiceSheet invoice={invoice} /></section>;
}

function HistoryView({ onUnauthorized }) {
  const [{ data: invoices, error }] = usePolling(
    (signal) => billingApi('/invoices', { signal }), 10000, 'invoices', onUnauthorized,
  );
  const [selectedId, setSelectedId] = useState(null);
  return (
    <section aria-labelledby="history-heading">
      <div className="panel-header">
        <h2 id="history-heading">Hóa đơn đã thanh toán</h2>
        <span className="status">30 hóa đơn gần nhất</span>
      </div>
      {error && <p className="account-error" role="alert">{error}</p>}
      {invoices === null ? <p role="status">Đang tải hóa đơn…</p> : (
        <div className="billing-layout">
          <div>
            {invoices.length === 0 && <p className="account-caption">Chưa có hóa đơn nào.</p>}
            <ul className="bill-orders">
              {invoices.map((invoice) => (
                <li key={invoice.id}>
                  <button
                    type="button" className="bill-order-card"
                    aria-pressed={invoice.id === selectedId}
                    onClick={() => setSelectedId(invoice.id)}
                  >
                    <strong>{invoiceCode(invoice.id)} · {invoice.table_name}</strong>
                    <span>{formatMoney(invoice.total)} · {PAYMENT_METHOD[invoice.payment_method]}</span>
                    <span>{formatDateTime(invoice.paid_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {selectedId
            ? <InvoiceDetail key={selectedId} invoiceId={selectedId} onUnauthorized={onUnauthorized} />
            : <p className="account-caption">Chọn một hóa đơn để xem hoặc in lại.</p>}
        </div>
      )}
    </section>
  );
}

export default function BillingPage({ account, refreshAccount }) {
  const [view, setView] = useState('pay');
  const onUnauthorized = () => void refreshAccount().catch(() => {});

  if (!account.permissions.includes('billing:write')) {
    return (
      <>
        <Link className="back-link" to="/">← Tất cả phân hệ</Link>
        <h1>Thanh toán và hóa đơn</h1>
        <p className="account-error" role="alert">Bạn không có quyền sử dụng phân hệ này.</p>
      </>
    );
  }
  return (
    <>
      <Link className="back-link" to="/">← Tất cả phân hệ</Link>
      <p className="module-code">UC5</p>
      <h1>Thanh toán và hóa đơn</h1>
      <div className="billing-tabs" role="tablist" aria-label="Màn hình">
        <button type="button" role="tab" aria-selected={view === 'pay'} onClick={() => setView('pay')}>
          Thu tiền
        </button>
        <button type="button" role="tab" aria-selected={view === 'history'} onClick={() => setView('history')}>
          Hóa đơn đã thu
        </button>
      </div>
      <div className="panel">
        {view === 'pay' ? <PayView onUnauthorized={onUnauthorized} /> : <HistoryView onUnauthorized={onUnauthorized} />}
      </div>
    </>
  );
}
