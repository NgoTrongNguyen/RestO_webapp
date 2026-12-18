import { useEffect, useState } from 'react';
import { accountApi, displayError } from './accountApi.js';

const ROLE_NAMES = {
  admin: 'Admin',
  manager: 'Quản lý',
  waiter: 'Phục vụ',
  cashier: 'Thu ngân',
  inventory_manager: 'Quản lý kho',
  customer: 'Khách hàng',
};
const STAFF_ROLES = ['waiter', 'cashier', 'inventory_manager'];
const ACTION_NAMES = {
  admin_bootstrap: 'Tạo Admin đầu tiên',
  login: 'Đăng nhập',
  login_verification: 'Xác minh đăng nhập',
  logout: 'Đăng xuất',
  session_revoke: 'Thu hồi phiên',
  password_reset: 'Đặt lại mật khẩu',
  password_reset_verification: 'Xác minh đặt lại mật khẩu',
  account_create: 'Tạo tài khoản',
  account_active: 'Mở khóa tài khoản',
  account_locked: 'Khóa tài khoản',
  account_delete: 'Xóa tài khoản',
  roles_update: 'Đổi vai trò',
};
const timeFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

function RoleFields({ options, selected = [] }) {
  return (
    <fieldset className="role-fields">
      <legend>Vai trò</legend>
      {options.map((code) => (
        <label key={code}>
          <input type="checkbox" name="roles" value={code} defaultChecked={selected.includes(code)} />
          {ROLE_NAMES[code]}
        </label>
      ))}
    </fieldset>
  );
}

function AccountRow({ account, currentId, admin, pending, perform }) {
  const path = `/accounts/${account.id}`;
  const locked = account.status === 'locked';
  const current = account.id === currentId;
  function updateRoles(event) {
    event.preventDefault();
    const roles = new FormData(event.currentTarget).getAll('roles');
    void perform(`${path}/roles`, 'PUT', { roles }, current);
  }

  return (
    <li className="account-row">
      <div>
        <strong>{account.username}{current && ' (bạn)'}</strong>
        <span>{account.email}</span>
        <span>{account.roles.map((role) => ROLE_NAMES[role]).join(', ')}</span>
        <span>{locked ? 'Đã khóa' : 'Đang hoạt động'}</span>
      </div>
      <div className="account-actions">
        <button type="button" disabled={pending} onClick={() => perform(
          `${path}/status`, 'PATCH', { status: locked ? 'active' : 'locked' }, current,
        )}>{locked ? 'Mở khóa' : 'Khóa'}</button>
        {admin && (
          <details>
            <summary>Đổi vai trò</summary>
            <form className="account-form" key={account.roles.join(',')} onSubmit={updateRoles}>
              <fieldset disabled={pending}>
                <RoleFields options={Object.keys(ROLE_NAMES)} selected={account.roles} />
                <button type="submit">Lưu vai trò</button>
              </fieldset>
            </form>
          </details>
        )}
        {admin && (
          <button type="button" className="account-danger" disabled={pending} onClick={() => {
            if (window.confirm(`Xóa tài khoản ${account.username}?`)) {
              void perform(path, 'DELETE', undefined, current);
            }
          }}>Xóa tài khoản</button>
        )}
      </div>
    </li>
  );
}

export default function AccountsPage({ account, refreshAccount }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [version, setVersion] = useState(0);
  const admin = account.permissions.includes('accounts:manage');
  const canManage = account.permissions.includes('staff:manage');
  const canAudit = account.permissions.includes('audit:read');

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([
      accountApi('/auth/sessions', options),
      canManage ? accountApi('/accounts', options) : [],
      canAudit ? accountApi('/accounts/audit', options) : [],
    ]).then(([sessions, accounts, audit]) => {
      if (!controller.signal.aborted) setData({ sessions, accounts, audit });
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      if (failure.status === 401) void refreshAccount().catch(() => {});
      setError(displayError(failure));
    });
    return () => controller.abort();
  }, [version, canManage, canAudit, refreshAccount]);

  async function perform(path, method, body, refresh = false) {
    setPending(true);
    setError('');
    try {
      await accountApi(path, { method, body });
      if (refresh) await refreshAccount();
      setVersion((previous) => previous + 1);
      return true;
    } catch (failure) {
      if (failure.status === 401) void refreshAccount().catch(() => {});
      setError(displayError(failure));
      return false;
    } finally {
      setPending(false);
    }
  }

  async function createAccount(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const body = Object.fromEntries(data);
    body.roles = data.getAll('roles');
    if (await perform('/accounts', 'POST', body)) form.reset();
  }

  return (
    <>
      <h1>Tài khoản và phân quyền</h1>
      <section className="panel account-section" aria-label="Tài khoản hiện tại">
        <div className="panel-header">
          <div>
            <h2>{account.username}</h2>
            <p className="account-caption">{account.roles.map((role) => ROLE_NAMES[role]).join(', ')}</p>
          </div>
          <button type="button" disabled={pending} onClick={() => perform('/auth/logout', 'POST', undefined, true)}>
            Đăng xuất
          </button>
        </div>
      </section>
      {error && <div className="account-error" role="alert">
        {error}{!data && (
          <button className="account-link" type="button" onClick={() => {
            setError('');
            setVersion((previous) => previous + 1);
          }}>Thử lại</button>
        )}
      </div>}
      {!data && !error && <p role="status">Đang tải tài khoản…</p>}
      {data && (
        <>
          <section className="panel account-section" aria-labelledby="sessions-title">
            <h2 id="sessions-title">Phiên đăng nhập</h2>
            <ul className="account-list">
              {data.sessions.map((session) => (
                <li className="account-row" key={session.id}>
                  <div>
                    <strong>{session.current ? 'Phiên hiện tại' : 'Phiên khác'}</strong>
                    <span>{session.user_agent || 'Thiết bị chưa xác định'}</span>
                    <span>Hết hạn {timeFormat.format(new Date(session.expires_at))}</span>
                  </div>
                  <button type="button" disabled={pending} onClick={() => perform(
                    `/auth/sessions/${session.id}`, 'DELETE', undefined, session.current,
                  )}>Thu hồi phiên</button>
                </li>
              ))}
            </ul>
          </section>
          {canManage && (
            <section className="panel account-section" aria-labelledby="manage-title">
              <h2 id="manage-title">Quản lý tài khoản</h2>
              <details className="account-create">
                <summary>Tạo tài khoản</summary>
                <form className="account-form" onSubmit={createAccount}>
                  <fieldset disabled={pending}>
                    <label>Tên đăng nhập<input name="username" required minLength={3} maxLength={64} autoComplete="off" /></label>
                    <label>Email<input name="email" type="email" required maxLength={254} autoComplete="off" /></label>
                    <label>Mật khẩu ban đầu<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
                    <RoleFields options={admin ? Object.keys(ROLE_NAMES) : STAFF_ROLES} />
                    <button className="account-primary" type="submit">Tạo tài khoản</button>
                  </fieldset>
                </form>
              </details>
              {data.accounts.length === 0 && <p>Chưa có tài khoản để quản lý.</p>}
              <ul className="account-list">
                {data.accounts.map((entry) => <AccountRow key={entry.id} account={entry}
                  currentId={account.id} admin={admin} pending={pending} perform={perform} />)}
              </ul>
            </section>
          )}
          {canAudit && (
            <section className="panel account-section" aria-labelledby="audit-title">
              <h2 id="audit-title">Nhật ký hoạt động</h2>
              <ul className="account-list">
                {data.audit.map((item) => (
                  <li className="account-row" key={item.id}>
                    <div>
                      <strong>{ACTION_NAMES[item.action] || item.action}</strong>
                      <span>{item.actor || item.subject || 'Không xác định'}{item.actor && item.subject && item.actor !== item.subject ? ` · ${item.subject}` : ''}</span>
                    </div>
                    <span>{timeFormat.format(new Date(item.created_at))} · {item.outcome === 'success' ? 'Thành công' : 'Thất bại'}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}
