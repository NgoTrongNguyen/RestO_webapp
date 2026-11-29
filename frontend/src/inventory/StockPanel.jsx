import { useMemo, useState } from 'react';
import {
  batchesApi,
  formatDate,
  formatDay,
  formatMoney,
  formatQuantity,
  formatTime,
  normalizeText,
  sumMoney,
  sumQuantity,
} from './api.js';
import ReceiptCreateDialog from './ReceiptCreateDialog.jsx';
import ReceiptDetailDialog from './ReceiptDetailDialog.jsx';
import { useList } from './shared.jsx';

const SEARCH_FIELDS = [
  {
    id: 'name',
    label: 'Tên',
    placeholder: 'Tên hoặc mã nguyên liệu, gõ không dấu cũng được',
    values: (batch) => [batch.ingredient_name, batch.ingredient_code],
  },
  { id: 'received', label: 'Ngày nhập', placeholder: 'Ví dụ 19/10/2026 hoặc 10/2026', values: (batch) => [formatDate(batch.received_at)] },
  { id: 'nsx', label: 'NSX', placeholder: 'Ví dụ 07/09/2026', values: (batch) => [formatDay(batch.manufacture_date)] },
  { id: 'hsd', label: 'HSD', placeholder: 'Ví dụ 14/09/2026', values: (batch) => [formatDay(batch.expiry_date)] },
];

/** Gộp các lô theo nguyên liệu: tổng SL còn, tổng giá trị và giá bình quân = tổng tiền / tổng SL. */
function summarize(batches) {
  const groups = new Map();
  for (const batch of batches) {
    const group = groups.get(batch.ingredient_id) ?? {
      ingredientId: batch.ingredient_id,
      code: batch.ingredient_code,
      name: batch.ingredient_name,
      unit: batch.base_unit,
      quantities: [],
      values: [],
      suppliers: new Set(),
    };
    group.quantities.push(batch.remaining_quantity);
    group.values.push(batch.remaining_value);
    group.suppliers.add(batch.supplier_id);
    groups.set(batch.ingredient_id, group);
  }
  return [...groups.values()].map((group) => {
    const quantity = sumQuantity(group.quantities);
    const value = sumMoney(group.values);
    return {
      ...group,
      quantity,
      value,
      batchCount: group.quantities.length,
      supplierCount: group.suppliers.size,
      average: quantity > 0 ? value / quantity : 0,
    };
  });
}

export default function StockPanel() {
  const batches = useList(batchesApi.list, 'batches');
  const [view, setView] = useState('detail');
  const [fieldId, setFieldId] = useState('name');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [openReceiptId, setOpenReceiptId] = useState(null);

  const field = SEARCH_FIELDS.find((item) => item.id === fieldId);
  const filtered = useMemo(() => {
    const needle = normalizeText(query);
    if (!needle) return batches.items;
    return batches.items.filter((batch) => field.values(batch).some((value) => normalizeText(value).includes(needle)));
  }, [batches.items, field, query]);
  const summary = useMemo(() => summarize(filtered), [filtered]);
  const totalValue = sumMoney(filtered.map((batch) => batch.remaining_value));

  return (
    <section className="panel" aria-labelledby="stock-heading">
      <div className="inv-toolbar">
        <h2 id="stock-heading">Tồn kho</h2>
        <div className="inv-search" role="search">
          <label className="visually-hidden" htmlFor="stock-search-field">Tìm theo</label>
          <select id="stock-search-field" value={fieldId} onChange={(event) => setFieldId(event.target.value)}>
            {SEARCH_FIELDS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <label className="visually-hidden" htmlFor="stock-search-query">Từ khóa</label>
          <input
            id="stock-search-query"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={field.placeholder}
          />
        </div>
        <div className="inv-segmented" role="group" aria-label="Cách hiển thị">
          <button type="button" aria-pressed={view === 'detail'} onClick={() => setView('detail')}>Chi tiết</button>
          <button type="button" aria-pressed={view === 'summary'} onClick={() => setView('summary')}>Chung</button>
        </div>
        <button type="button" className="inv-primary" onClick={() => setCreating(true)}>+ Lập phiếu nhập</button>
      </div>

      <p className="inv-muted inv-toolbar-note">
        {view === 'detail'
          ? 'Mỗi dòng là một lô theo nhà cung cấp, xếp theo thứ tự xuất trước (FIFO). Chỉ hiện lượng còn trong kho.'
          : 'Gộp theo nguyên liệu: tổng lượng còn trong kho (kể cả lô hết hạn chưa xử lý) và giá bình quân.'}
      </p>

      {batches.status === 'loading' && batches.items.length === 0 && <p role="status">Đang tải tồn kho…</p>}
      {batches.status === 'error' && (
        <div className="inv-inline">
          <p role="alert" className="inv-error">{batches.error}</p>
          <button type="button" onClick={batches.reload}>Thử lại</button>
        </div>
      )}
      {batches.status === 'ready' && batches.items.length === 0 && (
        <p className="inv-empty">Kho chưa có hàng. Bấm <strong>+ Lập phiếu nhập</strong> để nhập lô đầu tiên.</p>
      )}
      {batches.items.length > 0 && filtered.length === 0 && (
        <p className="inv-empty">Không có lô nào khớp với “{query}”.</p>
      )}

      {filtered.length > 0 && view === 'detail' && (
        <div className="inv-table-wrap">
          <table className="inv-table">
            <thead>
              <tr>
                <th>Ngày nhập</th>
                <th>Giờ</th>
                <th>Tên</th>
                <th className="inv-number">SL còn</th>
                <th className="inv-number">Giá trị còn</th>
                <th>NSX</th>
                <th>HSD</th>
                <th>Nhà cung cấp</th>
                <th>Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((batch) => (
                <tr key={batch.batch_id}>
                  <td>{formatDate(batch.received_at)}</td>
                  <td>{formatTime(batch.received_at)}</td>
                  <td>{batch.ingredient_name}</td>
                  <td className="inv-number">{formatQuantity(batch.remaining_quantity)} {batch.base_unit}</td>
                  <td className="inv-number">{formatMoney(batch.remaining_value)}</td>
                  <td>{formatDay(batch.manufacture_date)}</td>
                  <td>{formatDay(batch.expiry_date)}</td>
                  <td>{batch.supplier_name}</td>
                  <td>
                    <button
                      type="button"
                      onClick={() => setOpenReceiptId(batch.receipt_id)}
                      aria-label={`Xem phiếu ${batch.receipt_code} của lô ${batch.batch_code}`}
                    >
                      {batch.receipt_code}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4}>{filtered.length} lô</td>
                <td className="inv-number"><strong>{formatMoney(totalValue)}</strong></td>
                <td colSpan={4} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {filtered.length > 0 && view === 'summary' && (
        <div className="inv-table-wrap">
          <table className="inv-table">
            <thead>
              <tr>
                <th>Mã</th>
                <th>Tên</th>
                <th className="inv-number">Tổng SL còn</th>
                <th className="inv-number">Số lô</th>
                <th className="inv-number">Số NCC</th>
                <th className="inv-number">Giá trị tồn</th>
                <th className="inv-number">Giá bình quân</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((group) => (
                <tr key={group.ingredientId}>
                  <td className="inv-code">{group.code}</td>
                  <td>{group.name}</td>
                  <td className="inv-number">{formatQuantity(group.quantity)} {group.unit}</td>
                  <td className="inv-number">{group.batchCount}</td>
                  <td className="inv-number">{group.supplierCount}</td>
                  <td className="inv-number">{formatMoney(group.value)}</td>
                  <td className="inv-number">{formatMoney(group.average)}/{group.unit}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>{summary.length} nguyên liệu</td>
                <td className="inv-number"><strong>{formatMoney(totalValue)}</strong></td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {creating && (
        <ReceiptCreateDialog
          onClose={() => setCreating(false)}
          onSaved={(receipt) => {
            setCreating(false);
            batches.reload();
            setOpenReceiptId(receipt.id);
          }}
        />
      )}
      {openReceiptId !== null && (
        <ReceiptDetailDialog
          receiptId={openReceiptId}
          onClose={() => setOpenReceiptId(null)}
          onChanged={batches.reload}
        />
      )}
    </section>
  );
}
