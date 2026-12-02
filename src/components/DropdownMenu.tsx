import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface DropdownItem {
  readonly label: string;
  // Shown before the label so each action can be told apart at a glance.
  readonly icon?: React.ReactNode;
  readonly onSelect: () => void;
  readonly disabled?: boolean;
  readonly danger?: boolean;
  // Draws a divider above this item.
  readonly separated?: boolean;
}

interface DropdownMenuProps {
  readonly label: string;
  readonly icon?: React.ReactNode;
  readonly items: readonly DropdownItem[];
  readonly disabled?: boolean;
  readonly align?: "left" | "right";
  // "above" for menus near the bottom of the screen, such as the one in the action bar.
  readonly placement?: "below" | "above";
}

// Button that opens a small list of actions; closes on selection, outside click, Tab or Escape.
// Keyboard follows the ARIA menu pattern: focus goes to the first item, arrows move between items.
export const DropdownMenu = ({ label, icon, items, disabled, align = "left", placement = "below" }: DropdownMenuProps) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const menuItems = (): HTMLButtonElement[] =>
    Array.from(rootRef.current?.querySelectorAll<HTMLButtonElement>(".menu-item:not(:disabled)") ?? []);

  useLayoutEffect(() => {
    if (open) {
      menuItems()[0]?.focus();
    }
  }, [open]);

  const onMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const list = menuItems();
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    const focusAt = (i: number) => {
      event.preventDefault();
      list[(i + list.length) % list.length]?.focus();
    };
    if (event.key === "ArrowDown") {
      focusAt(index + 1);
    } else if (event.key === "ArrowUp") {
      focusAt(index - 1);
    } else if (event.key === "Home") {
      focusAt(0);
    } else if (event.key === "End") {
      focusAt(list.length - 1);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="ws-btn menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        {icon}
        {label}
        <span className="menu-caret" aria-hidden="true" />
      </button>
      {open && (
        <div className={["menu-list", align === "right" ? "align-right" : "", placement === "above" ? "is-above" : ""].filter(Boolean).join(" ")} role="menu" aria-label={label} onKeyDown={onMenuKeyDown}>
          {items.map(item => (
            <React.Fragment key={item.label}>
              {item.separated && <div className="menu-sep" role="separator" />}
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={item.danger ? "menu-item is-danger" : "menu-item"}
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                  item.onSelect();
                }}
              >
                {item.icon}
                {item.label}
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
};
