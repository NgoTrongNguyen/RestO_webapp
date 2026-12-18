import { useState } from 'react';
import {
  formatDate,
  formatDay,
  formatMoney,
  formatQuantity,
  formatStaff,
  formatTime,
  ingredientsApi,
  moneyInput,
  parseMoney,
  parseQuantity,
  quantityInput,
  receiptsApi,
  suppliersApi,
  todayIso,
  unitConversionsApi,
} from './api.js';
import IngredientPicker from './IngredientPicker.jsx';
import { Dialog, Field, SelectField, useList, useSubmit } from './shared.jsx';

const STATUS_LABELS = { active: 'Đang hiệu lực', cancelled: 'Đã hủy' };
const ACTION_LABELS = { create: 'Lập phiếu', update: 'Sửa', cancel: 'Hủy phiếu' };
const CHANGE_LABELS = {
  supplier: 'Nhà cung cấp',
  ingredient: 'Nguyên liệu',
  unit: 'Đơn vị',
  quantity: 'Số lượng',
  base_quantity: 'Quy ra đơn vị chuẩn',
  amount: 'Giá tiền',
  manufacture_date: 'NSX',
  expiry_date: 'HSD',
  note: 'Ghi chú',
  status: 'Trạng thái',
};

function formatChangeValue(key, value) {
  if (value === null || value === undefined || value === '') return '(trống)';
  if (key === 'amount') return formatMoney(value);
  if (key === 'manufacture_date' || key === 'expiry_date') return formatDay(value);
  if (key === 'quantity') return formatQuantity(value);
  if (key === 'status') return STATUS_LABELS[value] ?? value;
  return String(value);
}

export default function ReceiptDetailDialog({ receiptId, onClose, onChanged }) {
  const [version, setVersion] = useState(0);
  const receipt = useList((signal) => receiptsApi.get(receiptId, signal), `${receiptId}-${version}`);
  const history = useList((signal) => receiptsApi.history(receiptId, signal), `${receiptId}-${version}`);
  const [mode, setMode] = useState(null); // null | { type: 'line', lineId } | { type: 'supplier' } | { type: 'cancel' }

  function handleSaved() {
    setMode(null);
    setVersion((value) => value + 1);
    onChanged();
  }

  const data = receipt.status === 'ready' ? receipt.items : null;
  const title = data ? `Phiếu nhập ${data.code}` : 'Phiếu nhập';

  return (
    <Dialog title={title} onClose={onClose}>
      {receipt.status === 'loading' && !data && <p role="status">Đang tải phiếu…</p>}
      {receipt.status === 'error' && <p role="alert" className="inv-error">{receipt.error}</p>}
      {data && (
        <div className="inv-receipt-view">
          <dl className="inv-receipt-meta">
            <div><dt>Ngày</dt><dd>{formatDate(data.received_at)}</dd></div>
            <div><dt>Giờ</dt><dd>{formatTime(data.received_at)}</dd></div>
            <div><dt>Nhà cung cấp</dt><dd>{data.supplier_name} <span className="inv-muted">({data.supplier_code})</span></dd></div>
            <div>
              <dt>Trạng thái</dt>
              <dd><span className={`status ${data.status === 'active' ? 'status--ok' : 'status--unavailable'}`}>{STATUS_LABELS[data.status]}</span></dd>
            </div>
            {data.created_by_staff_id !== null && <div><dt>Người lập</dt><dd>{formatStaff(data.created_by_staff_id)}</dd></div>}
            {data.note && <div><dt>Ghi chú</dt><dd>{data.note}</dd></div>}
          </dl>

          <div className="inv-table-wrap">
            <table className="inv-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Tên</th>
                  <th className="inv-number">SL nhập</th>
                  <th className="inv-number">Còn trong kho</th>
                  <th>NSX</th>
                  <th>HSD</th>
                  <th className="inv-number">Giá tiền</th>
                  <th>Lô</th>
                  <th><span className="visually-hidden">Thao tác</span></th>
                </tr>
              </thead>
              <tbody>
                {data.lines.map((line) => (
                  <tr key={line.id} className={mode?.lineId === line.id ? 'inv-row--selected' : ''}>
                    <td className="inv-muted">{line.line_no}</td>
                    <td>{line.ingredient_name}</td>
                    <td className="inv-number">
                      {formatQuantity(line.input_quantity)} {line.input_unit}
                      {line.input_unit !== line.base_unit && (
                        <small className="inv-subline">= {formatQuantity(line.quantity)} {line.base_unit}</small>
                      )}
                    </td>
                    <td className="inv-number">
                      {data.status === 'cancelled' ? '—' : `${formatQuantity(line.remaining_quantity)} ${line.base_unit}`}
                    </td>
                    <td>{formatDay(line.manufacture_date)}</td>
                    <td>{formatDay(line.expiry_date)}</td>
                    <td className="inv-number">{formatMoney(line.line_amount)}</td>
                    <td className="inv-code">{line.batch_code}</td>
                    <td>
                      {data.status === 'active' && (
                        <div className="inv-actions">
                          <button type="button" onClick={() => setMode({ type: 'line', lineId: line.id })}>Sửa</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="inv-total">Tổng: <strong>{formatMoney(data.total_amount)}</strong></p>

          {data.status === 'active' && mode === null && (
            <div className="inv-inline">
              <button type="button" onClick={() => setMode({ type: 'supplier' })}>Đổi nhà cung cấp</button>
              <button
                type="button"
                className="inv-danger"
                onClick={() => setMode({ type: 'cancel' })}
                disabled={!data.cancellable}
                title={data.cancellable ? undefined : 'Có lô đã được xuất, không hủy được phiếu'}
              >
                Hủy phiếu
              </button>
            </div>
          )}

          {mode?.type === 'line' && (
            <LineEditForm
              key={mode.lineId}
              receipt={data}
              line={data.lines.find((line) => line.id === mode.lineId)}
              onSaved={handleSaved}
              onCancel={() => setMode(null)}
            />
          )}
          {mode?.type === 'supplier' && (
            <SupplierEditForm receipt={data} onSaved={handleSaved} onCancel={() => setMode(null)} />
          )}
          {mode?.type === 'cancel' && (
            <CancelForm receipt={data} onSaved={handleSaved} onCancel={() => setMode(null)} />
          )}

          <History history={history} />
        </div>
      )}
    </Dialog>
  );
}

function LineEditForm({ receipt, line, onSaved, onCancel }) {
  const ingredients = useList(ingredientsApi.list, 'ingredients');
  const conversions = useList(unitConversionsApi.listActive, 'conversions');
  const [form, setForm] = useState({
    ingredientId: line.ingredient_id,
    unit: line.input_unit,
    quantity: quantityInput(line.input_quantity),
    amount: moneyInput(line.line_amount),
    nsx: line.manufacture_date,
    hsd: line.expiry_date,
    reason: '',
  });
  const { saving, error, setError, submit } = useSubmit();
  const today = todayIso();
  const locked = !line.quantity_editable;

  const ingredient = ingredients.items.find((item) => item.id === form.ingredientId);
  const units = ingredient
    ? [ingredient.base_unit, ...conversions.items.filter((c) => c.ingredient_id === ingredient.id).map((c) => c.unit)]
    : [];
  if (form.unit && !units.some((unit) => unit.toLowerCase() === form.unit.toLowerCase())) units.push(form.unit);

  const set = (patch) => setForm((current) => ({ ...current, ...patch }));

  async function handleSubmit(event) {
    event.preventDefault();
    const quantity = parseQuantity(form.quantity);
    const amount = parseMoney(form.amount);
    if (!form.ingredientId) return setError('Chọn nguyên liệu có trong danh mục.');
    if (quantity === null) return setError('Số lượng phải lớn hơn 0, tối đa 3 chữ số lẻ.');
    if (amount === null) return setError('Giá tiền phải lớn hơn 0, ví dụ 720.000.');
    if (!form.nsx || !form.hsd) return setError('Nhập đủ NSX và HSD.');
    if (form.nsx > today) return setError('NSX không được sau ngày hôm nay.');
    if (form.nsx >= form.hsd) return setError('HSD phải sau NSX.');
    if (!form.reason.trim()) return setError('Ghi lý do sửa. Mọi lần sửa đều được lưu lại.');

    const body = { reason: form.reason.trim() };
    if (form.ingredientId !== line.ingredient_id) body.ingredient_id = form.ingredientId;
    if (form.unit.toLowerCase() !== line.input_unit.toLowerCase()) body.unit = form.unit;
    if (Number(quantity) !== Number(line.input_quantity)) body.quantity = quantity;
    if (Number(amount) !== Number(line.line_amount)) body.amount = amount;
    if (form.nsx !== line.manufacture_date) body.manufacture_date = form.nsx;
    if (form.hsd !== line.expiry_date) body.expiry_date = form.hsd;
    if (Object.keys(body).length === 1) return setError('Chưa có thay đổi nào.');

    const ok = await submit(() => receiptsApi.updateLine(receipt.id, line.id, body));
    if (ok) onSaved();
  }

  return (
    <form className="inv-edit-box" onSubmit={handleSubmit} noValidate>
      <h3>Sửa dòng {line.line_no} · lô {line.batch_code}</h3>
      {locked && (
        <p className="inv-muted">
          Lô đã được xuất một phần nên không sửa được nguyên liệu, đơn vị và số lượng.
        </p>
      )}
      <div className="inv-form inv-form--row">
        <label className="inv-field">
          <span>Nguyên liệu</span>
          {ingredients.status === 'ready' ? (
            <IngredientPicker
              label="Nguyên liệu"
              ingredients={ingredients.items}
              value={form.ingredientId}
              disabled={locked}
              onChange={(item) => set({ ingredientId: item?.id ?? null, unit: item?.base_unit ?? form.unit })}
            />
          ) : (
            <input value={line.ingredient_name} disabled aria-label="Nguyên liệu" />
          )}
        </label>
        <Field
          label="Số lượng"
          value={form.quantity}
          onChange={(event) => set({ quantity: event.target.value })}
          inputMode="decimal"
          disabled={locked}
        />
        <SelectField label="Đơn vị" value={form.unit} onChange={(event) => set({ unit: event.target.value })} disabled={locked}>
          {units.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
        </SelectField>
        <Field label="NSX" type="date" max={today} value={form.nsx} onChange={(event) => set({ nsx: event.target.value })} />
        <Field label="HSD" type="date" value={form.hsd} onChange={(event) => set({ hsd: event.target.value })} />
        <Field label="Giá tiền (đ)" value={form.amount} onChange={(event) => set({ amount: event.target.value })} inputMode="decimal" />
      </div>
      <Field
        label="Lý do sửa (bắt buộc)"
        multiline
        value={form.reason}
        onChange={(event) => set({ reason: event.target.value })}
        maxLength={500}
        required
      />
      {error && <p role="alert" className="inv-error">{error}</p>}
      <div className="inv-inline">
        <button type="submit" className="inv-primary" disabled={saving}>Lưu thay đổi</button>
        <button type="button" onClick={onCancel}>Thôi</button>
      </div>
    </form>
  );
}

function SupplierEditForm({ receipt, onSaved, onCancel }) {
  const suppliers = useList(suppliersApi.list, 'suppliers');
  const [supplierId, setSupplierId] = useState(String(receipt.supplier_id));
  const [reason, setReason] = useState('');
  const { saving, error, setError, submit } = useSubmit();

  async function handleSubmit(event) {
    event.preventDefault();
    if (Number(supplierId) === receipt.supplier_id) return setError('Chọn nhà cung cấp khác với hiện tại.');
    if (!reason.trim()) return setError('Ghi lý do đổi nhà cung cấp.');
    const ok = await submit(() => receiptsApi.update(receipt.id, { supplier_id: Number(supplierId), reason: reason.trim() }));
    if (ok) onSaved();
  }

  return (
    <form className="inv-edit-box" onSubmit={handleSubmit} noValidate>
      <h3>Đổi nhà cung cấp của phiếu {receipt.code}</h3>
      <div className="inv-form inv-form--row">
        <SelectField label="Nhà cung cấp" value={supplierId} onChange={(event) => setSupplierId(event.target.value)}>
          {suppliers.items
            .filter((supplier) => supplier.is_active || supplier.id === receipt.supplier_id)
            .map((supplier) => (
              <option key={supplier.id} value={supplier.id}>{supplier.name} ({supplier.code})</option>
            ))}
        </SelectField>
      </div>
      <Field label="Lý do (bắt buộc)" multiline value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} />
      {error && <p role="alert" className="inv-error">{error}</p>}
      <div className="inv-inline">
        <button type="submit" className="inv-primary" disabled={saving}>Lưu</button>
        <button type="button" onClick={onCancel}>Thôi</button>
      </div>
    </form>
  );
}

function CancelForm({ receipt, onSaved, onCancel }) {
  const [reason, setReason] = useState('');
  const { saving, error, setError, submit } = useSubmit();

  async function handleSubmit(event) {
    event.preventDefault();
    if (!reason.trim()) return setError('Ghi lý do hủy phiếu.');
    const ok = await submit(() => receiptsApi.cancel(receipt.id, { reason: reason.trim() }));
    if (ok) onSaved();
  }

  return (
    <form className="inv-edit-box inv-edit-box--danger" onSubmit={handleSubmit} noValidate>
      <h3>Hủy phiếu {receipt.code}</h3>
      <p>
        Toàn bộ {receipt.lines.length} lô của phiếu sẽ rời khỏi kho. Phiếu vẫn được lưu lại với trạng thái
        “Đã hủy” và không sửa được nữa.
      </p>
      <Field label="Lý do hủy (bắt buộc)" multiline value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} />
      {error && <p role="alert" className="inv-error">{error}</p>}
      <div className="inv-inline">
        <button type="submit" className="inv-danger" disabled={saving}>Xác nhận hủy phiếu</button>
        <button type="button" onClick={onCancel}>Thôi</button>
      </div>
    </form>
  );
}

function History({ history }) {
  if (history.status !== 'ready' || history.items.length === 0) return null;
  return (
    <section className="inv-history" aria-labelledby="receipt-history-heading">
      <h3 id="receipt-history-heading">Lịch sử thao tác</h3>
      <ol>
        {history.items.map((entry) => (
          <li key={entry.id}>
            <p className="inv-history-head">
              <strong>{ACTION_LABELS[entry.action] ?? entry.action}</strong>
              {entry.entity_type === 'receipt_detail' && <span className="inv-code">{entry.entity_code}</span>}
              <span className="inv-muted">
                {formatDate(entry.occurred_at)} {formatTime(entry.occurred_at)}
                {entry.staff_id !== null && ` · ${formatStaff(entry.staff_id)}`}
              </span>
            </p>
            {entry.action === 'create' ? (
              <p className="inv-muted">
                {entry.changes.after.lines.length} dòng, tổng {formatMoney(entry.changes.after.total_amount)}
              </p>
            ) : (
              <ul className="inv-history-changes">
                {Object.keys(entry.changes.after ?? {}).filter((key) => !key.endsWith('_id')).map((key) => (
                  <li key={key}>
                    {CHANGE_LABELS[key] ?? key}: {formatChangeValue(key, entry.changes.before?.[key])} →{' '}
                    <strong>{formatChangeValue(key, entry.changes.after[key])}</strong>
                  </li>
                ))}
              </ul>
            )}
            {entry.reason && <p className="inv-history-reason">Lý do: {entry.reason}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
