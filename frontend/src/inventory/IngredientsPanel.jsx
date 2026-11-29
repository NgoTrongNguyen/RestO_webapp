import { useState } from 'react';
import { formatQuantity, ingredientsApi, toDecimalString } from './api.js';
import { ActiveBadge, Field, ListState, useList, useSubmit } from './shared.jsx';
import UnitConversions from './UnitConversions.jsx';

const EMPTY_FORM = { code: '', name: '', base_unit: '', min_stock_level: '0' };

export default function IngredientsPanel() {
  const ingredients = useList(ingredientsApi.list, 'ingredients');
  const [editing, setEditing] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const { saving, error, setError, submit } = useSubmit();

  const selected = ingredients.items.find((item) => item.id === selectedId) ?? null;

  function startEdit(ingredient) {
    setEditing(ingredient);
    setForm({
      code: ingredient.code,
      name: ingredient.name,
      base_unit: ingredient.base_unit,
      min_stock_level: formatQuantity(ingredient.min_stock_level).replace(/\./g, ''),
    });
    setError('');
  }

  function resetForm() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const minStock = toDecimalString(form.min_stock_level);
    if (minStock === null) {
      setError('Mức tồn tối thiểu phải là số không âm, ví dụ 5 hoặc 2,5.');
      return;
    }
    const body = { name: form.name, base_unit: form.base_unit, min_stock_level: minStock };
    const ok = await submit(() =>
      editing
        ? ingredientsApi.update(editing.id, body)
        : ingredientsApi.create({ ...body, code: form.code.trim() || null }),
    );
    if (ok) {
      resetForm();
      ingredients.reload();
    }
  }

  async function toggleActive(ingredient) {
    const ok = await submit(() => ingredientsApi.update(ingredient.id, { is_active: !ingredient.is_active }));
    if (ok) ingredients.reload();
  }

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  return (
    <>
      <div className="inv-layout">
        <section className="panel" aria-labelledby="ingredients-heading">
          <h2 id="ingredients-heading">Danh sách nguyên liệu</h2>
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
                      <tr
                        key={ingredient.id}
                        className={[
                          ingredient.is_active ? '' : 'inv-row--inactive',
                          ingredient.id === selectedId ? 'inv-row--selected' : '',
                        ].join(' ')}
                      >
                        <td>{ingredient.code}</td>
                        <td>{ingredient.name}</td>
                        <td>{ingredient.base_unit}</td>
                        <td className="inv-number">{formatQuantity(ingredient.min_stock_level)}</td>
                        <td className="inv-number">{formatQuantity(ingredient.current_stock)}</td>
                        <td><ActiveBadge active={ingredient.is_active} /></td>
                        <td className="inv-actions">
                          <button
                            type="button"
                            onClick={() => setSelectedId(ingredient.id === selectedId ? null : ingredient.id)}
                            aria-pressed={ingredient.id === selectedId}
                          >
                            Quy đổi
                          </button>
                          <button type="button" onClick={() => startEdit(ingredient)}>Sửa</button>
                          <button type="button" onClick={() => toggleActive(ingredient)} disabled={saving}>
                            {ingredient.is_active ? 'Ngừng dùng' : 'Dùng lại'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </ListState>
        </section>

        <section className="panel" aria-labelledby="ingredient-form-heading">
          <h2 id="ingredient-form-heading">{editing ? `Sửa ${editing.code}` : 'Thêm nguyên liệu'}</h2>
          <form className="inv-form" onSubmit={handleSubmit}>
            <Field
              label="Mã"
              value={form.code}
              onChange={update('code')}
              placeholder="Để trống để tự sinh (NL01…)"
              disabled={Boolean(editing)}
              maxLength={20}
            />
            <Field label="Tên nguyên liệu" value={form.name} onChange={update('name')} required maxLength={200} />
            <Field
              label="Đơn vị chuẩn"
              value={form.base_unit}
              onChange={update('base_unit')}
              placeholder="kg, lít, quả…"
              required
              maxLength={30}
              hint="Tồn kho và công thức món tính theo đơn vị này."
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
            <div className="inv-inline">
              <button type="submit" className="inv-primary" disabled={saving}>
                {editing ? 'Lưu thay đổi' : 'Thêm'}
              </button>
              {editing && <button type="button" onClick={resetForm}>Hủy</button>}
            </div>
          </form>
        </section>
      </div>

      {selected && <UnitConversions key={selected.id} ingredient={selected} />}
    </>
  );
}
