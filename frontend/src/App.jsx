import { Link, Route, Routes } from 'react-router-dom';
import HealthPanel from './HealthPanel.jsx';
import { ModuleIndex, ModulePage, NotFoundPage } from './Modules.jsx';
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
  return (
    <>
      <header className="header">
        <div className="bar">
          <Link className="brand" to="/">RestO</Link>
          <a className="docs" href="/api/docs">Tài liệu API</a>
        </div>
      </header>
      <main className="workspace">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/modules/inventory" element={<InventoryPage />} />
          <Route path="/modules/:slug" element={<ModulePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </>
  );
}
