import { useState } from 'react';
import { ITEM_STATUS, displayError } from './api.js';

export default function MenuItemForm({ categories, item, submitLabel, pending, onSubmit, onCancel }) {
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError('');
    try {
      await onSubmit({
        category_id: Number(data.get('category_id')),
        name: String(data.get('name')).trim(),
        price: String(data.get('price')).trim(),
        description: String(data.get('description')).trim() || null,
        image_url: String(data.get('image_url')).trim() || null,
        status: String(data.get('status')),
        is_recommended: data.get('is_recommended') === 'on',
      });
      if (!item) form.reset();
    } catch (failure) {
      setError(displayError(failure));
    }
  }

  return (
    <form className="account-form menu-item-form" onSubmit={submit}>
      <fieldset disabled={pending}>
        {error && <p className="account-error" role="alert">{error}</p>}
        <label>
          Danh mục
          <select name="category_id" defaultValue={item?.category_id ?? categories[0]?.id ?? ''} required>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
        </label>
        <label>
          Tên món
          <input name="name" defaultValue={item?.name ?? ''} required maxLength={100} />
        </label>
        <label>
          Giá bán (đ)
          <input name="price" type="number" min="0.01" step="0.01" defaultValue={item?.price ?? ''} required />
        </label>
        <label>
          Mô tả
          <textarea name="description" defaultValue={item?.description ?? ''} maxLength={500} rows={2} />
        </label>
        <label>
          Hình ảnh (URL)
          <input name="image_url" type="url" defaultValue={item?.image_url ?? ''} maxLength={500}
            placeholder="https://…" />
        </label>
        <label>
          Trạng thái
          <select name="status" defaultValue={item?.status ?? 'available'}>
            {Object.entries(ITEM_STATUS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label className="menu-checkbox">
          <input
            type="checkbox"
            name="is_recommended"
            defaultChecked={Boolean(item?.is_recommended)}
          />
          <span>Món gợi ý</span>
        </label>
        <div className="menu-form-actions">
          <button type="submit" className="account-primary">{pending ? 'Đang lưu…' : submitLabel}</button>
          {onCancel && <button type="button" disabled={pending} onClick={onCancel}>Hủy</button>}
        </div>
      </fieldset>
    </form>
  );
}
