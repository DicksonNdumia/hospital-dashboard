import { CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useClinic();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const toneBadge =
          toast.variant === 'error' ? (
            <span className="w-6 h-6 rounded-lg bg-[#FCE6E5] text-[#9F2D28] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" />
            </span>
          ) : toast.variant === 'warning' ? (
            <span className="w-6 h-6 rounded-lg bg-[#FFF2D7] text-[#8C5A00] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" />
            </span>
          ) : toast.variant === 'info' ? (
            <span className="w-6 h-6 rounded-lg bg-[#E4EFFB] text-[#1B4F8A] flex items-center justify-center shrink-0">
              <Info className="w-3.5 h-3.5" />
            </span>
          ) : (
            <span className="w-6 h-6 rounded-lg bg-[#DDF3E6] text-[#0B6657] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </span>
          );

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-2.5 bg-white border border-[#E3EBE5] rounded-xl px-3.5 py-3 shadow-[0_8px_24px_rgba(7,60,53,0.10)] text-sm"
          >
            {toneBadge}
            <div className="flex-1 min-w-0">
              <p className="font-medium text-xs text-[#1C302B] truncate">{toast.title}</p>
              {toast.description && (
                <p className="text-[11px] text-[#82918A] mt-0.5 line-clamp-2">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="p-1 text-[#82918A] hover:text-[#1C302B] hover:bg-[#EFF6F1] rounded-md transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
