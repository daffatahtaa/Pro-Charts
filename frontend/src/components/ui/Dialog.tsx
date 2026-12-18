import React, { useLayoutEffect, useRef } from 'react';

/** True when a point is outside a rectangle: a click on the backdrop lands outside the panel. */
export function isOutside(
  rect: { left: number; right: number; top: number; bottom: number },
  x: number,
  y: number
): boolean {
  return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom;
}

interface DialogProps
  extends Omit<React.DialogHTMLAttributes<HTMLDialogElement>, 'open' | 'onClose' | 'onCancel'> {
  onClose: () => void;
  /** Accessible name of the dialog. */
  label: string;
}

/**
 * A modal on the browser's own <dialog>: keyboard focus stays inside, Esc closes it, and the page
 * behind is hidden from assistive technology. Render it only while it should be open; the element
 * marked `data-autofocus` (if any) gets the focus first. Closing returns focus to where it was.
 */
export const Dialog: React.FC<DialogProps> = ({ onClose, label, className = '', children, ...rest }) => {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!el.open) el.showModal();
    el.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => el.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && isOutside(e.currentTarget.getBoundingClientRect(), e.clientX, e.clientY)) {
          onClose();
        }
      }}
      className={`m-auto p-0 border-0 bg-transparent text-fg overflow-visible max-w-[calc(100vw-2rem)] max-h-[calc(100vh-2rem)] backdrop:bg-black/60 ${className}`}
      {...rest}
    >
      {children}
    </dialog>
  );
};
