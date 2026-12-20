import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Utensils } from 'lucide-react';
import { displayError, formatMoney, ITEM_STATUS, menuApi } from './api.js';
import MenuItemForm from './MenuItemForm.jsx';
import './menu.css';

function CategoryPanel({ categories, canWrite, pending, perform }) {
  return (
    <section className="panel menu-categories" aria-labelledby="categories-heading">
      <div className="panel-header">
        <h2 id="categories-heading">Danh mục</h2>
        <span className="status">{categories.length} danh mục</span>
      </div>
      {canWrite && (
        <details className="account-create menu-add-category">
          <summary>Thêm danh mục</summary>
          <form
            className="account-form"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const name = String(new FormData(form).get('name')).trim();
              if (!name) return;
              void perform('/categories', 'POST', { name }, 'Đã thêm danh mục.').then(
                (ok) => ok && form.reset(),
              );
            }}
          >
            <fieldset disabled={pending}>
              <label>Tên danh mục<input name="name" required maxLength={100} placeholder="Ví dụ: Khai vị" /></label>
              <button type="submit" className="account-primary">Thêm danh mục</button>
            </fieldset>
          </form>
        </details>
      )}
      {categories.length === 0 && <p>Chưa có danh mục nào.</p>}
      <ul className="menu-category-list">
        {categories.map((category) => (
          <li className="menu-category-row" key={category.id}>
            <div>
              <strong>{category.name}</strong>
              <span>{category.item_count} món</span>
            </div>
            {canWrite && (
              <div className="menu-category-actions">
                <details>
                  <summary>Đổi tên</summary>
                  <form
                    className="account-form"
                    key={category.name}
                    onSubmit={(event) => {
                      event.preventDefault();
                      const form = event.currentTarget;
                      const name = String(new FormData(form).get('name')).trim();
                      if (!name) return;
                      void perform(`/categories/${category.id}`, 'PUT', { name }, 'Đã đổi tên danh mục.');
                    }}
                  >
                    <fieldset disabled={pending}>
                      <label>Tên mới<input name="name" defaultValue={category.name} required maxLength={100} /></label>
                      <button type="submit">Lưu</button>
                    </fieldset>
                  </form>
                </details>
                <button
                  type="button"
                  className="account-danger"
                  disabled={pending || category.item_count > 0}
                  title={category.item_count > 0 ? 'Hãy xóa hoặc chuyển các món trước.' : undefined}
                  onClick={() => {
                    if (window.confirm(`Xóa danh mục ${category.name}?`)) {
                      void perform(`/categories/${category.id}`, 'DELETE', undefined, 'Đã xóa danh mục.');
                    }
                  }}
                >Xóa</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ItemRow({ item, categories, canWrite, canStatus, pending, perform }) {
  const [editing, setEditing] = useState(false);

  return (
    <li className="menu-item">
      <div className="menu-item-head">
        <div className="menu-item-main">
          {item.image_url ? (
            <img className="menu-item-image" src={item.image_url} alt="" loading="lazy" />
          ) : <span className="menu-item-image menu-item-image--placeholder" aria-hidden="true"><Utensils size={25} /></span>}
          <div className="menu-item-text">
            <div className="menu-item-heading">
              <strong>{item.name}</strong>
              <span className="menu-item-price">{formatMoney(item.price)}</span>
              {item.is_recommended && (
                <span className="menu-badge--recommended">Gợi ý</span>
              )}
            </div>
            {item.description && <p className="menu-item-description">{item.description}</p>}
            <span className={`menu-status menu-status--${item.status}`}>{ITEM_STATUS[item.status]}</span>
          </div>
        </div>
        <div className="menu-item-actions">
          {canStatus && (
            <label className="menu-status-select">
              Trạng thái
              <select
                key={item.status}
                defaultValue={item.status}
                disabled={pending}
                onChange={(event) => {
                  void perform(
                    `/items/${item.id}/status`, 'PATCH', { status: event.target.value },
                    'Đã cập nhật trạng thái món.',
                  );
                }}
              >
                {Object.entries(ITEM_STATUS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
          )}
          {canWrite && (
            <>
              <button type="button" disabled={pending} onClick={() => setEditing((open) => !open)}>
                {editing ? 'Đóng' : 'Sửa'}
              </button>
              <button
                type="button"
                className="account-danger"
                disabled={pending}
                onClick={() => {
                  if (window.confirm(`Xóa món ${item.name} khỏi thực đơn?`)) {
                    void perform(`/items/${item.id}`, 'DELETE', undefined, 'Đã xóa món ăn.');
                  }
                }}
              >Xóa</button>
            </>
          )}
        </div>
      </div>
      {canWrite && editing && (
        <div className="menu-edit-panel">
          <MenuItemForm
            key={item.updated_at}
            categories={categories}
            item={item}
            submitLabel="Lưu món"
            pending={pending}
            onCancel={() => setEditing(false)}
            onSubmit={async (payload) => {
              const saved = await perform(`/items/${item.id}`, 'PUT', payload, 'Đã cập nhật món ăn.');
              if (saved) setEditing(false);
            }}
          />
        </div>
      )}
    </li>
  );
}

export default function MenuPage({ account, refreshAccount }) {
  const canWrite = account.permissions.includes('menu:write');
  const canStatus = canWrite || account.permissions.includes('menu:status');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const [version, setVersion] = useState(0);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    const controller = new AbortController();
    menuApi('', { signal: controller.signal }).then(
      (payload) => {
        if (!controller.signal.aborted) setData(payload);
      },
      (failure) => {
        if (controller.signal.aborted) return;
        if (failure.status === 401) void refreshAccount().catch(() => {});
        setError(displayError(failure));
      },
    );
    return () => controller.abort();
  }, [version, refreshAccount]);

  async function perform(path, method, body, successMessage) {
    setPending(true);
    setError('');
    setNotice('');
    try {
      await menuApi(path, { method, body });
      if (successMessage) setNotice(successMessage);
      setVersion((previous) => previous + 1);
      return true;
    } catch (failure) {
      if (failure.status === 401) void refreshAccount().catch(() => {});
      setError(displayError(failure));
      return false;
    } finally {
      setPending(false);
    }
  }

  const categories = data?.categories ?? [];
  const items = data?.items ?? [];
  const activeFilter = filter === 'all' || categories.some((category) => category.id === filter)
    ? filter : 'all';
  const groups = categories
    .filter((category) => activeFilter === 'all' || category.id === activeFilter)
    .map((category) => ({
      category,
      items: items.filter((item) => item.category_id === category.id),
    }));
  const availableCount = items.filter((item) => item.status === 'available').length;

  return (
    <>
      <p className="module-code">UC1</p>
      <h1>Thực đơn và danh mục</h1>
      <p className="module-summary">
        Thêm, sửa, xóa món ăn và danh mục; cập nhật giá và trạng thái phục vụ để nhân viên
        gọi món chính xác.
      </p>

      {error && (
        <div className="account-error" role="alert">
          {error}
          {!data && (
            <button className="account-link" type="button" onClick={() => {
              setError('');
              setVersion((previous) => previous + 1);
            }}>Thử lại</button>
          )}
        </div>
      )}
      {notice && <p className="account-notice" role="status">{notice}</p>}
      {!data && !error && <p role="status">Đang tải thực đơn…</p>}

      {data && (
        <div className="menu-layout">
          <CategoryPanel
            categories={categories}
            canWrite={canWrite}
            pending={pending}
            perform={perform}
          />

          <section className="panel menu-items" aria-labelledby="items-heading">
            <div className="panel-header">
              <h2 id="items-heading">Món ăn</h2>
              <span className="status">{availableCount}/{items.length} đang phục vụ</span>
            </div>

            <div className="menu-filters" role="group" aria-label="Lọc theo danh mục">
              <button
                type="button"
                className={activeFilter === 'all' ? 'menu-filter menu-filter--active' : 'menu-filter'}
                aria-pressed={activeFilter === 'all'}
                onClick={() => setFilter('all')}
              >Tất cả</button>
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className={activeFilter === category.id ? 'menu-filter menu-filter--active' : 'menu-filter'}
                  aria-pressed={activeFilter === category.id}
                  onClick={() => setFilter(category.id)}
                >{category.name}</button>
              ))}
            </div>

            {canWrite && (categories.length > 0 ? (
              <details className="account-create menu-add-item">
                <summary>Thêm món</summary>
                <MenuItemForm
                  categories={categories}
                  submitLabel="Thêm món"
                  pending={pending}
                  onSubmit={(payload) => perform('/items', 'POST', payload, 'Đã thêm món ăn.')}
                />
              </details>
            ) : (
              <p className="menu-hint">Hãy tạo danh mục trước khi thêm món.</p>
            ))}

            {activeFilter !== 'all' && (
              <p className="menu-hint">
                Đang xem danh mục “{categories.find((category) => category.id === activeFilter)?.name}”.
                {' '}<button type="button" className="account-link" onClick={() => setFilter('all')}>Bỏ lọc</button>
              </p>
            )}

            {groups.every((group) => group.items.length === 0) && (
              <p className="menu-hint">Chưa có món ăn trong thực đơn.</p>
            )}

            {groups.map(({ category, items: categoryItems }) => categoryItems.length > 0 && (
              <section className="menu-group" key={category.id} aria-labelledby={`group-${category.id}`}>
                <h3 id={`group-${category.id}`}>{category.name}</h3>
                <ul className="menu-item-list">
                  {categoryItems.map((item) => (
                    <ItemRow
                      key={item.id}
                      item={item}
                      categories={categories}
                      canWrite={canWrite}
                      canStatus={canStatus}
                      pending={pending}
                      perform={perform}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </section>
        </div>
      )}

      <p className="menu-back"><Link className="back-link" to="/">← Tất cả phân hệ</Link></p>
    </>
  );
}
