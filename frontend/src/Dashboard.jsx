import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Armchair, Banknote, ClipboardList, RefreshCw, Utensils, UsersRound } from 'lucide-react';
import { accountApi } from './accountApi.js';
import HealthPanel from './HealthPanel.jsx';
import { canAccess, dateInVietnam, navigation } from './navigation.js';
import { formatMoney } from './orders/api.js';

const tableStatuses = [
  { code: 'available', label: 'Bàn trống', tone: 'green' },
  { code: 'occupied', label: 'Đang phục vụ', tone: 'orange' },
  { code: 'reserved', label: 'Đã đặt trước', tone: 'blue' },
  { code: 'needs_cleaning', label: 'Chờ dọn', tone: 'gray' },
];

function Metric({ icon: Icon, label, value, description, tone, path, failed }) {
  return (
    <Link className="dashboard-metric" to={path}>
      <span className={`dashboard-icon tone-${tone}`}><Icon size={22} aria-hidden="true" /></span>
      <span className="metric-label">{label}</span>
      <strong>{value ?? '—'}</strong>
      <span className="metric-description">{failed ? 'Chưa tải được dữ liệu' : description}</span>
      <ArrowRight className="metric-arrow" size={18} aria-hidden="true" />
    </Link>
  );
}

function TableOverview({ tables, error }) {
  const counts = tableStatuses.map((status) => ({ ...status, count: tables?.filter((table) => table.status === status.code).length ?? 0 }));
  const total = tables?.length ?? 0;
  return (
    <section className="panel dashboard-tables" aria-labelledby="dashboard-tables-title">
      <div className="dashboard-panel-heading">
        <div><h2 id="dashboard-tables-title">Tình trạng bàn ăn</h2><p>Theo dõi khu vực phục vụ hiện tại.</p></div>
        <Link className="dashboard-link" to="/modules/orders">Sơ đồ bàn <ArrowRight size={16} /></Link>
      </div>
      {error ? <p className="account-error" role="alert">{error}</p> : tables === undefined ? <p role="status">Đang tải sơ đồ bàn…</p> : (
        <>
          <div className="table-distribution" aria-label={`${total} bàn ăn`}>
            {counts.map(({ code, count, tone }) => count > 0 && <span key={code} className={`distribution-${tone}`} style={{ flexGrow: count }} />)}
          </div>
          <div className="table-status-grid">
            {counts.map(({ code, label, count, tone }) => (
              <div className={`table-status tone-${tone}`} key={code}>
                <span className="table-status-title"><i aria-hidden="true" />{label}</span>
                <strong>{count}</strong>
              </div>
            ))}
          </div>
          <div className="dashboard-table-footer">
            <span><strong>{total}</strong> bàn trong hệ thống</span>
            {total === 0 && <Link className="dashboard-link" to="/modules/orders">Thiết lập bàn ăn <ArrowRight size={15} /></Link>}
          </div>
        </>
      )}
    </section>
  );
}

function AttentionTables({ tables, error }) {
  const active = tables?.filter((table) => table.status !== 'available');
  return (
    <section className="panel dashboard-attention" aria-labelledby="dashboard-attention-title">
      <div className="dashboard-panel-heading">
        <div><h2 id="dashboard-attention-title">Bàn cần chú ý</h2><p>Đang phục vụ, đặt trước hoặc chờ dọn.</p></div>
      </div>
      {error ? <p className="account-error" role="alert">{error}</p> : active === undefined ? <p role="status">Đang tải bàn ăn…</p> : (
        active.length === 0 ? (
          <div className="attention-empty"><Armchair size={25} aria-hidden="true" /><span>Hiện chưa có bàn cần xử lý.</span></div>
        ) : (
          <ul className="attention-list">
            {active.slice(0, 4).map((table) => {
              const status = tableStatuses.find((entry) => entry.code === table.status);
              const hasLate = table.late_count > 0;
              const hasReady = !hasLate && table.ready_count > 0;
              return (
                <li key={table.id}>
                  <span className={`attention-icon tone-${status.tone}`}><Armchair size={19} aria-hidden="true" /></span>
                  <span className="attention-table-name"><strong>{table.name}</strong><small>{status.label}</small></span>
                  {hasLate && <span className="attention-late">{table.late_count} món chậm</span>}
                  {hasReady && <span className="attention-ready">{table.ready_count} món sẵn sàng</span>}
                  {!hasLate && !hasReady && table.status === 'occupied' && <strong className="attention-total">{formatMoney(table.order_total)}</strong>}
                </li>
              );
            })}
          </ul>
        )
      )}
      {active?.length > 0 && <Link className="dashboard-link attention-all" to="/modules/orders">Xem tất cả {active.length} bàn <ArrowRight size={16} /></Link>}
    </section>
  );
}

function Operations({ items }) {
  return (
    <section className="panel dashboard-operations" aria-labelledby="dashboard-operations-title">
      <div className="dashboard-panel-heading">
        <div><h2 id="dashboard-operations-title">Phân hệ quản lý</h2><p>Truy cập nhanh các chức năng của bạn.</p></div>
      </div>
      <div className="operation-grid">
        {items.map(({ slug, path, icon: Icon, label, description }) => (
          <Link className="operation-link" to={path} key={slug}>
            <span className="operation-icon"><Icon size={21} aria-hidden="true" /></span>
            <span><strong>{label}</strong><small>{description}</small></span>
            <ArrowRight className="operation-arrow" size={17} aria-hidden="true" />
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function Dashboard({ account, refreshAccount }) {
  const [data, setData] = useState({});
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const day = dateInVietnam();
  const accessible = navigation.filter((item) => item.slug !== 'overview' && canAccess(account, item));
  const canOrders = account.permissions.includes('orders:write');
  const canFinance = account.permissions.includes('finance:read');
  const canBilling = account.permissions.includes('billing:write');
  const canStaff = account.permissions.includes('staff:read');
  const canMenu = account.permissions.includes('menu:read');

  useEffect(() => {
    const controller = new AbortController();
    const sources = {
      ...(canOrders && { tables: '/orders/tables' }),
      ...(canFinance && { finance: `/finance/overview?day=${day}` }),
      ...(canBilling && !canFinance && { billing: '/billing/orders' }),
      ...(canStaff && { shifts: `/staff/shifts?date=${day}` }),
      ...(canMenu && { menu: '/menu' }),
    };
    Promise.all(Object.entries(sources).map(async ([key, path]) => {
      try {
        const result = await accountApi(path, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) });
        if (!controller.signal.aborted) setData((previous) => ({ ...previous, [key]: result }));
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (failure.status === 401) void refreshAccount().catch(() => {});
        setErrors((previous) => ({ ...previous, [key]: 'Chưa tải được dữ liệu. Hãy thử làm mới.' }));
      }
    })).then(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [canOrders, canFinance, canBilling, canStaff, canMenu, day, revision, refreshAccount]);

  function reload() {
    setErrors({});
    setLoading(true);
    setRevision((value) => value + 1);
  }

  const occupied = data.tables?.filter((table) => table.status === 'occupied').length;
  const availableItems = data.menu?.items.filter((item) => item.status === 'available').length;

  return (
    <>
      <div className="dashboard-heading">
        <div><h1>Tổng quan nhà hàng</h1><p>Xin chào, {account.username}. Nắm bắt tình hình phục vụ và vận hành hôm nay.</p></div>
        <button type="button" className="dashboard-refresh" onClick={reload} disabled={loading}><RefreshCw size={17} aria-hidden="true" />{loading ? 'Đang cập nhật…' : 'Làm mới'}</button>
      </div>
      <div className="dashboard-metrics">
        {canFinance && <Metric icon={Banknote} label="Doanh thu hôm nay" value={data.finance && formatMoney(data.finance.revenue)} description={data.finance ? `${data.finance.total_invoices} hóa đơn đã thanh toán` : 'Hóa đơn đã thanh toán'} tone="green" path="/modules/finance" failed={errors.finance} />}
        {canBilling && !canFinance && <Metric icon={ClipboardList} label="Đơn chờ thanh toán" value={data.billing?.length} description="Đơn hàng đang mở" tone="green" path="/modules/billing" failed={errors.billing} />}
        {canOrders && <Metric icon={Armchair} label="Bàn đang phục vụ" value={occupied} description={data.tables ? `${data.tables.length} bàn trong nhà hàng` : 'Tổng số bàn ăn'} tone="orange" path="/modules/orders" failed={errors.tables} />}
        {canMenu && <Metric icon={Utensils} label="Món đang phục vụ" value={availableItems} description={data.menu ? `${data.menu.items.length} món trong thực đơn` : 'Thực đơn nhà hàng'} tone="blue" path="/modules/menu" failed={errors.menu} />}
        {canStaff && <Metric icon={UsersRound} label="Ca làm hôm nay" value={data.shifts?.length} description={account.permissions.includes('staff:manage') ? 'Lịch phân công nhân viên' : 'Lịch làm việc của bạn'} tone="purple" path="/modules/staff" failed={errors.shifts} />}
      </div>
      {canOrders && <div className="dashboard-main-grid">
        <TableOverview tables={data.tables} error={errors.tables} />
        <AttentionTables tables={data.tables} error={errors.tables} />
      </div>}
      <Operations items={accessible} />
      <details className="dashboard-health"><summary>Trạng thái hệ thống</summary><HealthPanel /></details>
    </>
  );
}
