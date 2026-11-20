import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useVeilOps } from '@/src/context/VeilOpsContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useVeilOps();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-full max-w-sm pointer-events-none"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'warning'
            ? AlertCircle
            : Info;
        const iconColor =
          toast.type === 'success'
            ? 'text-[#16A34A] dark:text-[#25C78A]'
            : toast.type === 'warning'
            ? 'text-[#D97706] dark:text-[#F4B740]'
            : 'text-[#0EA5C6] dark:text-[#35C6D8]';

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-3 bg-white dark:bg-[#19263B] border border-[#E5EAF1] dark:border-[#2A3B59] rounded-lg px-4 py-3 shadow-lg"
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                {toast.title}
              </p>
              {toast.description && (
                <p className="mt-0.5 text-xs text-[#69758A] dark:text-[#A5B1C5]">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="text-[#69758A] hover:text-[#172033] dark:hover:text-[#F3F6FC]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
