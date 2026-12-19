import { useState } from 'react';
import { displayError, formatRoles, staffApi } from './api.js';

export default function ShiftAssignModal({
  defaultDate,
  employees,
  onClose,
  onSuccess,
  onUnauthorized,
}) {
  const [workDate, setWorkDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('12:00');
  const [selectedIds, setSelectedIds] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function toggleEmployee(id) {
    setSelectedIds((prev) => (
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    ));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (!workDate || !startTime || !endTime) {
      setError('Phân công không thành công: Vui lòng chọn đầy đủ ngày và giờ.');
      return;
    }
    if (endTime <= startTime) {
      setError('Phân công không thành công: Giờ kết thúc phải sau giờ bắt đầu.');
      return;
    }
    if (selectedIds.length === 0) {
      setError('Phân công không thành công: Vui lòng chọn ít nhất một nhân viên.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await staffApi('/shifts', {
        method: 'POST',
        body: {
          work_date: workDate,
          start_time: startTime,
          end_time: endTime,
          account_ids: selectedIds,
        },
      });
      onSuccess(result.message || 'Phân công thành công', workDate);
    } catch (failure) {
      if (failure.status === 401) {
        onUnauthorized?.();
        return;
      }
      setError(displayError(failure));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="staff-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assign-shift-title"
    >
      <div className="staff-modal">
        <div className="staff-modal-header">
          <h2 id="assign-shift-title">Phân công ca làm</h2>
          <button
            type="button"
            className="staff-modal-close"
            onClick={onClose}
            disabled={submitting}
            aria-label="Đóng"
          >
            ×
          </button>
        </div>

        <form className="staff-form" onSubmit={handleSubmit}>
          <fieldset disabled={submitting}>
            <label>
              Ngày làm việc
              <input
                type="date"
                value={workDate}
                onChange={(event) => setWorkDate(event.target.value)}
                required
              />
            </label>

            <div className="staff-time-grid">
              <label>
                Giờ bắt đầu
                <input
                  type="time"
                  value={startTime}
                  onChange={(event) => setStartTime(event.target.value)}
                  required
                />
              </label>
              <label>
                Giờ kết thúc
                <input
                  type="time"
                  value={endTime}
                  onChange={(event) => setEndTime(event.target.value)}
                  required
                />
              </label>
            </div>

            <div className="staff-picker">
              <span className="staff-picker-label">
                Chọn nhân viên ({selectedIds.length} đã chọn)
              </span>
              {employees.length === 0 ? (
                <p className="staff-empty-note">
                  Chưa có tài khoản nhân viên đang hoạt động. Hãy tạo tại mục Tài khoản (UC7).
                </p>
              ) : (
                <ul className="staff-employee-list">
                  {employees.map((employee) => {
                    const checked = selectedIds.includes(employee.id);
                    return (
                      <li key={employee.id}>
                        <label className={`staff-employee-option ${checked ? 'staff-employee-option--checked' : ''}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleEmployee(employee.id)}
                          />
                          <span className="staff-employee-info">
                            <strong>{employee.username}</strong>
                            <small>{formatRoles(employee.roles)} · {employee.email}</small>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {error && (
              <p className="account-error staff-modal-error" role="alert">{error}</p>
            )}

            <div className="staff-modal-actions">
              <button type="button" onClick={onClose}>Hủy</button>
              <button
                type="submit"
                className="account-primary"
                disabled={employees.length === 0}
              >
                {submitting ? 'Đang lưu…' : 'Lưu thay đổi'}
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </div>
  );
}
