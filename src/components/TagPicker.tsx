import React, { useEffect, useRef, useState } from "react";
import { Tag, TagColor } from "../model/tags";
import { Language, t } from "../utils/i18n";
import { TAG_NAME_MAX_LENGTH } from "../utils/tags";

export const TagDot = ({ color }: { readonly color: TagColor }) => <span className={`tag-dot tagc-${color}`} aria-hidden="true" />;

export const TagChip = ({ tag, lang }: { readonly tag: Tag; readonly lang: Language }) => (
  <span className="tag-chip" title={tag.protected ? `${tag.name} · ${t(lang, "tagProtectedShort")}` : tag.name}>
    <TagDot color={tag.color} />
    {tag.name}
  </span>
);

export type TagState = "all" | "some" | "none";

interface TagPickerProps {
  readonly tags: readonly Tag[];
  // Whether all, some or none of the accounts being tagged have each tag.
  readonly stateOf: (tagId: string) => TagState;
  readonly onSet: (tagId: string, add: boolean) => void;
  // Creates the tag (or finds it by name) and applies it.
  readonly onCreate: (name: string) => void;
  readonly lang: Language;
}

const TagCheckbox = ({ state, onChange }: { readonly state: TagState; readonly onChange: (checked: boolean) => void }) => {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = state === "some";
    }
  }, [state]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={state === "all"}
      onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.currentTarget.checked)}
    />
  );
};

// List of tags with a checkbox each, plus a field to create a new one.
export const TagPicker = ({ tags, stateOf, onSet, onCreate, lang }: TagPickerProps) => {
  const [name, setName] = useState("");
  const trimmed = name.trim();
  const exact = tags.find(tag => tag.name.toLowerCase() === trimmed.toLowerCase());
  const visibleTags = trimmed ? tags.filter(tag => tag.name.toLowerCase().includes(trimmed.toLowerCase())) : tags;

  const submit = () => {
    if (!trimmed) {
      return;
    }
    if (exact) {
      onSet(exact.id, stateOf(exact.id) !== "all");
    } else {
      onCreate(trimmed);
    }
    setName("");
  };

  return (
    <div className="tag-picker">
      <input
        className="ws-input tag-picker-input"
        type="text"
        value={name}
        maxLength={TAG_NAME_MAX_LENGTH}
        placeholder={tags.length > 0 ? t(lang, "tagSearchOrCreate") : t(lang, "tagCreatePlaceholder")}
        aria-label={t(lang, "tagSearchOrCreate")}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.currentTarget.value)}
        onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        }}
      />
      <div className="tag-picker-list">
        {visibleTags.map(tag => (
          <label key={tag.id} className="tag-picker-row">
            <TagCheckbox state={stateOf(tag.id)} onChange={checked => onSet(tag.id, checked)} />
            <TagDot color={tag.color} />
            <span className="tag-picker-name">{tag.name}</span>
            {tag.protected && <span className="tag-picker-flag">{t(lang, "tagProtectedShort")}</span>}
          </label>
        ))}
        {trimmed && !exact && (
          <button type="button" className="tag-picker-create" onClick={submit}>
            {t(lang, "tagCreateNamed", trimmed)}
          </button>
        )}
        {tags.length === 0 && !trimmed && <p className="tag-picker-empty">{t(lang, "tagNoneYet")}</p>}
      </div>
    </div>
  );
};
