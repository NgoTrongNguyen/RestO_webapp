import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { CalendarDays, ChevronRight, LogOut, Menu, LockKeyhole, UtensilsCrossed, X } from 'lucide-react';
import { accountApi, displayError } from './accountApi.js';
import { canAccess, navigation, vietnamDateLabel } from './navigation.js';
import { formatRoles } from './staff/api.js';

export function Brand({ onNavigate }) {
  return (
    <Link className="management-brand" to="/" aria-label="RestO, trang chủ" onClick={onNavigate}>
      <span className="brand-mark"><UtensilsCrossed size={23} aria-hidden="true" /></span>
      <span>Rest<span className="brand-accent">O</span><small>Quản lý nhà hàng</small></span>
    </Link>
  );
}

function NavigationGroup({ title, items, account, onNavigate }) {
  return (
    <div className="navigation-group">
      <p>{title}</p>
      {items.map((item) => {
        const Icon = item.icon;
        const contents = <><Icon size={19} aria-hidden="true" /><span>{item.label}</span></>;
        return canAccess(account, item) ? (
          <NavLink key={item.slug} end={item.path === '/'} to={item.path} className="navigation-link" onClick={onNavigate}>
            {contents}
          </NavLink>
        ) : (
          <span className="navigation-link navigation-link--locked" key={item.slug} title="Tài khoản hiện tại chưa được cấp quyền">
            {contents}<LockKeyhole size={13} aria-label="Chưa được cấp quyền" />
          </span>
        );
      })}
    </div>
  );
}

export default function ManagementShell({ account, refreshAccount, children }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutPending, setLogoutPending] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const location = useLocation();
  const page = navigation.find((item) => item.path === location.pathname);

  useEffect(() => {
    if (!menuOpen) return undefined;
    function escape(event) {
      if (event.key === 'Escape') setMenuOpen(false);
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [menuOpen]);

  async function logout() {
    setLogoutPending(true);
    setLogoutError('');
    try {
      await accountApi('/auth/logout', { method: 'POST' });
      await refreshAccount();
    } catch (failure) {
      if (failure.status === 401) await refreshAccount().catch(() => {});
      else setLogoutError(displayError(failure));
    } finally {
      setLogoutPending(false);
    }
  }

  return (
    <div className="management-shell">
      <a className="skip-link" href="#main-content">Chuyển đến nội dung</a>
      {menuOpen && <button aria-label="Đóng menu" className="mobile-overlay" onClick={() => setMenuOpen(false)} />}
      <aside id="management-navigation" className={`management-sidebar${menuOpen ? ' is-open' : ''}`}>
        <div className="sidebar-heading">
          <Brand onNavigate={() => setMenuOpen(false)} />
          <button type="button" className="mobile-close" aria-label="Đóng menu" onClick={() => setMenuOpen(false)}><X size={23} /></button>
        </div>
        <nav className="management-nav" aria-label="Điều hướng chính">
          <NavigationGroup title="Vận hành" items={navigation.slice(0, 4)} account={account} onNavigate={() => setMenuOpen(false)} />
          <NavigationGroup title="Quản trị" items={navigation.slice(4)} account={account} onNavigate={() => setMenuOpen(false)} />
        </nav>
        <div className="sidebar-footer">
          <button type="button" className="sidebar-logout" onClick={logout} disabled={logoutPending}>
            <LogOut size={19} aria-hidden="true" />{logoutPending ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </button>
          <a href="/api/docs" className="sidebar-docs">Tài liệu API</a>
        </div>
      </aside>
      <div className="management-body">
        <header className="management-header">
          <div className="management-breadcrumb">
            <button type="button" className="mobile-menu" aria-label="Mở menu" aria-expanded={menuOpen} aria-controls="management-navigation" onClick={() => setMenuOpen(true)}><Menu size={23} /></button>
            <span className="breadcrumb-root">RestO</span><ChevronRight size={15} className="breadcrumb-divider" aria-hidden="true" />
            <span>{page?.label ?? 'Quản lý'}</span>
          </div>
          <div className="management-header-tools">
            <span className="header-date"><CalendarDays size={17} aria-hidden="true" />{vietnamDateLabel.format(new Date())}</span>
            <Link className="header-profile" to="/modules/accounts">
              <span className="profile-avatar" aria-hidden="true">{account.username.slice(0, 2).toUpperCase()}</span>
              <span className="profile-info"><strong>{account.username}</strong><small>{formatRoles(account.roles)}</small></span>
            </Link>
          </div>
        </header>
        <main className="workspace" id="main-content">
          {logoutError && <p className="account-error" role="alert">{logoutError}</p>}
          {children}
        </main>
      </div>
    </div>
  );
}

export function AuthenticationShell({ children }) {
  return (
    <main className="authentication-shell">
      <div className="authentication-form-side">
        <Brand />
        <div className="authentication-content">{children}</div>
        <a className="authentication-docs" href="/api/docs">Tài liệu API</a>
      </div>
      <div className="authentication-image" aria-hidden="true" />
    </main>
  );
}
