import React from 'react';
import { LucideIcon } from 'lucide-react';

interface KpiCardProps {
  title: string;
  value: string | number;
  delta?: string;
  deltaTone?: 'positive' | 'negative' | 'neutral';
  detail?: string;
  icon?: LucideIcon;
  onClick?: () => void;
}

export function KpiCard({
  title,
  value,
  delta,
  deltaTone = 'neutral',
  detail,
  icon: Icon,
  onClick,
}: KpiCardProps) {
  const deltaColor =
    deltaTone === 'positive'
      ? 'text-[#16A34A] dark:text-[#25C78A]'
      : deltaTone === 'negative'
      ? 'text-[#DC2626] dark:text-[#F06472]'
      : 'text-[#69758A] dark:text-[#A5B1C5]';

  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`w-full text-left bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-4 transition-colors ${
        onClick
          ? 'hover:border-[#0EA5C6]/50 dark:hover:border-[#35C6D8]/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C6D8]'
          : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-xs font-medium text-[#69758A] dark:text-[#A5B1C5] truncate">
          {title}
        </span>
        {Icon && (
          <Icon
            className="w-4 h-4 text-[#0EA5C6] dark:text-[#35C6D8] shrink-0"
            aria-hidden="true"
          />
        )}
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-2xl font-semibold tracking-tight text-[#172033] dark:text-[#F3F6FC] font-mono tabular-nums">
          {value}
        </span>
        {delta && (
          <span className={`text-xs font-medium tabular-nums whitespace-nowrap ${deltaColor}`}>
            {delta}
          </span>
        )}
      </div>
      {detail && (
        <p className="mt-2 text-xs text-[#69758A] dark:text-[#A5B1C5] truncate">
          {detail}
        </p>
      )}
    </Wrapper>
  );
}
