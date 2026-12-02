import React, { useEffect, useLayoutEffect } from "react";

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function focusableIn(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    element => element.offsetParent !== null || element === document.activeElement,
  );
}

// Keeps keyboard focus inside a dialog while it is open: moves focus in on open, wraps Tab
// at both ends, and gives focus back to whatever had it before (usually the opening button).
// `initial` picks the element that gets focus first; by default, the first focusable one.
export function useFocusTrap(
  ref: React.RefObject<HTMLElement>,
  active = true,
  initial?: () => HTMLElement | null | undefined,
) {
  useLayoutEffect(() => {
    if (!active) {
      return undefined;
    }
    const previous = document.activeElement as HTMLElement | null;
    const container = ref.current;
    if (container) {
      const target = initial?.() ?? focusableIn(container)[0] ?? container;
      target.focus({ preventScroll: true });
    }
    return () => {
      // Only take focus back when it was lost with the dialog; if the user clicked somewhere
      // else to close it, focus stays where they put it.
      const now = document.activeElement;
      const lost = !now || now === document.body || !now.isConnected || (container?.contains(now) ?? false);
      if (lost && previous && document.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [active]);

  useEffect(() => {
    if (!active) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const container = ref.current;
      if (event.key !== "Tab" || !container) {
        return;
      }
      // A popover opened from inside the dialog handles its own Tab.
      const current = document.activeElement;
      if (current && !container.contains(current) && current.closest(".popover-panel")) {
        return;
      }
      const items = focusableIn(container);
      if (items.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (current === first || !container.contains(current))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (current === last || !container.contains(current))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [active]);
}

// Arrow-key behaviour for a group of role="radio" buttons (WAI-ARIA radio group): arrows and
// Home/End move the selection and focus together. Pair it with tabIndex 0 on the checked
// option and -1 on the rest, so Tab enters and leaves the group in one stop.
export function radioGroupKeyDown<T>(
  event: React.KeyboardEvent<HTMLElement>,
  values: readonly T[],
  current: T,
  select: (value: T) => void,
) {
  const index = values.indexOf(current);
  let next: number;
  switch (event.key) {
    case "ArrowRight":
    case "ArrowDown":
      next = (index + 1) % values.length;
      break;
    case "ArrowLeft":
    case "ArrowUp":
      next = (index - 1 + values.length) % values.length;
      break;
    case "Home":
      next = 0;
      break;
    case "End":
      next = values.length - 1;
      break;
    default:
      return;
  }
  event.preventDefault();
  select(values[next]);
  const group = event.currentTarget.closest("[role='radiogroup']");
  const buttons = group ? Array.from(group.querySelectorAll<HTMLElement>("[role='radio']")) : [];
  buttons[next]?.focus();
}
