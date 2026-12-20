import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AccountsPage from './AccountsPage.jsx';
import BillingPage from './billing/BillingPage.jsx';
import Dashboard from './Dashboard.jsx';
import ManagementShell, { AuthenticationShell } from './ManagementShell.jsx';
import LoginPage from './LoginPage.jsx';
import MenuPage from './menu/MenuPage.jsx';
import { ModulePage, NotFoundPage } from './Modules.jsx';
import OrdersPage from './orders/OrdersPage.jsx';
import StaffPage from './staff/StaffPage.jsx';
import { accountApi, displayError } from './accountApi.js';
import InventoryPage from './inventory/InventoryPage.jsx';

export default function App() {
  const [account, setAccount] = useState(undefined);
  const [sessionError, setSessionError] = useState('');
  const location = useLocation();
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

  if (account === undefined) {
    return (
      <AuthenticationShell>
        {sessionError ? (
          <section className="panel login-card">
            <p className="account-error" role="alert">{sessionError}</p>
            <button type="button" onClick={() => refreshAccount().catch(() => {})}>Thử lại</button>
          </section>
        ) : <p role="status">Đang kiểm tra phiên…</p>}
      </AuthenticationShell>
    );
  }

  if (!account) {
    return (
      <AuthenticationShell>
        <Routes>
          <Route path="/login" element={<LoginPage onAuthenticated={refreshAccount} />} />
          <Route path="*" element={<Navigate to="/login" state={{ from: location.pathname }} replace />} />
        </Routes>
      </AuthenticationShell>
    );
  }

  const from = location.state?.from;
  const destination = typeof from === 'string' && from.startsWith('/modules/') ? from : '/';
  const pageProps = { account, refreshAccount };

  return (
    <ManagementShell key={account.id} {...pageProps}>
      <Routes>
        <Route path="/" element={<Dashboard {...pageProps} />} />
        <Route path="/login" element={<Navigate to={destination} replace />} />
        <Route path="/modules/accounts" element={<AccountsPage {...pageProps} />} />
        <Route path="/modules/orders" element={<OrdersPage {...pageProps} />} />
        <Route path="/modules/inventory" element={<InventoryPage />} />
        <Route path="/modules/menu" element={<MenuPage {...pageProps} />} />
        <Route path="/modules/staff" element={<StaffPage {...pageProps} />} />
        <Route path="/modules/billing" element={<BillingPage {...pageProps} />} />
        <Route path="/modules/finance" element={<ModulePage slug="finance" account={account} />} />
        <Route path="/modules/:slug" element={<ModulePage account={account} />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </ManagementShell>
  );
}
