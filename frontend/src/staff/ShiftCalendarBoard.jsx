import {
  formatRoles,
  formatShortDate,
  formatTime,
  getMonthGridDates,
  getWeekDates,
  todayLocal,
  WEEKDAY_SHORT,
} from './api.js';

export default function ShiftCalendarBoard({
  viewMode,
  selectedDate,
  shifts,
  canManage,
  pendingId,
  onSelectDate,
  onOpenDay,
  onCancelShift,
}) {
  const today = todayLocal();

  const shiftsByDate = new Map();
  for (const shift of shifts) {
    const list = shiftsByDate.get(shift.work_date) || [];
    list.push(shift);
    shiftsByDate.set(shift.work_date, list);
  }

  if (viewMode === 'day') {
    if (shifts.length === 0) {
      return (
        <p className="staff-empty-note">
          Chưa có ca làm nào được phân công trong ngày này.
        </p>
      );
    }

    return (
      <div className="staff-table-wrap">
        <table className="staff-day-table">
          <thead>
            <tr>
              <th>Khung giờ</th>
              <th>Nhân viên</th>
              <th>Vai trò</th>
              {canManage && <th className="staff-col-actions">Thao tác</th>}
            </tr>
          </thead>
          <tbody>
            {shifts.map((shift) => (
              <tr key={shift.id}>
                <td>
                  <span className="staff-shift-time">
                    {formatTime(shift.start_time)} – {formatTime(shift.end_time)}
                  </span>
                </td>
                <td>
                  <strong>{shift.username}</strong>
                </td>
                <td>{formatRoles(shift.roles)}</td>
                {canManage && (
                  <td className="staff-col-actions">
                    <button
                      type="button"
                      className="account-danger"
                      disabled={pendingId === shift.id}
                      onClick={() => onCancelShift(shift)}
                    >
                      Hủy ca
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (viewMode === 'week') {
    const weekDates = getWeekDates(selectedDate);
    return (
      <div className="staff-table-wrap">
        <table className="staff-week-table">
          <thead>
            <tr>
              {weekDates.map((iso, index) => {
                const isToday = iso === today;
                const isSelected = iso === selectedDate;
                return (
                  <th
                    key={iso}
                    className={[
                      isToday ? 'staff-col--today' : '',
                      isSelected ? 'staff-col--selected' : '',
                    ].filter(Boolean).join(' ')}
                  >
                    <button
                      type="button"
                      className="staff-day-header-btn"
                      onClick={() => onOpenDay(iso)}
                      title="Xem chi tiết theo ngày"
                    >
                      <span>{WEEKDAY_SHORT[index]}</span>
                      <strong>{formatShortDate(iso)}</strong>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            <tr>
              {weekDates.map((iso) => {
                const dayShifts = shiftsByDate.get(iso) || [];
                const isToday = iso === today;
                return (
                  <td
                    key={iso}
                    className={`staff-week-cell ${isToday ? 'staff-cell--today' : ''}`}
                  >
                    {dayShifts.length === 0 ? (
                      <span className="staff-cell-empty">Trống</span>
                    ) : (
                      <ul className="staff-chip-list">
                        {dayShifts.map((shift) => (
                          <li key={shift.id} className="staff-shift-chip">
                            <div className="staff-shift-chip-top">
                              <span className="staff-chip-time">
                                {formatTime(shift.start_time)}–{formatTime(shift.end_time)}
                              </span>
                              {canManage && (
                                <button
                                  type="button"
                                  className="staff-chip-cancel"
                                  disabled={pendingId === shift.id}
                                  onClick={() => onCancelShift(shift)}
                                  title="Hủy ca"
                                  aria-label={`Hủy ca của ${shift.username}`}
                                >
                                  ×
                                </button>
                              )}
                            </div>
                            <strong className="staff-chip-name">{shift.username}</strong>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    );
  }

  // viewMode === 'month'
  const cells = getMonthGridDates(selectedDate);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  return (
    <div className="staff-table-wrap">
      <table className="staff-month-table">
        <thead>
          <tr>
            {WEEKDAY_SHORT.map((label) => (
              <th key={label}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0].iso}>
              {week.map((cell) => {
                const dayShifts = shiftsByDate.get(cell.iso) || [];
                const isToday = cell.iso === today;
                const isSelected = cell.iso === selectedDate;
                const visibleShifts = dayShifts.slice(0, 3);
                const hiddenCount = dayShifts.length - visibleShifts.length;
                return (
                  <td
                    key={cell.iso}
                    className={[
                      'staff-month-cell',
                      cell.inMonth ? '' : 'staff-month-cell--outside',
                      isToday ? 'staff-cell--today' : '',
                      isSelected ? 'staff-cell--selected' : '',
                    ].filter(Boolean).join(' ')}
                    onClick={() => onSelectDate(cell.iso)}
                  >
                    <div className="staff-month-cell-head">
                      <button
                        type="button"
                        className={`staff-month-day-btn ${isToday ? 'staff-month-day-btn--today' : ''}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpenDay(cell.iso);
                        }}
                        title="Xem chi tiết ngày này"
                      >
                        {cell.dayNumber}
                      </button>
                      {dayShifts.length > 0 && (
                        <span className="staff-month-count">{dayShifts.length} ca</span>
                      )}
                    </div>
                    {visibleShifts.length > 0 && (
                      <ul className="staff-month-chip-list">
                        {visibleShifts.map((shift) => (
                          <li key={shift.id} className="staff-month-chip" title={`${formatTime(shift.start_time)}–${formatTime(shift.end_time)} · ${shift.username}`}>
                            <span>{formatTime(shift.start_time)}</span>
                            <strong>{shift.username}</strong>
                          </li>
                        ))}
                        {hiddenCount > 0 && (
                          <li>
                            <button
                              type="button"
                              className="staff-month-more"
                              onClick={(event) => {
                                event.stopPropagation();
                                onOpenDay(cell.iso);
                              }}
                            >
                              +{hiddenCount} ca khác
                            </button>
                          </li>
                        )}
                      </ul>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
