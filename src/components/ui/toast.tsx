import { useEffect, useRef } from 'react';
import { CheckCircle2, X } from 'lucide-react';

/**
 * A short confirmation in the corner that goes away on its own, e.g. "Refund of ₹100 started".
 * The page keeps the message in state and clears it in `onClose`.
 */
export function Toast({ message, onClose, duration = 5000 }: { message: string | null; onClose: () => void; duration?: number }) {
  // The latest onClose, so a parent re-render (a new inline function) doesn't restart the timer.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => close.current(), duration);
    return () => clearTimeout(t);
  }, [message, duration]);

  if (!message) return null;
  return (
    <div
      role="status"
      className="fixed bottom-6 right-6 z-[60] flex max-w-sm items-start gap-3 rounded-xl border border-brand-200 bg-white px-4 py-3 text-sm text-gray-800 shadow-lg"
    >
      <CheckCircle2 className="mt-0.5 h-5 w-5 flex-none text-brand-600" />
      <span className="flex-1">{message}</span>
      <button type="button" onClick={onClose} aria-label="Dismiss" className="rounded p-0.5 text-gray-400 hover:bg-gray-100">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
