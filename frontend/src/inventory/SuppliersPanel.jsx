import { useState } from 'react';
import { suppliersApi } from './api.js';
import { ActiveBadge, Dialog, Field, ListState, UsageNote, useList, useSubmit } from './shared.jsx';

export default function SuppliersPanel() {
  const suppliers = useList(suppliersApi.list, 'suppliers');
  const [editing, setEditing] = useState(null); // null: đóng, {}: thêm mới, supplier: sửa
  const { saving, error, submit } = useSubmit();

  async function toggleActive(supplier) {
    const ok = await submit(() => suppliersApi.update(supplier.id, { is_active: !supplier.is_active }));
    if (ok) suppliers.reload();
  }

  async function remove(supplier) {
    const question = `Xóa hẳn nhà cung cấp ${supplier.name} (${supplier.code})?\n`
      + 'Chưa có phiếu nhập nào dùng nhà cung cấp này nên xóa sẽ không để lại lịch sử.';
    if (!window.confirm(question)) return;
    const ok = await submit(() => suppliersApi.remove(supplier.id));
    if (ok) suppliers.reload();
  }

  return (
    <section className="panel" aria-labelledby="suppliers-heading">
      <div className="inv-toolbar">
        <h2 id="suppliers-heading">Nhà cung cấp</h2>
        <button type="button" className="inv-primary" onClick={() => setEditing({})}>+ Thêm nhà cung cấp</button>
      </div>
      <UsageNote />
      {error && <p role="alert" className="inv-error">{error}</p>}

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
                    <td className="inv-code">{supplier.code}</td>
                    <td className="inv-name">{supplier.name}</td>
                    <td className="inv-nowrap">{supplier.phone ?? '—'}</td>
                    <td>{supplier.address ?? '—'}</td>
                    <td><ActiveBadge active={supplier.is_active} /></td>
                    <td>
                      <div className="inv-actions">
                        <button type="button" onClick={() => setEditing(supplier)}>Sửa</button>
                        <button type="button" onClick={() => toggleActive(supplier)} disabled={saving}>
                          {supplier.is_active ? 'Ngừng dùng' : 'Dùng lại'}
                        </button>
                        {!supplier.in_use && (
                          <button type="button" className="inv-danger" onClick={() => remove(supplier)} disabled={saving}>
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
        <SupplierFormDialog
          supplier={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            suppliers.reload();
          }}
        />
      )}
    </section>
  );
}

function SupplierFormDialog({ supplier, onClose, onSaved }) {
  const [form, setForm] = useState({
    code: supplier?.code ?? '',
    name: supplier?.name ?? '',
    phone: supplier?.phone ?? '',
    address: supplier?.address ?? '',
  });
  const { saving, error, submit } = useSubmit();
  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  async function handleSubmit(event) {
    event.preventDefault();
    const body = { name: form.name, phone: form.phone, address: form.address };
    const ok = await submit(() =>
      supplier
        ? suppliersApi.update(supplier.id, body)
        : suppliersApi.create({ ...body, code: form.code.trim() || null }),
    );
    if (ok) onSaved();
  }

  return (
    <Dialog title={supplier ? `Sửa nhà cung cấp ${supplier.code}` : 'Thêm nhà cung cấp'} onClose={onClose} size="small">
      <form className="inv-form" onSubmit={handleSubmit}>
        {supplier?.in_use && (
          <p className="inv-note">Nhà cung cấp đã có trong phiếu nhập: mọi thay đổi sẽ được ghi vào lịch sử.</p>
        )}
        <Field
          label="Mã"
          value={form.code}
          onChange={update('code')}
          placeholder="Để trống để tự sinh (NCC01…)"
          disabled={Boolean(supplier)}
          maxLength={20}
        />
        <Field label="Tên nhà cung cấp" value={form.name} onChange={update('name')} required maxLength={200} autoFocus />
        <Field label="Số điện thoại" value={form.phone} onChange={update('phone')} type="tel" maxLength={500} />
        <Field label="Địa chỉ" value={form.address} onChange={update('address')} maxLength={500} />
        {error && <p role="alert" className="inv-error">{error}</p>}
        <div className="inv-inline inv-form-actions">
          <button type="button" onClick={onClose}>Hủy</button>
          <button type="submit" className="inv-primary" disabled={saving}>{supplier ? 'Lưu thay đổi' : 'Thêm'}</button>
        </div>
      </form>
    </Dialog>
  );
}
