import React from 'react';

interface PageHeaderProps {
  title: string;
  description: string;
  meta?: string;
  actions?: React.ReactNode;
}

export function PageHeader({ title, description, meta, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between pb-5 border-b border-[#E5EAF1] dark:border-[#1F2E47]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#172033] dark:text-[#F3F6FC]">
            {title}
          </h1>
          {meta && (
            <span className="text-xs text-[#69758A] dark:text-[#A5B1C5] font-mono tabular-nums">
              {meta}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-[#69758A] dark:text-[#A5B1C5] max-w-3xl">
          {description}
        </p>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
}
