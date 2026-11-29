import { useState } from 'react';
import { formatFactor, toDecimalString, unitConversionsApi } from './api.js';
import { ActiveBadge, Field, ListState, useList, useSubmit } from './shared.jsx';

const EMPTY_FORM = { unit: '', factor: '' };

export default function UnitConversions({ ingredient }) {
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

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  return (
    <section className="panel inv-conversions" aria-labelledby="conversions-heading">
      <h2 id="conversions-heading">
        Quy đổi đơn vị: {ingredient.name} <span className="inv-muted">(đơn vị chuẩn: {ingredient.base_unit})</span>
      </h2>
      <p className="inv-muted">
        Nhập kho bằng đơn vị khác đơn vị chuẩn thì bắt buộc phải có hệ số quy đổi đang dùng ở đây.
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
                </span>
              </li>
            ))}
          </ul>
        )}
      </ListState>

      <form className="inv-form inv-form--row" onSubmit={handleSubmit}>
        <Field label="Đơn vị" value={form.unit} onChange={update('unit')} placeholder="thùng" required maxLength={30} />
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
          {editing && <button type="button" onClick={resetForm}>Hủy</button>}
        </div>
      </form>
      {error && <p role="alert" className="inv-error">{error}</p>}
    </section>
  );
}
