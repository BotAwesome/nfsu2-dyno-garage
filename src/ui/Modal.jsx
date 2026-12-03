import { useEffect, useId, useRef } from 'react';

/**
 * Marks the control a dialog focuses when it opens. React's `autoFocus` does not do that: it calls
 * focus() while the dialog is still closed and leaves out the attribute `showModal()` looks for.
 */
export const autofocus = (element) => element?.setAttribute('autofocus', '');

/**
 * A native modal dialog that is open as long as it is rendered. Escape and its buttons (a form with
 * method "dialog") close it; `onClose` then removes it. With `dismissable`, so does a click outside.
 */
export default function Modal({ title, onClose, dismissable, wide, children }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      closedby={dismissable ? 'any' : 'closerequest'}
      onClose={onClose}
      className={`m-auto max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border-2 border-soft bg-ink p-4 text-white ${wide ? 'w-[min(72rem,calc(100%-1rem))]' : 'w-[min(28rem,calc(100%-2rem))]'}`}
    >
      <h1 id={id} className="subtitle">{title}</h1>
      {children}
    </dialog>
  );
}
