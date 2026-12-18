import { useState } from 'react';
import { Link } from 'react-router-dom';
import IngredientsPanel from './IngredientsPanel.jsx';
import ReceiptsPanel from './ReceiptsPanel.jsx';
import StockPanel from './StockPanel.jsx';
import SuppliersPanel from './SuppliersPanel.jsx';
import './inventory.css';

const TABS = [
  { id: 'stock', label: 'Tồn kho', Panel: StockPanel },
  { id: 'receipts', label: 'Phiếu nhập', Panel: ReceiptsPanel },
  { id: 'ingredients', label: 'Nguyên liệu', Panel: IngredientsPanel },
  { id: 'suppliers', label: 'Nhà cung cấp', Panel: SuppliersPanel },
];

export default function InventoryPage() {
  const [activeTab, setActiveTab] = useState(TABS[0].id);
  const { Panel } = TABS.find((tab) => tab.id === activeTab);

  return (
    <>
      <Link className="back-link" to="/">← Tất cả phân hệ</Link>
      <p className="module-code">UC4</p>
      <h1>Kho và nguyên liệu</h1>

      <div className="inv-tabs" role="tablist" aria-label="Danh mục kho">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`inv-tab-${tab.id}`}
            aria-selected={tab.id === activeTab}
            aria-controls="inv-tabpanel"
            className={tab.id === activeTab ? 'inv-tab inv-tab--active' : 'inv-tab'}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div id="inv-tabpanel" role="tabpanel" aria-labelledby={`inv-tab-${activeTab}`}>
        <Panel />
      </div>
    </>
  );
}
