import { AlertCircle, RefreshCw } from 'lucide-react';

interface MonitoringErrorBannerProps {
  message: string;
  onRetry: () => void;
  loading?: boolean;
}

export function MonitoringErrorBanner({
  message,
  onRetry,
  loading = false,
}: MonitoringErrorBannerProps) {
  return (
    <div
      role="alert"
      className="p-4 rounded-lg bg-[#D97706]/10 dark:bg-[#F4B740]/10 border border-[#D97706]/30 dark:border-[#F4B740]/30 text-xs text-[#92400E] dark:text-[#F4B740] flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-semibold">Unable to retrieve verified monitoring data</p>
          <p>{message}</p>
        </div>
      </div>

      <button
        type="button"
        onClick={onRetry}
        disabled={loading}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#D97706]/40 dark:border-[#F4B740]/40 font-semibold hover:bg-[#D97706]/10 disabled:opacity-50"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        <span>Retry</span>
      </button>
    </div>
  );
}
