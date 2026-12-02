import React from "react";
import { radioGroupKeyDown } from "../utils/a11y";

export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
}

interface SegmentedControlProps<T extends string> {
  readonly label: string;
  readonly options: readonly SegmentedOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly disabled?: boolean;
}

// A row of mutually exclusive buttons: used for the three-way filters and the sort order.
export function SegmentedControl<T extends string>({ label, options, value, onChange, disabled }: SegmentedControlProps<T>) {
  return (
    <div className="segmented-row">
      <span className="segmented-label">{label}</span>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map(option => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            tabIndex={option.value === value ? 0 : -1}
            className={option.value === value ? "segmented-option is-active" : "segmented-option"}
            disabled={disabled}
            onClick={() => {
              if (option.value !== value) {
                onChange(option.value);
              }
            }}
            onKeyDown={(event: React.KeyboardEvent<HTMLButtonElement>) =>
              radioGroupKeyDown(event, options.map(o => o.value), value, next => {
                if (next !== value) {
                  onChange(next);
                }
              })
            }
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
