import { useEffect, useState } from 'react';
import {
  addDays,
  formatDate,
  formatMoney,
  formatTime,
  ingredientsApi,
  parseMoney,
  parseQuantity,
  receiptsApi,
  sumMoney,
  suppliersApi,
  todayIso,
  unitConversionsApi,
} from './api.js';
import IngredientPicker from './IngredientPicker.jsx';
import { Dialog, Field, SelectField, useList, useSubmit } from './shared.jsx';

let rowKey = 0;
const newRow = () => ({ key: ++rowKey, ingredientId: null, unit: '', quantity: '', amount: '', nsx: '', hsd: '' });
const isBlank = (row) => !row.ingredientId && !row.quantity && !row.amount && !row.nsx && !row.hsd;

/** Kiểm tra trước khi gửi, cùng quy tắc với backend: SL > 0, tiền > 0, NSX ≤ hôm nay < HSD, NSX < HSD. */
function validate(rows, today) {
  const errors = [];
  const lines = [];
  rows.forEach((row, index) => {
    if (isBlank(row)) return;
    const prefix = `Dòng ${index + 1}: `;
    const quantity = parseQuantity(row.quantity);
    const amount = parseMoney(row.amount);
    if (!row.ingredientId) errors.push(`${prefix}chọn nguyên liệu có trong danh mục.`);
    if (quantity === null) errors.push(`${prefix}số lượng phải lớn hơn 0, tối đa 3 chữ số lẻ.`);
    if (amount === null) errors.push(`${prefix}giá tiền phải lớn hơn 0, ví dụ 720.000.`);
    if (!row.nsx) errors.push(`${prefix}chưa nhập NSX.`);
    else if (row.nsx > today) errors.push(`${prefix}NSX không được sau ngày hôm nay.`);
    if (!row.hsd) errors.push(`${prefix}chưa nhập HSD.`);
    else if (row.hsd <= today) errors.push(`${prefix}HSD phải sau ngày hôm nay.`);
    if (row.nsx && row.hsd && row.nsx >= row.hsd) errors.push(`${prefix}HSD phải sau NSX.`);
    lines.push({
      ingredient_id: row.ingredientId,
      unit: row.unit,
      quantity,
      amount,
      manufacture_date: row.nsx,
      expiry_date: row.hsd,
    });
  });
  if (lines.length === 0) errors.push('Phiếu cần ít nhất một dòng hàng.');
  return { errors, lines };
}

export default function ReceiptCreateDialog({ onClose, onSaved }) {
  const suppliers = useList(suppliersApi.list, 'suppliers');
  const ingredients = useList(ingredientsApi.list, 'ingredients');
  const conversions = useList(unitConversionsApi.listActive, 'conversions');
  const [supplierId, setSupplierId] = useState('');
  const [note, setNote] = useState('');
  const [rows, setRows] = useState(() => [newRow()]);
  const [errors, setErrors] = useState([]);
  const [now, setNow] = useState(() => new Date());
  const { saving, error, submit } = useSubmit();
  const today = todayIso();

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const activeSuppliers = suppliers.items.filter((supplier) => supplier.is_active);
  const unitsFor = (ingredientId) => {
    const ingredient = ingredients.items.find((item) => item.id === ingredientId);
    if (!ingredient) return [];
    const extra = conversions.items.filter((c) => c.ingredient_id === ingredientId).map((c) => c.unit);
    return [ingredient.base_unit, ...extra];
  };

  const total = sumMoney(rows.map((row) => parseMoney(row.amount) ?? 0));
  const dirty = supplierId !== '' || note !== '' || rows.some((row) => !isBlank(row));

  function updateRow(key, patch) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function requestClose() {
    if (!dirty || window.confirm('Bỏ phiếu nhập đang lập? Dữ liệu chưa lưu sẽ mất.')) onClose();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    // Bỏ các dòng trống để số dòng trên màn hình khớp với số dòng trong thông báo lỗi của máy chủ.
    const filled = rows.filter((row) => !isBlank(row));
    if (filled.length > 0 && filled.length !== rows.length) setRows(filled);
    const result = validate(filled, today);
    if (!supplierId) result.errors.unshift('Chọn nhà cung cấp.');
    setErrors(result.errors);
    if (result.errors.length > 0) return;

    let saved = null;
    const ok = await submit(async () => {
      saved = await receiptsApi.create({ supplier_id: Number(supplierId), note, lines: result.lines });
    });
    if (ok) onSaved(saved);
  }

  const loading = [suppliers, ingredients, conversions].some((list) => list.status === 'loading');
  const loadError = [suppliers, ingredients, conversions].find((list) => list.status === 'error');

  return (
    <Dialog title="Lập phiếu nhập kho" onClose={requestClose}>
      {loading && <p role="status">Đang tải danh mục…</p>}
      {loadError && <p role="alert" className="inv-error">{loadError.error}</p>}
      {!loading && !loadError && (
        <form className="inv-receipt-form" onSubmit={handleSubmit} noValidate>
          <div className="inv-receipt-meta">
            <p><span>Ngày</span> {formatDate(now)}</p>
            <p><span>Giờ</span> {formatTime(now)}</p>
            <SelectField
              label="Nhà cung cấp"
              value={supplierId}
              onChange={(event) => setSupplierId(event.target.value)}
              required
            >
              <option value="">Chọn nhà cung cấp…</option>
              {activeSuppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>{supplier.name} ({supplier.code})</option>
              ))}
            </SelectField>
          </div>

          <div className="inv-table-wrap inv-entry-wrap">
            <table className="inv-table inv-entry-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Tên nguyên liệu</th>
                  <th className="inv-number">SL</th>
                  <th>Đơn vị</th>
                  <th>NSX</th>
                  <th>HSD</th>
                  <th className="inv-number">Giá tiền (đ)</th>
                  <th><span className="visually-hidden">Xóa dòng</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const units = unitsFor(row.ingredientId);
                  return (
                    <tr key={row.key}>
                      <td className="inv-muted">{index + 1}</td>
                      <td className="inv-cell-wide">
                        <IngredientPicker
                          label={`Nguyên liệu dòng ${index + 1}`}
                          ingredients={ingredients.items}
                          value={row.ingredientId}
                          onChange={(item) => updateRow(row.key, { ingredientId: item?.id ?? null, unit: item?.base_unit ?? '' })}
                        />
                      </td>
                      <td>
                        <input
                          aria-label={`Số lượng dòng ${index + 1}`}
                          className="inv-number"
                          inputMode="decimal"
                          value={row.quantity}
                          onChange={(event) => updateRow(row.key, { quantity: event.target.value })}
                          placeholder="0,2"
                        />
                      </td>
                      <td>
                        <select
                          aria-label={`Đơn vị dòng ${index + 1}`}
                          value={row.unit}
                          onChange={(event) => updateRow(row.key, { unit: event.target.value })}
                          disabled={units.length === 0}
                        >
                          {units.length === 0 && <option value="">—</option>}
                          {units.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                        </select>
                      </td>
                      <td>
                        <input
                          type="date"
                          aria-label={`NSX dòng ${index + 1}`}
                          max={today}
                          value={row.nsx}
                          onChange={(event) => updateRow(row.key, { nsx: event.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          type="date"
                          aria-label={`HSD dòng ${index + 1}`}
                          min={addDays(today, 1)}
                          value={row.hsd}
                          onChange={(event) => updateRow(row.key, { hsd: event.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          aria-label={`Giá tiền dòng ${index + 1}`}
                          className="inv-number"
                          inputMode="decimal"
                          value={row.amount}
                          onChange={(event) => updateRow(row.key, { amount: event.target.value })}
                          placeholder="720.000"
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="inv-icon-button"
                          aria-label={`Xóa dòng ${index + 1}`}
                          onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
                          disabled={rows.length === 1}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <button type="button" className="inv-add-row" onClick={() => setRows((current) => [...current, newRow()])}>
            + Thêm dòng
          </button>

          <Field label="Ghi chú" value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} />

          {(errors.length > 0 || error) && (
            <ul role="alert" className="inv-error-list">
              {errors.map((message) => <li key={message}>{message}</li>)}
              {error && <li>{error}</li>}
            </ul>
          )}

          <div className="inv-receipt-footer">
            <p className="inv-total">Tổng: <strong>{formatMoney(total)}</strong></p>
            <div className="inv-inline">
              <button type="button" onClick={requestClose}>Hủy</button>
              <button type="submit" className="inv-primary" disabled={saving}>
                {saving ? 'Đang lưu…' : 'Lưu phiếu'}
              </button>
            </div>
          </div>
        </form>
      )}
    </Dialog>
  );
}
