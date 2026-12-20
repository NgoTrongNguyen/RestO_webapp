import { useEffect, useState } from 'react';
import {
  DEFAULT_FINANCE_FILTERS,
  WORK_SHIFTS,
  exportFinanceExcel,
  getFinanceReport,
  getFinanceReportHistory,
} from './finance.js';

const currencyFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

const dateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

const shiftLabelByValue = Object.fromEntries(
  WORK_SHIFTS.map((shift) => [shift.value, shift.label]),
);

function formatCurrency(value) {
  if (value == null) return 'Chưa có dữ liệu';
  const num = Number(value);
  if (Number.isNaN(num)) return '0 ₫';
  return currencyFormatter.format(num);
}

function formatDateTime(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return dateTimeFormatter.format(parsed);
}

function formatOrderLines(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return '—';
  return lines
    .map((line) => `${line.quantity}× ${line.item?.name ?? 'Món'}`)
    .join(', ');
}

export default function FinancePanel({ account }) {
  const canReadFinance = !account || account.permissions?.includes('finance:read');
  const [formFilters, setFormFilters] = useState(DEFAULT_FINANCE_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(DEFAULT_FINANCE_FILTERS);
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const [history, setHistory] = useState([]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  useEffect(() => {
    if (!canReadFinance) return undefined;
    const controller = new AbortController();
    setState((prev) => ({ ...prev, status: 'loading', error: null }));

    getFinanceReport(appliedFilters, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', data, error: null });
          getFinanceReportHistory(10, controller.signal).then(
            (items) => {
              if (!controller.signal.aborted && Array.isArray(items)) {
                setHistory(items);
              }
            },
            () => {},
          );
        }
      },
      (err) => {
        if (!controller.signal.aborted) {
          setState({
            status: 'error',
            data: null,
            error: err?.message || 'Không thể tải báo cáo tài chính.',
          });
        }
      },
    );

    return () => controller.abort();
  }, [appliedFilters, canReadFinance]);

  if (!canReadFinance) {
    return (
      <section className="panel finance-panel" aria-labelledby="finance-heading">
        <div className="panel-header">
          <h2 id="finance-heading">Báo cáo tài chính</h2>
        </div>
        <p className="finance-error" role="alert">
          Bạn không có quyền truy cập báo cáo tài chính.
        </p>
      </section>
    );
  }

  function handleChange(event) {
    const { name, value } = event.target;
    setFormFilters((prev) => ({ ...prev, [name]: value }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    setAppliedFilters({ ...formFilters });
  }

  function handleReset() {
    setFormFilters(DEFAULT_FINANCE_FILTERS);
    setAppliedFilters(DEFAULT_FINANCE_FILTERS);
  }

  async function handleExportExcel() {
    setExporting(true);
    setExportError('');
    try {
      await exportFinanceExcel(appliedFilters);
    } catch (err) {
      setExportError(err?.message || 'Không thể xuất file Excel.');
    } finally {
      setExporting(false);
    }
  }

  const report = state.data;
  const loading = state.status === 'loading';
  const profit = report?.profit == null ? null : Number(report.profit);

  return (
    <section className="panel finance-panel" aria-labelledby="finance-heading">
      <div className="panel-header">
        <div>
          <h2 id="finance-heading">Báo cáo tài chính</h2>
          <p className="finance-subtitle">
            Tổng hợp doanh thu, chi phí, lợi nhuận và món bán chạy theo bộ lọc.
          </p>
        </div>
        {report?.data_source === 'sample' && (
          <span className="status status--sample">Dữ liệu mẫu</span>
        )}
        {report?.data_source === 'billing' && (
          <span className="status">Dữ liệu hóa đơn (UC5)</span>
        )}
      </div>

      <form className="finance-filters" onSubmit={handleSubmit}>
        <label className="field">
          <span>Từ ngày</span>
          <input
            type="date"
            name="start_date"
            value={formFilters.start_date}
            onChange={handleChange}
            required
          />
        </label>

        <label className="field">
          <span>Đến ngày</span>
          <input
            type="date"
            name="end_date"
            value={formFilters.end_date}
            onChange={handleChange}
            required
          />
        </label>

        <label className="field">
          <span>Ca làm</span>
          <select name="work_shift" value={formFilters.work_shift} onChange={handleChange}>
            {WORK_SHIFTS.map((shift) => (
              <option key={shift.value} value={shift.value}>
                {shift.label}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Số khách ước tính tối thiểu</span>
          <input
            type="number"
            name="min_guests"
            min="0"
            value={formFilters.min_guests}
            onChange={handleChange}
          />
        </label>

        <label className="field">
          <span>Số khách ước tính tối đa</span>
          <input
            type="number"
            name="max_guests"
            min="0"
            placeholder="Không giới hạn"
            value={formFilters.max_guests}
            onChange={handleChange}
          />
        </label>

        <label className="field">
          <span>Giá hóa đơn tối thiểu (₫)</span>
          <input
            type="number"
            name="min_invoice_amount"
            min="0"
            step="1000"
            value={formFilters.min_invoice_amount}
            onChange={handleChange}
          />
        </label>

        <label className="field">
          <span>Giá hóa đơn tối đa (₫)</span>
          <input
            type="number"
            name="max_invoice_amount"
            min="0"
            step="1000"
            placeholder="Không giới hạn"
            value={formFilters.max_invoice_amount}
            onChange={handleChange}
          />
        </label>

        <div className="finance-actions finance-no-print">
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? 'Đang tải…' : 'Xem báo cáo'}
          </button>
          <button type="button" onClick={handleReset} disabled={loading}>
            Đặt lại
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={loading || !report}
          >
            In PDF
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={loading || exporting || !report}
          >
            {exporting ? 'Đang xuất Excel…' : 'Xuất Excel'}
          </button>
        </div>
      </form>

      {exportError && (
        <p className="finance-error finance-no-print" role="alert">
          {exportError}
        </p>
      )}

      {state.status === 'error' && (
        <p className="finance-error" role="alert">
          {state.error}
        </p>
      )}

      {state.status === 'loading' && !report && (
        <p className="finance-loading" role="status">
          Đang tổng hợp dữ liệu báo cáo…
        </p>
      )}

      {report && (
        <div className="finance-results" aria-live="polite">
          {report.data_source === 'billing' && (
            <p className="finance-data-note">Số khách được ước tính theo sức chứa bàn. Chi phí và lợi nhuận sẽ có khi dữ liệu giá vốn được tích hợp.</p>
          )}
          <div className="finance-print-summary">
            <p>
              <strong>Kỳ báo cáo:</strong> {report.filters?.start_date} → {report.filters?.end_date} ·{' '}
              <strong>Ca làm:</strong>{' '}
              {shiftLabelByValue[report.filters?.work_shift] ?? report.filters?.work_shift}
            </p>
            <p>
              <strong>Số khách ước tính:</strong> {report.filters?.min_guests ?? 0} –{' '}
              {report.filters?.max_guests ?? 'Không giới hạn'} ·{' '}
              <strong>Giá hóa đơn:</strong> {formatCurrency(report.filters?.min_invoice_amount ?? 0)} –{' '}
              {report.filters?.max_invoice_amount != null
                ? formatCurrency(report.filters.max_invoice_amount)
                : 'Không giới hạn'}
            </p>
            <p>
              <strong>Thời điểm in:</strong> {formatDateTime(new Date().toISOString())}
            </p>
          </div>
          <div className="finance-kpis">
            <article className="kpi-card">
              <span className="kpi-label">Doanh thu</span>
              <strong className="kpi-value">{formatCurrency(report.revenue)}</strong>
            </article>

            <article className="kpi-card">
              <span className="kpi-label">Chi phí</span>
              <strong className="kpi-value">{formatCurrency(report.cost)}</strong>
            </article>

            <article className="kpi-card">
              <span className="kpi-label">Lợi nhuận</span>
              <strong className={`kpi-value ${profit == null ? '' : profit >= 0 ? 'kpi-value--positive' : 'kpi-value--negative'}`}>
                {formatCurrency(report.profit)}
              </strong>
            </article>

            <article className="kpi-card">
              <span className="kpi-label">Tổng hóa đơn</span>
              <strong className="kpi-value">{report.total_invoices}</strong>
            </article>

            <article className="kpi-card kpi-card--wide">
              <span className="kpi-label">Món bán chạy nhất</span>
              <strong className="kpi-value">
                {report.best_selling_item || 'Chưa có dữ liệu'}
              </strong>
            </article>
          </div>

          <div className="finance-invoices">
            <h3 className="finance-section-title">Chi tiết từng hóa đơn</h3>
            {Array.isArray(report.invoices) && report.invoices.length > 0 ? (
              <div className="table-scroll">
                <table className="finance-table">
                  <thead>
                    <tr>
                      <th>Mã HĐ</th>
                      <th>Thời gian</th>
                      <th>Ca làm</th>
                      <th className="num">Khách ước tính</th>
                      <th>Món đã gọi</th>
                      <th className="num">Doanh thu</th>
                      <th className="num">Chi phí</th>
                      <th className="num">Lợi nhuận</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.invoices.map((invoice) => {
                      const invoiceProfit = invoice.profit == null ? null : Number(invoice.profit);
                      return (
                        <tr key={invoice.id}>
                          <td className="invoice-id">#{invoice.id}</td>
                          <td>{formatDateTime(invoice.paid_at)}</td>
                          <td>{shiftLabelByValue[invoice.work_shift] ?? invoice.work_shift}</td>
                          <td className="num">{invoice.guest_count}</td>
                          <td>{formatOrderLines(invoice.lines)}</td>
                          <td className="num">{formatCurrency(invoice.revenue)}</td>
                          <td className="num">{formatCurrency(invoice.cost)}</td>
                          <td
                            className={`num ${
                              invoiceProfit == null ? '' : invoiceProfit >= 0 ? 'kpi-value--positive' : 'kpi-value--negative'
                            }`}
                          >
                            {formatCurrency(invoice.profit)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="finance-empty">Không có hóa đơn nào khớp với bộ lọc.</p>
            )}
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="finance-invoices finance-no-print">
          <h3 className="finance-section-title">Lịch sử xem báo cáo gần đây</h3>
          <div className="table-scroll">
            <table className="finance-table">
              <thead>
                <tr>
                  <th>Thời điểm xem</th>
                  <th>Người xem</th>
                  <th>Khoảng ngày</th>
                  <th>Ca làm</th>
                  <th>Nguồn dữ liệu</th>
                  <th className="num">Hóa đơn</th>
                  <th className="num">Doanh thu</th>
                  <th className="num">Lợi nhuận</th>
                </tr>
              </thead>
              <tbody>
                {history.map((entry) => {
                  const entryProfit = entry.profit == null ? null : Number(entry.profit);
                  return (
                    <tr key={entry.id}>
                      <td>{formatDateTime(entry.viewed_at)}</td>
                      <td>{entry.viewed_by_username || '—'}</td>
                      <td>
                        {entry.start_date} → {entry.end_date}
                      </td>
                      <td>{shiftLabelByValue[entry.work_shift] ?? entry.work_shift}</td>
                      <td>{entry.data_source === 'sample' ? 'Dữ liệu mẫu' : 'Hóa đơn'}</td>
                      <td className="num">{entry.total_invoices}</td>
                      <td className="num">{formatCurrency(entry.revenue)}</td>
                      <td
                        className={`num ${
                          entryProfit == null ? '' : entryProfit >= 0 ? 'kpi-value--positive' : 'kpi-value--negative'
                        }`}
                      >
                        {formatCurrency(entry.profit)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
