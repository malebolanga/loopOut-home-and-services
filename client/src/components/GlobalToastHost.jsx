import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { TOAST_EVENT_NAME } from '../utils/toast';

const VARIANT_STYLES = {
  success: {
    container:
      'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/95 dark:text-emerald-100',
    Icon: CheckCircle2,
    iconColor: 'text-emerald-600 dark:text-emerald-400',
  },
  error: {
    container:
      'border-rose-200 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/95 dark:text-rose-100',
    Icon: AlertCircle,
    iconColor: 'text-rose-600 dark:text-rose-400',
  },
  info: {
    container:
      'border-slate-200 bg-white text-slate-900 dark:border-gray-700 dark:bg-gray-900/95 dark:text-gray-100',
    Icon: Info,
    iconColor: 'text-blue-600 dark:text-blue-400',
  },
};

export default function GlobalToastHost() {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    const timers = new Map();
    const handleToast = (event) => {
      const detail = event?.detail;
      if (!detail?.message) return;
      setToasts((prev) => [...prev.slice(-2), detail]);
      const timer = window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== detail.id));
        timers.delete(detail.id);
      }, 4500);
      timers.set(detail.id, timer);
    };

    window.addEventListener(TOAST_EVENT_NAME, handleToast);
    return () => {
      window.removeEventListener(TOAST_EVENT_NAME, handleToast);
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  if (!toasts.length) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-4 z-[9999] flex flex-col items-center gap-2 px-4"
    >
      {toasts.map((toast) => {
        const style = VARIANT_STYLES[toast.variant] || VARIANT_STYLES.info;
        const Icon = style.Icon;
        return (
          <div
            key={toast.id}
            role={toast.variant === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl border px-4 py-3 shadow-lg backdrop-blur-md ${style.container}`}
          >
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconColor}`} />
            <p className="min-w-0 flex-1 text-sm font-semibold leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== toast.id))}
              aria-label="Dismiss notification"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full opacity-70 transition hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
