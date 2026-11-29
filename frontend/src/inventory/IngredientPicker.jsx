import { useId, useMemo, useState } from 'react';
import { normalizeText } from './api.js';

/**
 * Ô chọn nguyên liệu có gợi ý: gõ tên hoặc mã, không cần dấu ("thit bo" ra "Thịt bò").
 * Chỉ chọn được nguyên liệu đang dùng trong danh mục.
 */
export default function IngredientPicker({ ingredients, value, onChange, label, invalid, disabled }) {
  const listId = useId();
  const selected = ingredients.find((item) => item.id === value) ?? null;
  const [text, setText] = useState(selected?.name ?? '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const matches = useMemo(() => {
    const query = normalizeText(text);
    return ingredients
      .filter((item) => item.is_active)
      .filter((item) => !query || normalizeText(item.name).includes(query) || normalizeText(item.code).includes(query))
      .slice(0, 8);
  }, [ingredients, text]);

  function choose(item) {
    onChange(item);
    setText(item.name);
    setOpen(false);
  }

  function handleInput(event) {
    const next = event.target.value;
    setText(next);
    setOpen(true);
    setActive(0);
    const exact = ingredients.find(
      (item) => item.is_active && normalizeText(item.name) === normalizeText(next),
    );
    onChange(exact ?? null);
  }

  function handleKeyDown(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(index + 1, matches.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && open && matches[active]) {
      event.preventDefault();
      choose(matches[active]);
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation();
      event.preventDefault();
      setOpen(false);
    }
  }

  const showList = open && !disabled;

  return (
    <div className="inv-picker">
      <input
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded={showList && matches.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && matches[active] ? `${listId}-${matches[active].id}` : undefined}
        aria-invalid={invalid || undefined}
        value={text}
        placeholder="Gõ tên hoặc mã…"
        disabled={disabled}
        onChange={handleInput}
        onKeyDown={handleKeyDown}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          if (selected) setText(selected.name);
        }}
        autoComplete="off"
      />
      {showList && (
        <ul id={listId} role="listbox" className="inv-picker-list">
          {matches.length === 0 && <li className="inv-picker-empty">Không có trong danh mục</li>}
          {matches.map((item, index) => (
            <li
              key={item.id}
              id={`${listId}-${item.id}`}
              role="option"
              aria-selected={index === active}
              className={index === active ? 'inv-picker-option inv-picker-option--active' : 'inv-picker-option'}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(item);
              }}
              onMouseEnter={() => setActive(index)}
            >
              <span>{item.name}</span>
              <small>{item.code} · {item.base_unit}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
