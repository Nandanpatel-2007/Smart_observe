import React from 'react';

interface ChartCardProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  heightClass?: string;
}

export function ChartCard({
  title,
  subtitle,
  action,
  children,
  heightClass = 'h-64',
}: ChartCardProps) {
  return (
    <section className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-5 flex flex-col">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#172033] dark:text-[#F3F6FC] truncate">
            {title}
          </h3>
          {subtitle && (
            <p className="mt-0.5 text-xs text-[#69758A] dark:text-[#A5B1C5] truncate">
              {subtitle}
            </p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className={`w-full ${heightClass}`}>{children}</div>
    </section>
  );
}
