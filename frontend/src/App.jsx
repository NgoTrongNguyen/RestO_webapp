import { useEffect, useState } from 'react';
import { getHealth } from './health.js';

const statusLabels = {
  checking: 'Đang kiểm tra',
  ok: 'Đã kết nối',
  unavailable: 'Mất kết nối',
  unknown: 'Chưa xác định',
};

function ServiceStatus({ name, status }) {
  return (
    <div className="service">
      <dt>{name}</dt>
      <dd className={`status status--${status}`}>{statusLabels[status]}</dd>
    </div>
  );
}

export default function App() {
  const [health, setHealth] = useState({ api: 'checking', database: 'checking' });
  const checking = health.api === 'checking';

  async function checkConnection() {
    setHealth({ api: 'checking', database: 'checking' });
    try {
      setHealth(await getHealth());
    } catch {
      setHealth({ api: 'unavailable', database: 'unknown' });
    }
  }

  useEffect(() => {
    void checkConnection();
  }, []);

  return (
    <>
      <header className="header">
        <div className="bar">
          <span className="brand">RestO</span>
          <a className="docs" href="/api/docs">Tài liệu API</a>
        </div>
      </header>
      <main className="workspace">
        <h1>Quản lý nhà hàng</h1>
        <section className="panel" aria-labelledby="connection-heading">
          <div className="panel-header">
            <h2 id="connection-heading">Trạng thái kết nối</h2>
            <button type="button" onClick={checkConnection} disabled={checking}>
              Kiểm tra lại
            </button>
          </div>
          <dl aria-live="polite">
            <ServiceStatus name="FastAPI" status={health.api} />
            <ServiceStatus name="PostgreSQL" status={health.database} />
          </dl>
        </section>
      </main>
    </>
  );
}
