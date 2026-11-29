import { useState } from 'react';
import { formatFactor, toDecimalString, unitConversionsApi } from './api.js';
import { ActiveBadge, Dialog, Field, ListState, useList, useSubmit } from './shared.jsx';

const EMPTY_FORM = { unit: '', factor: '' };

export default function UnitConversionsDialog({ ingredient, onClose }) {
  const conversions = useList((signal) => unitConversionsApi.list(ingredient.id, signal), ingredient.id);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const { saving, error, setError, submit } = useSubmit();

  function startEdit(conversion) {
    setEditing(conversion);
    setForm({ unit: conversion.unit, factor: formatFactor(conversion.factor).replace(/\./g, '') });
    setError('');
  }

  function resetForm() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const factor = toDecimalString(form.factor);
    if (factor === null || Number(factor) <= 0) {
      setError('Hệ số phải là số lớn hơn 0, ví dụ 10 hoặc 0,5.');
      return;
    }
    const body = { unit: form.unit, factor };
    const ok = await submit(() =>
      editing
        ? unitConversionsApi.update(editing.id, body)
        : unitConversionsApi.create({ ...body, ingredient_id: ingredient.id }),
    );
    if (ok) {
      resetForm();
      conversions.reload();
    }
  }

  async function toggleActive(conversion) {
    const ok = await submit(() => unitConversionsApi.update(conversion.id, { is_active: !conversion.is_active }));
    if (ok) conversions.reload();
  }

  async function remove(conversion) {
    if (!window.confirm(`Xóa hệ số 1 ${conversion.unit} = ${formatFactor(conversion.factor)} ${conversion.base_unit}?`)) return;
    const ok = await submit(() => unitConversionsApi.remove(conversion.id));
    if (ok) {
      if (editing?.id === conversion.id) resetForm();
      conversions.reload();
    }
  }

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  return (
    <Dialog title={`Quy đổi đơn vị: ${ingredient.name}`} onClose={onClose} size="medium">
      <div className="inv-form">
        <p className="inv-muted">
          Đơn vị chuẩn: <strong>{ingredient.base_unit}</strong>. Nhập kho bằng đơn vị khác thì bắt buộc phải có hệ số
          quy đổi đang dùng ở đây. Hệ số đã dùng trong phiếu nhập thì không xóa hay đổi tên đơn vị được.
        </p>

        <ListState list={conversions} empty="Chưa có hệ số quy đổi nào.">
          {(items) => (
            <ul className="inv-conversion-list">
              {items.map((conversion) => (
                <li key={conversion.id} className={conversion.is_active ? '' : 'inv-row--inactive'}>
                  <span className="inv-code">{conversion.code}</span>
                  <span>
                    1 {conversion.unit} = <strong>{formatFactor(conversion.factor)}</strong> {conversion.base_unit}
                  </span>
                  <ActiveBadge active={conversion.is_active} />
                  <span className="inv-actions">
                    <button type="button" onClick={() => startEdit(conversion)}>Sửa</button>
                    <button type="button" onClick={() => toggleActive(conversion)} disabled={saving}>
                      {conversion.is_active ? 'Ngừng dùng' : 'Dùng lại'}
                    </button>
                    {!conversion.in_use && (
                      <button type="button" className="inv-danger" onClick={() => remove(conversion)} disabled={saving}>
                        Xóa
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ListState>

        <form className="inv-form inv-form--row" onSubmit={handleSubmit}>
          <Field
            label="Đơn vị"
            value={form.unit}
            onChange={update('unit')}
            placeholder="thùng"
            required
            maxLength={30}
            disabled={Boolean(editing?.in_use)}
          />
          <Field
            label={`Bằng bao nhiêu ${ingredient.base_unit}`}
            value={form.factor}
            onChange={update('factor')}
            inputMode="decimal"
            placeholder="10"
            required
          />
          <div className="inv-inline">
            <button type="submit" className="inv-primary" disabled={saving}>
              {editing ? 'Lưu' : 'Thêm quy đổi'}
            </button>
            {editing && <button type="button" onClick={resetForm}>Thôi</button>}
          </div>
        </form>
        {error && <p role="alert" className="inv-error">{error}</p>}
      </div>
    </Dialog>
  );
}
