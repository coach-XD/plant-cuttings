"use client";

import { useEffect, useId, useRef } from "react";

type ModalProps = {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
  footer?: React.ReactNode;
};

let lockCount = 0;
let lockedScrollY = 0;
let previousBody = { overflow: "", position: "", top: "", width: "" };
const closeStack: Array<() => void> = [];

function lockBody() {
  if (lockCount === 0) {
    lockedScrollY = window.scrollY;
    previousBody = {
      overflow: document.body.style.overflow,
      position: document.body.style.position,
      top: document.body.style.top,
      width: document.body.style.width,
    };
    document.body.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.top = `-${lockedScrollY}px`;
    document.body.style.width = "100%";
  }
  lockCount += 1;
}

function unlockBody() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) {
    document.body.style.overflow = previousBody.overflow;
    document.body.style.position = previousBody.position;
    document.body.style.top = previousBody.top;
    document.body.style.width = previousBody.width;
    window.scrollTo(0, lockedScrollY);
  }
}

export function Modal({ open, title, subtitle, onClose, children, wide, footer }: ModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    lockBody();
    const close = () => onCloseRef.current();
    closeStack.push(close);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && closeStack[closeStack.length - 1] === close) {
        close();
      }
    };
    window.addEventListener("keydown", onKey);
    const previouslyFocused = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    return () => {
      const index = closeStack.lastIndexOf(close);
      if (index >= 0) closeStack.splice(index, 1);
      unlockBody();
      window.removeEventListener("keydown", onKey);
      previouslyFocused?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-[#1b241c]/55"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-paper shadow-none outline-none sm:rounded-3xl ${
          wide ? "sm:max-w-3xl" : "sm:max-w-lg"
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 id={titleId} className="display text-xl text-forest">
              {title}
            </h2>
            {subtitle ? <p className="mt-0.5 truncate text-sm italic text-muted">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-cream px-3 py-1.5 text-sm text-forest"
          >
            Close
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
        {footer ? <div className="border-t border-line px-4 py-3 sm:px-5">{footer}</div> : null}
      </div>
    </div>
  );
}
