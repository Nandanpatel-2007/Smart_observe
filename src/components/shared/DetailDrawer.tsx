import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface DetailDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  widthClass?: string;
}

export function DetailDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  widthClass = 'max-w-2xl',
}: DetailDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative z-10 w-full ${widthClass} bg-white dark:bg-[#0E1628] border-l border-[#E5EAF1] dark:border-[#1F2E47] h-full flex flex-col shadow-2xl`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E5EAF1] dark:border-[#1F2E47]">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[#172033] dark:text-[#F3F6FC] truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#69758A] dark:text-[#A5B1C5] font-mono tabular-nums">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="p-2 rounded-md text-[#69758A] dark:text-[#A5B1C5] hover:bg-[#F0F4FA] dark:hover:bg-[#19263B] hover:text-[#172033] dark:hover:text-[#F3F6FC] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">{children}</div>
      </aside>
    </div>
  );
}
