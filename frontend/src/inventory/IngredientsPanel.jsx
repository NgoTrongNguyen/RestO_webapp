import { useState } from 'react';
import { formatQuantity, ingredientsApi, quantityInput, toDecimalString } from './api.js';
import { ActiveBadge, Dialog, Field, ListState, UsageNote, useList, useSubmit } from './shared.jsx';
import UnitConversionsDialog from './UnitConversions.jsx';

export default function IngredientsPanel() {
  const ingredients = useList(ingredientsApi.list, 'ingredients');
  const [editing, setEditing] = useState(null); // null: đóng, {}: thêm mới, ingredient: sửa
  const [conversionsFor, setConversionsFor] = useState(null);
  const { saving, error, submit } = useSubmit();

  async function toggleActive(ingredient) {
    const ok = await submit(() => ingredientsApi.update(ingredient.id, { is_active: !ingredient.is_active }));
    if (ok) ingredients.reload();
  }

  async function remove(ingredient) {
    const question = `Xóa hẳn nguyên liệu ${ingredient.name} (${ingredient.code}) cùng các hệ số quy đổi của nó?\n`
      + 'Chưa có phiếu nhập nào dùng nguyên liệu này nên xóa sẽ không để lại lịch sử.';
    if (!window.confirm(question)) return;
    const ok = await submit(() => ingredientsApi.remove(ingredient.id));
    if (ok) ingredients.reload();
  }

  return (
    <section className="panel" aria-labelledby="ingredients-heading">
      <div className="inv-toolbar">
        <h2 id="ingredients-heading">Danh mục nguyên liệu</h2>
        <button type="button" className="inv-primary" onClick={() => setEditing({})}>+ Thêm nguyên liệu</button>
      </div>
      <UsageNote />
      {error && <p role="alert" className="inv-error">{error}</p>}

      <ListState list={ingredients} empty="Chưa có nguyên liệu nào.">
        {(items) => (
          <div className="inv-table-wrap">
            <table className="inv-table">
              <thead>
                <tr>
                  <th>Mã</th>
                  <th>Tên</th>
                  <th>Đơn vị chuẩn</th>
                  <th className="inv-number">Tồn tối thiểu</th>
                  <th className="inv-number">Tồn hiện tại</th>
                  <th>Trạng thái</th>
                  <th><span className="visually-hidden">Thao tác</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map((ingredient) => (
                  <tr key={ingredient.id} className={ingredient.is_active ? '' : 'inv-row--inactive'}>
                    <td className="inv-code">{ingredient.code}</td>
                    <td className="inv-name">{ingredient.name}</td>
                    <td>{ingredient.base_unit}</td>
                    <td className="inv-number">{formatQuantity(ingredient.min_stock_level)}</td>
                    <td className="inv-number">{formatQuantity(ingredient.current_stock)}</td>
                    <td><ActiveBadge active={ingredient.is_active} /></td>
                    <td>
                      <div className="inv-actions">
                        <button type="button" onClick={() => setConversionsFor(ingredient)}>Quy đổi</button>
                        <button type="button" onClick={() => setEditing(ingredient)}>Sửa</button>
                        <button type="button" onClick={() => toggleActive(ingredient)} disabled={saving}>
                          {ingredient.is_active ? 'Ngừng dùng' : 'Dùng lại'}
                        </button>
                        {!ingredient.in_use && (
                          <button type="button" className="inv-danger" onClick={() => remove(ingredient)} disabled={saving}>
                            Xóa
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ListState>

      {editing && (
        <IngredientFormDialog
          ingredient={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            ingredients.reload();
          }}
        />
      )}
      {conversionsFor && (
        <UnitConversionsDialog ingredient={conversionsFor} onClose={() => setConversionsFor(null)} />
      )}
    </section>
  );
}

function IngredientFormDialog({ ingredient, onClose, onSaved }) {
  const [form, setForm] = useState({
    code: ingredient?.code ?? '',
    name: ingredient?.name ?? '',
    base_unit: ingredient?.base_unit ?? '',
    min_stock_level: ingredient ? quantityInput(ingredient.min_stock_level) : '0',
  });
  const { saving, error, setError, submit } = useSubmit();
  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  async function handleSubmit(event) {
    event.preventDefault();
    const minStock = toDecimalString(form.min_stock_level);
    if (minStock === null) {
      setError('Mức tồn tối thiểu phải là số không âm, ví dụ 5 hoặc 2,5.');
      return;
    }
    const body = { name: form.name, base_unit: form.base_unit, min_stock_level: minStock };
    const ok = await submit(() =>
      ingredient
        ? ingredientsApi.update(ingredient.id, body)
        : ingredientsApi.create({ ...body, code: form.code.trim() || null }),
    );
    if (ok) onSaved();
  }

  return (
    <Dialog title={ingredient ? `Sửa nguyên liệu ${ingredient.code}` : 'Thêm nguyên liệu'} onClose={onClose} size="small">
      <form className="inv-form" onSubmit={handleSubmit}>
        {ingredient?.in_use && (
          <p className="inv-note">
            Nguyên liệu đã có trong phiếu nhập: không đổi được đơn vị chuẩn, mọi thay đổi khác sẽ được ghi vào lịch sử.
          </p>
        )}
        <Field
          label="Mã"
          value={form.code}
          onChange={update('code')}
          placeholder="Để trống để tự sinh (NL01…)"
          disabled={Boolean(ingredient)}
          maxLength={20}
        />
        <Field label="Tên nguyên liệu" value={form.name} onChange={update('name')} required maxLength={200} autoFocus />
        <Field
          label="Đơn vị chuẩn"
          value={form.base_unit}
          onChange={update('base_unit')}
          placeholder="kg, lít, quả…"
          required
          maxLength={30}
          disabled={Boolean(ingredient?.in_use)}
          hint="Tồn kho, giá bình quân và công thức món đều tính theo đơn vị này."
        />
        <Field
          label="Mức tồn tối thiểu"
          value={form.min_stock_level}
          onChange={update('min_stock_level')}
          inputMode="decimal"
          required
          hint="Cảnh báo đỏ khi tồn hiện tại nhỏ hơn hoặc bằng mức này."
        />
        {error && <p role="alert" className="inv-error">{error}</p>}
        <div className="inv-inline inv-form-actions">
          <button type="button" onClick={onClose}>Hủy</button>
          <button type="submit" className="inv-primary" disabled={saving}>{ingredient ? 'Lưu thay đổi' : 'Thêm'}</button>
        </div>
      </form>
    </Dialog>
  );
}
