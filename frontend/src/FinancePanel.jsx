import { useEffect, useState } from 'react';
import {
  DEFAULT_FINANCE_FILTERS,
  WORK_SHIFTS,
  getFinanceReport,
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
  const num = Number(value ?? 0);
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
    .map((line) => `${line.so_luong}× ${line.item?.name ?? 'Món'}`)
    .join(', ');
}

export default function FinancePanel() {
  const [formFilters, setFormFilters] = useState(DEFAULT_FINANCE_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(DEFAULT_FINANCE_FILTERS);
  const [state, setState] = useState({ status: 'loading', data: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) => ({ ...prev, status: 'loading', error: null }));

    getFinanceReport(appliedFilters, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', data, error: null });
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
  }, [appliedFilters]);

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

  const report = state.data;
  const loading = state.status === 'loading';
  const profit = Number(report?.loi_nhuan ?? 0);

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
      </div>

      <form className="finance-filters" onSubmit={handleSubmit}>
        <label className="field">
          <span>Từ ngày</span>
          <input
            type="date"
            name="ngay_bat_dau"
            value={formFilters.ngay_bat_dau}
            onChange={handleChange}
            required
          />
        </label>

        <label className="field">
          <span>Đến ngày</span>
          <input
            type="date"
            name="ngay_ket_thuc"
            value={formFilters.ngay_ket_thuc}
            onChange={handleChange}
            required
          />
        </label>

        <label className="field">
          <span>Ca làm</span>
          <select name="ca_lam" value={formFilters.ca_lam} onChange={handleChange}>
            {WORK_SHIFTS.map((shift) => (
              <option key={shift.value} value={shift.value}>
                {shift.label}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Số khách tối thiểu</span>
          <input
            type="number"
            name="so_khach_min"
            min="0"
            value={formFilters.so_khach_min}
            onChange={handleChange}
          />
        </label>

        <label className="field">
          <span>Số khách tối đa</span>
          <input
            type="number"
            name="so_khach_max"
            min="0"
            placeholder="Không giới hạn"
            value={formFilters.so_khach_max}
            onChange={handleChange}
          />
        </label>

        <label className="field">
          <span>Giá hóa đơn tối thiểu (₫)</span>
          <input
            type="number"
            name="gia_hoa_don_min"
            min="0"
            step="1000"
            value={formFilters.gia_hoa_don_min}
            onChange={handleChange}
          />
        </label>

        <label className="field">
          <span>Giá hóa đơn tối đa (₫)</span>
          <input
            type="number"
            name="gia_hoa_don_max"
            min="0"
            step="1000"
            placeholder="Không giới hạn"
            value={formFilters.gia_hoa_don_max}
            onChange={handleChange}
          />
        </label>

        <div className="finance-actions">
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? 'Đang tải…' : 'Xem báo cáo'}
          </button>
          <button type="button" onClick={handleReset} disabled={loading}>
            Đặt lại
          </button>
        </div>
      </form>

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
          <div className="finance-kpis">
            <article className="kpi-card">
              <span className="kpi-label">Doanh thu</span>
              <strong className="kpi-value">{formatCurrency(report.doanh_thu)}</strong>
            </article>

            <article className="kpi-card">
              <span className="kpi-label">Chi phí</span>
              <strong className="kpi-value">{formatCurrency(report.chi_phi)}</strong>
            </article>

            <article className="kpi-card">
              <span className="kpi-label">Lợi nhuận</span>
              <strong className={`kpi-value ${profit >= 0 ? 'kpi-value--positive' : 'kpi-value--negative'}`}>
                {formatCurrency(report.loi_nhuan)}
              </strong>
            </article>

            <article className="kpi-card">
              <span className="kpi-label">Tổng hóa đơn</span>
              <strong className="kpi-value">{report.tong_hoa_don}</strong>
            </article>

            <article className="kpi-card kpi-card--wide">
              <span className="kpi-label">Món bán chạy nhất</span>
              <strong className="kpi-value">
                {report.lua_chon_nhieu_nhat || 'Chưa có dữ liệu'}
              </strong>
            </article>
          </div>

          <div className="finance-invoices">
            <h3 className="finance-section-title">Chi tiết từng hóa đơn</h3>
            {Array.isArray(report.hoa_don) && report.hoa_don.length > 0 ? (
              <div className="table-scroll">
                <table className="finance-table">
                  <thead>
                    <tr>
                      <th>Mã HĐ</th>
                      <th>Thời gian</th>
                      <th>Ca làm</th>
                      <th className="num">Khách</th>
                      <th>Món đã gọi</th>
                      <th className="num">Doanh thu</th>
                      <th className="num">Chi phí</th>
                      <th className="num">Lợi nhuận</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.hoa_don.map((invoice) => {
                      const invoiceProfit = Number(invoice.loi_nhuan ?? 0);
                      return (
                        <tr key={invoice.id}>
                          <td className="invoice-id">#{invoice.id}</td>
                          <td>{formatDateTime(invoice.thoi_gian_tt)}</td>
                          <td>{shiftLabelByValue[invoice.ca_lam] ?? invoice.ca_lam}</td>
                          <td className="num">{invoice.so_khach}</td>
                          <td>{formatOrderLines(invoice.dong_hoa_don)}</td>
                          <td className="num">{formatCurrency(invoice.doanh_thu)}</td>
                          <td className="num">{formatCurrency(invoice.chi_phi)}</td>
                          <td
                            className={`num ${
                              invoiceProfit >= 0 ? 'kpi-value--positive' : 'kpi-value--negative'
                            }`}
                          >
                            {formatCurrency(invoice.loi_nhuan)}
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
    </section>
  );
}
