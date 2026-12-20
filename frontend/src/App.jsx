import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import AccountsPage from './AccountsPage.jsx';
import BillingPage from './billing/BillingPage.jsx';
import HealthPanel from './HealthPanel.jsx';
import LoginPage from './LoginPage.jsx';
import MenuPage from './menu/MenuPage.jsx';
import { ModuleIndex, ModulePage, NotFoundPage } from './Modules.jsx';
import OrdersPage from './orders/OrdersPage.jsx';
import StaffPage from './staff/StaffPage.jsx';
import { accountApi, displayError } from './accountApi.js';
import InventoryPage from './inventory/InventoryPage.jsx';

function HomePage() {
  return (
    <>
      <h1>Quản lý nhà hàng</h1>
      <ModuleIndex />
      <HealthPanel />
    </>
  );
}

export default function App() {
  const [account, setAccount] = useState(undefined);
  const [sessionError, setSessionError] = useState('');
  const refreshAccount = useCallback(async (signal) => {
    try {
      const current = await accountApi('/auth/me', { signal });
      setAccount(current);
      setSessionError('');
      return current;
    } catch (failure) {
      if (signal?.aborted) return null;
      if (failure.status === 401) {
        setAccount(null);
        setSessionError('');
        return null;
      }
      setSessionError(displayError(failure));
      throw failure;
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refreshAccount(controller.signal).catch(() => {});
    return () => controller.abort();
  }, [refreshAccount]);

  function accountRoute(login, renderPage = (current) => (
    <AccountsPage key={current.id} account={current} refreshAccount={refreshAccount} />
  )) {
    if (account === undefined) {
      return sessionError ? (
        <section className="panel login-card">
          <p className="account-error" role="alert">{sessionError}</p>
          <button type="button" onClick={() => refreshAccount().catch(() => {})}>Thử lại</button>
        </section>
      ) : <p role="status">Đang kiểm tra phiên…</p>;
    }
    if (login) {
      return account ? <Navigate to="/modules/accounts" replace /> : (
        <LoginPage onAuthenticated={refreshAccount} />
      );
    }
    return account ? renderPage(account) : <Navigate to="/login" replace />;
  }

  return (
    <>
      <header className="header">
        <div className="bar">
          <Link className="brand" to="/">RestO</Link>
          <nav className="header-links" aria-label="Điều hướng">
            <a className="docs" href="/api/docs">Tài liệu API</a>
            <Link className="docs" to={account ? '/modules/accounts' : '/login'}>
              {account ? 'Tài khoản' : 'Đăng nhập'}
            </Link>
          </nav>
        </div>
      </header>
      <main className="workspace">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={accountRoute(true)} />
          <Route path="/modules/accounts" element={accountRoute(false)} />
          <Route
            path="/modules/orders"
            element={accountRoute(false, (current) => (
              <OrdersPage key={current.id} account={current} refreshAccount={refreshAccount} />
            ))}
          />
          <Route path="/modules/inventory" element={accountRoute(false, (current) => <InventoryPage key={current.id} />)} />
          <Route
            path="/modules/menu"
            element={accountRoute(false, (current) => (
              <MenuPage key={current.id} account={current} refreshAccount={refreshAccount} />
            ))}
          />
          <Route
            path="/modules/staff"
            element={accountRoute(false, (current) => (
              <StaffPage key={current.id} account={current} refreshAccount={refreshAccount} />
            ))}
          />
          <Route
            path="/modules/billing"
            element={accountRoute(false, (current) => (
              <BillingPage key={current.id} account={current} refreshAccount={refreshAccount} />
            ))}
          />
          <Route
            path="/modules/finance"
            element={accountRoute(false, (current) => (
              <ModulePage slug="finance" account={current} />
            ))}
          />
          <Route path="/modules/:slug" element={<ModulePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </>
  );
}
