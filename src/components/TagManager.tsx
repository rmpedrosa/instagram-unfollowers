import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Tag, TAG_COLORS, TagStore } from "../model/tags";
import { Language, t } from "../utils/i18n";
import { radioGroupKeyDown, useFocusTrap } from "../utils/a11y";
import { createTag, deleteTag, TAG_NAME_MAX_LENGTH, updateTag } from "../utils/tags";
import { Popover } from "./Popover";
import { TagDot } from "./TagPicker";

interface TagManagerProps {
  readonly tagStore: TagStore;
  readonly onChange: (store: TagStore) => void;
  // Accounts per tag among the scanned results.
  readonly counts: Readonly<Record<string, number>>;
  readonly onClose: () => void;
  readonly lang: Language;
}

const TagRow = ({ tag, count, store, onChange, lang }: {
  readonly tag: Tag;
  readonly count: number;
  readonly store: TagStore;
  readonly onChange: (store: TagStore) => void;
  readonly lang: Language;
}) => {
  const [name, setName] = useState(tag.name);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  useEffect(() => setName(tag.name), [tag.name]);

  const commitName = () => {
    const taken = store.tags.some(other => other.id !== tag.id && other.name.toLowerCase() === name.trim().toLowerCase());
    if (!name.trim() || taken) {
      setName(tag.name);
      return;
    }
    if (name.trim() !== tag.name) {
      onChange(updateTag(store, tag.id, { name }));
    }
  };

  if (confirmingDelete) {
    return (
      <div className="tm-row is-confirming">
        <span className="tm-confirm-text">
          {count > 0 ? t(lang, "tagDeleteConfirmCount", tag.name, count) : t(lang, "tagDeleteConfirm", tag.name)}
        </span>
        <button type="button" className="ws-btn ws-btn-ghost" onClick={() => setConfirmingDelete(false)}>{t(lang, "cancel")}</button>
        <button type="button" className="ws-btn ws-btn-danger" onClick={() => onChange(deleteTag(store, tag.id))}>{t(lang, "tagDelete")}</button>
      </div>
    );
  }

  return (
    <div className="tm-row">
      <Popover
        triggerClassName="tm-color"
        title={t(lang, "tagColor")}
        label={<TagDot color={tag.color} />}
      >
        {close => (
          <div className="tm-palette" role="radiogroup" aria-label={t(lang, "tagColor")}>
            {TAG_COLORS.map(color => (
              <button
                key={color}
                type="button"
                role="radio"
                aria-checked={color === tag.color}
                aria-label={color}
                tabIndex={color === tag.color ? 0 : -1}
                className={color === tag.color ? "tm-swatch is-active" : "tm-swatch"}
                onClick={() => {
                  onChange(updateTag(store, tag.id, { color }));
                  close();
                }}
                onKeyDown={(event: React.KeyboardEvent<HTMLButtonElement>) =>
                  radioGroupKeyDown(event, TAG_COLORS, tag.color, next => onChange(updateTag(store, tag.id, { color: next })))
                }
              >
                <TagDot color={color} />
              </button>
            ))}
          </div>
        )}
      </Popover>
      <input
        className="ws-input tm-name"
        type="text"
        value={name}
        maxLength={TAG_NAME_MAX_LENGTH}
        aria-label={t(lang, "tagName")}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.currentTarget.value)}
        onBlur={commitName}
        onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
          if (e.key === "Enter") {
            e.currentTarget.blur();
          }
        }}
      />
      <span className="tm-count">{count === 1 ? t(lang, "tagAccountCountOne") : t(lang, "tagAccountCount", count)}</span>
      <label className="tm-protect" title={t(lang, "tagProtectHint")}>
        <input
          type="checkbox"
          checked={tag.protected}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(updateTag(store, tag.id, { protected: e.currentTarget.checked }))}
        />
        {t(lang, "tagProtect")}
      </label>
      <button type="button" className="ws-btn ws-btn-ghost is-danger tm-delete" onClick={() => setConfirmingDelete(true)}>
        {t(lang, "tagDelete")}
      </button>
    </div>
  );
};

// Sheet to create, rename, recolour, protect and delete tags. Changes apply at once.
export const TagManager = ({ tagStore, onChange, counts, onClose, lang }: TagManagerProps) => {
  const [newName, setNewName] = useState("");
  const sheetRef = useRef<HTMLDivElement>(null);
  useFocusTrap(sheetRef);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // A colour palette open inside the sheet closes first.
      if (event.key === "Escape" && !document.querySelector(".popover-panel")) {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const addTag = () => {
    if (!newName.trim()) {
      return;
    }
    onChange(createTag(tagStore, newName).store);
    setNewName("");
  };

  const sheet = (
    <div
      className="sheet-backdrop"
      onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div ref={sheetRef} className="sheet tm-sheet" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="iu-tags-title">
        <header className="sheet-head">
          <h2 id="iu-tags-title">{t(lang, "tagsTitle")}</h2>
          <button type="button" className="sheet-close" aria-label={t(lang, "close")} title={t(lang, "close")} onClick={onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>
        <div className="sheet-body">
          <section className="sheet-section">
            <p className="sheet-hint">{t(lang, "tagsHint")}</p>
            <div className="tm-new">
              <input
                className="ws-input"
                type="text"
                value={newName}
                maxLength={TAG_NAME_MAX_LENGTH}
                placeholder={t(lang, "tagCreatePlaceholder")}
                aria-label={t(lang, "tagCreatePlaceholder")}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewName(e.currentTarget.value)}
                onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                  if (e.key === "Enter") {
                    addTag();
                  }
                }}
              />
              <button type="button" className="ws-btn ws-btn-primary" disabled={!newName.trim()} onClick={addTag}>
                {t(lang, "tagAdd")}
              </button>
            </div>
          </section>
          <section className="sheet-section">
            {tagStore.tags.length === 0 ? (
              <p className="sheet-hint">{t(lang, "tagNoneYet")}</p>
            ) : (
              <div className="tm-list">
                {tagStore.tags.map(tag => (
                  <TagRow key={tag.id} tag={tag} count={counts[tag.id] ?? 0} store={tagStore} onChange={onChange} lang={lang} />
                ))}
              </div>
            )}
          </section>
        </div>
        <footer className="sheet-foot">
          <button type="button" className="ws-btn ws-btn-primary" onClick={onClose}>{t(lang, "done")}</button>
        </footer>
      </div>
    </div>
  );

  return createPortal(sheet, document.getElementById("main") ?? document.body);
};
