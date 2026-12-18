import { useState } from 'react';
import { suppliersApi } from './api.js';
import { ActiveBadge, Field, ListState, useList, useSubmit } from './shared.jsx';

const EMPTY_FORM = { code: '', name: '', phone: '', address: '' };

export default function SuppliersPanel() {
  const suppliers = useList(suppliersApi.list, 'suppliers');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const { saving, error, setError, submit } = useSubmit();

  function startEdit(supplier) {
    setEditing(supplier);
    setForm({ code: supplier.code, name: supplier.name, phone: supplier.phone ?? '', address: supplier.address ?? '' });
    setError('');
  }

  function resetForm() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const body = { name: form.name, phone: form.phone, address: form.address };
    const ok = await submit(() =>
      editing
        ? suppliersApi.update(editing.id, body)
        : suppliersApi.create({ ...body, code: form.code.trim() || null }),
    );
    if (ok) {
      resetForm();
      suppliers.reload();
    }
  }

  async function toggleActive(supplier) {
    const ok = await submit(() => suppliersApi.update(supplier.id, { is_active: !supplier.is_active }));
    if (ok) suppliers.reload();
  }

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  return (
    <div className="inv-layout">
      <section className="panel" aria-labelledby="suppliers-heading">
        <h2 id="suppliers-heading">Danh sách nhà cung cấp</h2>
        <ListState list={suppliers} empty="Chưa có nhà cung cấp nào.">
          {(items) => (
            <div className="inv-table-wrap">
              <table className="inv-table">
                <thead>
                  <tr>
                    <th>Mã</th>
                    <th>Tên</th>
                    <th>Điện thoại</th>
                    <th>Địa chỉ</th>
                    <th>Trạng thái</th>
                    <th><span className="visually-hidden">Thao tác</span></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((supplier) => (
                    <tr key={supplier.id} className={supplier.is_active ? '' : 'inv-row--inactive'}>
                      <td>{supplier.code}</td>
                      <td>{supplier.name}</td>
                      <td>{supplier.phone ?? '—'}</td>
                      <td>{supplier.address ?? '—'}</td>
                      <td><ActiveBadge active={supplier.is_active} /></td>
                      <td className="inv-actions">
                        <button type="button" onClick={() => startEdit(supplier)}>Sửa</button>
                        <button type="button" onClick={() => toggleActive(supplier)} disabled={saving}>
                          {supplier.is_active ? 'Ngừng dùng' : 'Dùng lại'}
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

      <section className="panel" aria-labelledby="supplier-form-heading">
        <h2 id="supplier-form-heading">{editing ? `Sửa ${editing.code}` : 'Thêm nhà cung cấp'}</h2>
        <form className="inv-form" onSubmit={handleSubmit}>
          <Field
            label="Mã"
            value={form.code}
            onChange={update('code')}
            placeholder="Để trống để tự sinh (NCC01…)"
            disabled={Boolean(editing)}
            maxLength={20}
          />
          <Field label="Tên nhà cung cấp" value={form.name} onChange={update('name')} required maxLength={200} />
          <Field label="Số điện thoại" value={form.phone} onChange={update('phone')} type="tel" maxLength={500} />
          <Field label="Địa chỉ" value={form.address} onChange={update('address')} maxLength={500} />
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
  );
}
