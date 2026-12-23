import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';

/**
 * Keyboard focus for an aria-modal dialog: focus moves in when it opens, Tab
 * stays inside, focus lost to a removed or disabled control comes back to the
 * dialog, and closing returns it to the control that opened the dialog.
 * The container needs tabIndex={-1}. `view` names the current step.
 */
export function useModalFocus(
  container: RefObject<HTMLElement | null>,
  open: boolean,
  view: string = "",
): void {
  // Tracked while closed: autoFocus moves focus before an open effect could read it.
  // That move still reaches this listener, so focus inside a dialog is ignored.
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (open) return;
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('[role="dialog"]')) opener.current = target;
    };
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const root = container.current;
      if (event.key !== "Tab" || !root) return;
      // Another dialog on top (such as the wallet QR code) handles its own focus.
      const dialog = document.activeElement?.closest('[role="dialog"], [role="alertdialog"]');
      if (dialog && !dialog.contains(root) && !root.contains(dialog)) return;
      const controls = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = controls[0];
      const last = controls[controls.length - 1];
      const active = document.activeElement;
      if (!first || !last) {
        event.preventDefault();
        root.focus();
      } else if (!root.contains(active) || active === root) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey ? active === first : active === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (opener.current?.isConnected) opener.current.focus();
    };
  }, [container, open]);

  useEffect(() => {
    const root = container.current;
    if (open && root && !root.contains(document.activeElement)) root.focus();
  }, [container, open, view]);
}
