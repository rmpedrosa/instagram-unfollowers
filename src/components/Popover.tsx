import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useFocusTrap } from "../utils/a11y";

interface PopoverProps {
  // Content of the trigger button.
  readonly label: React.ReactNode;
  readonly triggerClassName: string;
  readonly title?: string;
  // Name of the floating panel when the trigger has visible text instead of a title.
  readonly dialogLabel?: string;
  readonly disabled?: boolean;
  readonly align?: "left" | "right";
  readonly children: (close: () => void) => React.ReactNode;
}

const PANEL_GAP = 6;

// A button that opens a floating panel. The panel is rendered into the app root with fixed
// positioning, so it can live inside an account row (a <label>) without clicks on it
// toggling that row's checkbox, and is never clipped by scrolling containers.
export const Popover = ({ label, triggerClassName, title, dialogLabel, disabled, align = "left", children }: PopoverProps) => {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = () => {
    setOpen(false);
    setPosition(null);
  };

  // Place the panel under the trigger, or above it when there is no room below.
  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !panelRef.current) {
      return;
    }
    const trigger = triggerRef.current.getBoundingClientRect();
    const panel = panelRef.current.getBoundingClientRect();
    const below = trigger.bottom + PANEL_GAP;
    const top = below + panel.height > window.innerHeight - 8 ? Math.max(8, trigger.top - PANEL_GAP - panel.height) : below;
    const preferredLeft = align === "right" ? trigger.right - panel.width : trigger.left;
    const left = Math.min(Math.max(8, preferredLeft), window.innerWidth - panel.width - 8);
    setPosition({ top, left });
  }, [open, align]);

  // Focus moves into the panel once it is placed (a hidden element cannot take focus). On touch
  // screens the panel itself takes it, so a text field inside does not pop up the keyboard.
  useFocusTrap(panelRef, open && position !== null, () =>
    window.matchMedia("(pointer: coarse)").matches ? panelRef.current : undefined,
  );

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) {
        close();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
      }
    };
    const onViewportChange = (event: Event) => {
      if (!panelRef.current?.contains(event.target as Node)) {
        close();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
    };
  }, [open]);

  const root = document.getElementById("main") ?? document.body;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        title={title}
        aria-label={title}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
          event.preventDefault();
          if (open) {
            close();
          } else {
            setOpen(true);
          }
        }}
      >
        {label}
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            className="popover-panel"
            tabIndex={-1}
            role="dialog"
            aria-label={dialogLabel ?? title ?? (typeof label === "string" ? label : undefined)}
            style={position ? { top: `${position.top}px`, left: `${position.left}px` } : { top: "0px", left: "0px", visibility: "hidden" }}
          >
            {children(close)}
          </div>,
          root,
        )}
    </>
  );
};
