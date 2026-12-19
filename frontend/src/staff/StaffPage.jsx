import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ShiftAssignModal from './ShiftAssignModal.jsx';
import ShiftCalendarBoard from './ShiftCalendarBoard.jsx';
import {
  displayError,
  formatDateTime,
  formatRangeLabel,
  formatTime,
  getViewRange,
  shiftAnchorDate,
  staffApi,
  todayLocal,
} from './api.js';
import './staff.css';

export default function StaffPage({ account, refreshAccount }) {
  const canManage = account.permissions.includes('staff:manage');
  const canRead = account.permissions.includes('staff:read');

  const [tab, setTab] = useState('schedule');
  const [viewMode, setViewMode] = useState('week');
  const [selectedDate, setSelectedDate] = useState(todayLocal);
  const [shifts, setShifts] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loadingShifts, setLoadingShifts] = useState(false);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [pendingId, setPendingId] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const handleUnauthorized = useCallback(() => {
    void refreshAccount?.().catch(() => {});
  }, [refreshAccount]);

  const loadShifts = useCallback(async (dateValue, modeValue, signal) => {
    if (!canRead) return;
    setLoadingShifts(true);
    try {
      const { start, end } = getViewRange(dateValue, modeValue);
      const query = start === end
        ? `date=${encodeURIComponent(start)}`
        : `start_date=${encodeURIComponent(start)}&end_date=${encodeURIComponent(end)}`;
      const data = await staffApi(`/shifts?${query}`, { signal });
      if (!signal?.aborted) {
        setShifts(data);
        setError('');
      }
    } catch (failure) {
      if (signal?.aborted) return;
      if (failure.status === 401) {
        handleUnauthorized();
        return;
      }
      setError(displayError(failure));
    } finally {
      if (!signal?.aborted) setLoadingShifts(false);
    }
  }, [canRead, handleUnauthorized]);

  const loadEmployees = useCallback(async (signal) => {
    if (!canManage) return;
    try {
      const data = await staffApi('/employees', { signal });
      if (!signal?.aborted) setEmployees(data);
    } catch (failure) {
      if (signal?.aborted) return;
      if (failure.status === 401) handleUnauthorized();
    }
  }, [canManage, handleUnauthorized]);

  const loadNotifications = useCallback(async (signal) => {
    if (!canRead) return;
    setLoadingNotifications(true);
    try {
      const data = await staffApi('/notifications', { signal });
      if (!signal?.aborted) setNotifications(data);
    } catch (failure) {
      if (signal?.aborted) return;
      if (failure.status === 401) {
        handleUnauthorized();
        return;
      }
      setError(displayError(failure));
    } finally {
      if (!signal?.aborted) setLoadingNotifications(false);
    }
  }, [canRead, handleUnauthorized]);

  useEffect(() => {
    const controller = new AbortController();
    void loadShifts(selectedDate, viewMode, controller.signal);
    return () => controller.abort();
  }, [loadShifts, selectedDate, viewMode]);

  useEffect(() => {
    const controller = new AbortController();
    void loadEmployees(controller.signal);
    void loadNotifications(controller.signal);
    return () => controller.abort();
  }, [loadEmployees, loadNotifications]);

  async function handleCancelShift(shift) {
    if (!window.confirm(
      `Hủy ca ${formatTime(shift.start_time)}–${formatTime(shift.end_time)} của ${shift.username}?`,
    )) {
      return;
    }
    setPendingId(shift.id);
    setFeedback('');
    setError('');
    try {
      await staffApi(`/shifts/${shift.id}`, { method: 'DELETE' });
      setFeedback('Đã hủy ca làm.');
      await loadShifts(selectedDate, viewMode);
    } catch (failure) {
      if (failure.status === 401) {
        handleUnauthorized();
        return;
      }
      setError(displayError(failure));
    } finally {
      setPendingId(null);
    }
  }

  async function handleMarkRead(notification) {
    setPendingId(notification.id);
    setError('');
    try {
      const updated = await staffApi(`/notifications/${notification.id}/read`, { method: 'PATCH' });
      setNotifications((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    } catch (failure) {
      if (failure.status === 401) {
        handleUnauthorized();
        return;
      }
      setError(displayError(failure));
    } finally {
      setPendingId(null);
    }
  }

  function handleAssigned(message, assignedDate) {
    setShowAssignModal(false);
    setFeedback(message);
    setError('');
    if (assignedDate === selectedDate) {
      void loadShifts(assignedDate, viewMode);
    } else {
      setSelectedDate(assignedDate);
    }
    void loadNotifications();
  }

  const unreadCount = notifications.filter(
    (item) => item.account_id === account.id && !item.is_read,
  ).length;

  return (
    <>
      <Link className="back-link" to="/">← Tất cả phân hệ</Link>
      <p className="module-code">UC3</p>
      <h1>Nhân viên và ca làm</h1>
      <p className="module-summary">
        {canManage
          ? 'Xem lịch phân công theo ngày, phân ca cho nhân viên và theo dõi thông báo đã gửi.'
          : 'Xem lịch làm việc của bạn theo ngày và các thông báo phân ca mới.'}
      </p>

      {!canRead ? (
        <section className="panel">
          <p role="alert">Tài khoản của bạn không có quyền truy cập phân hệ nhân viên và ca làm.</p>
        </section>
      ) : (
        <>
          <div className="staff-tabs" role="tablist" aria-label="Chức năng nhân viên và ca làm">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'schedule'}
              className={`staff-tab ${tab === 'schedule' ? 'staff-tab--active' : ''}`}
              onClick={() => setTab('schedule')}
            >
              {canManage ? 'Lịch phân công' : 'Lịch làm việc của tôi'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'notifications'}
              className={`staff-tab ${tab === 'notifications' ? 'staff-tab--active' : ''}`}
              onClick={() => {
                setTab('notifications');
                void loadNotifications();
              }}
            >
              Thông báo
              {unreadCount > 0 && <span className="staff-badge">{unreadCount}</span>}
            </button>
          </div>

          {feedback && <p className="staff-feedback" role="status">{feedback}</p>}
          {error && <p className="account-error staff-alert" role="alert">{error}</p>}

          {tab === 'schedule' ? (
            <section className="panel staff-panel" aria-labelledby="schedule-heading">
              <div className="panel-header staff-panel-header">
                <div>
                  <h2 id="schedule-heading">
                    {canManage ? 'Bảng lịch phân công' : 'Bảng lịch làm việc của tôi'}
                  </h2>
                </div>
                <div className="staff-toolbar">
                  <div className="staff-mode-switch" role="group" aria-label="Chế độ xem lịch">
                    {[
                      ['day', 'Theo ngày'],
                      ['week', 'Theo tuần'],
                      ['month', 'Theo tháng'],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={viewMode === value}
                        className={`staff-mode-btn ${viewMode === value ? 'staff-mode-btn--active' : ''}`}
                        onClick={() => {
                          setViewMode(value);
                          setFeedback('');
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      className="account-primary"
                      onClick={() => {
                        setFeedback('');
                        setError('');
                        setShowAssignModal(true);
                      }}
                    >
                      Phân công ca làm
                    </button>
                  )}
                </div>
              </div>

              <div className="staff-nav-bar">
                <div className="staff-nav-controls">
                  <button
                    type="button"
                    className="staff-nav-btn"
                    onClick={() => setSelectedDate((prev) => shiftAnchorDate(prev, viewMode, -1))}
                    aria-label="Khoảng thời gian trước"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="staff-nav-today"
                    onClick={() => setSelectedDate(todayLocal())}
                  >
                    Hôm nay
                  </button>
                  <button
                    type="button"
                    className="staff-nav-btn"
                    onClick={() => setSelectedDate((prev) => shiftAnchorDate(prev, viewMode, 1))}
                    aria-label="Khoảng thời gian sau"
                  >
                    ›
                  </button>
                  <strong className="staff-range-label">
                    {formatRangeLabel(selectedDate, viewMode)}
                  </strong>
                </div>

                <label className="staff-date-picker">
                  Đi đến ngày
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(event) => {
                      if (event.target.value) {
                        setSelectedDate(event.target.value);
                        setFeedback('');
                      }
                    }}
                  />
                </label>
              </div>

              {loadingShifts ? (
                <p role="status">Đang tải lịch ca làm…</p>
              ) : (
                <ShiftCalendarBoard
                  viewMode={viewMode}
                  selectedDate={selectedDate}
                  shifts={shifts}
                  canManage={canManage}
                  pendingId={pendingId}
                  onSelectDate={setSelectedDate}
                  onOpenDay={(iso) => {
                    setSelectedDate(iso);
                    setViewMode('day');
                  }}
                  onCancelShift={(shift) => void handleCancelShift(shift)}
                />
              )}
            </section>
          ) : (
            <section className="panel staff-panel" aria-labelledby="notifications-heading">
              <div className="panel-header staff-panel-header">
                <h2 id="notifications-heading">
                  {canManage ? 'Thông báo đã gửi' : 'Thông báo của tôi'}
                </h2>
                <span className="status">{notifications.length} thông báo</span>
              </div>

              {loadingNotifications ? (
                <p role="status">Đang tải thông báo…</p>
              ) : notifications.length === 0 ? (
                <p className="staff-empty-note">Chưa có thông báo phân ca nào.</p>
              ) : (
                <ul className="staff-notification-list">
                  {notifications.map((item) => {
                    const isMine = item.account_id === account.id;
                    return (
                      <li
                        key={item.id}
                        className={`staff-notification-item ${!item.is_read ? 'staff-notification-item--unread' : ''}`}
                      >
                        <div className="staff-notification-body">
                          <div className="staff-notification-head">
                            <strong>{item.title}</strong>
                            <span className="staff-notification-meta">
                              {canManage ? `Gửi đến: ${item.username} · ` : ''}
                              {formatDateTime(item.created_at)}
                            </span>
                          </div>
                          <p>{item.message}</p>
                        </div>
                        <div className="staff-notification-actions">
                          {item.is_read ? (
                            <span className="staff-read-tag">Đã đọc</span>
                          ) : isMine ? (
                            <button
                              type="button"
                              disabled={pendingId === item.id}
                              onClick={() => void handleMarkRead(item)}
                            >
                              Đánh dấu đã đọc
                            </button>
                          ) : (
                            <span className="staff-unread-tag">Chưa đọc</span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </>
      )}

      {showAssignModal && canManage && (
        <ShiftAssignModal
          defaultDate={selectedDate}
          employees={employees}
          onClose={() => setShowAssignModal(false)}
          onSuccess={handleAssigned}
          onUnauthorized={handleUnauthorized}
        />
      )}
    </>
  );
}
