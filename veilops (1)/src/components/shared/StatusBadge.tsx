import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  ShieldCheck,
  XCircle,
} from 'lucide-react';

export type StatusKind =
  | 'healthy'
  | 'warning'
  | 'critical'
  | 'info'
  | 'pending'
  | 'neutral';

const STYLE_MAP: Record<StatusKind, string> = {
  healthy:
    'text-[#16A34A] dark:text-[#25C78A] bg-[#16A34A]/10 dark:bg-[#25C78A]/10 border-[#16A34A]/25 dark:border-[#25C78A]/25',
  warning:
    'text-[#B45309] dark:text-[#F4B740] bg-[#F4B740]/12 border-[#D97706]/25 dark:border-[#F4B740]/25',
  critical:
    'text-[#DC2626] dark:text-[#F06472] bg-[#DC2626]/10 dark:bg-[#F06472]/12 border-[#DC2626]/25 dark:border-[#F06472]/25',
  info:
    'text-[#0EA5C6] dark:text-[#35C6D8] bg-[#35C6D8]/10 border-[#0EA5C6]/25 dark:border-[#35C6D8]/25',
  pending:
    'text-[#3B66F5] dark:text-[#648BFF] bg-[#648BFF]/12 border-[#648BFF]/25',
  neutral:
    'text-[#69758A] dark:text-[#A5B1C5] bg-slate-500/10 border-slate-400/20',
};

const ICON_MAP: Record<StatusKind, typeof CheckCircle2> = {
  healthy: CheckCircle2,
  warning: AlertTriangle,
  critical: AlertCircle,
  info: Info,
  pending: Clock,
  neutral: ShieldCheck,
};

export function mapStatusToKind(status: string): StatusKind {
  const s = status.toLowerCase();
  if (
    s.includes('healthy') ||
    s.includes('online') ||
    s.includes('resolved') ||
    s.includes('approved') ||
    s.includes('sent to cloud') ||
    s === 'active'
  ) {
    return 'healthy';
  }
  if (
    s.includes('needs attention') ||
    s.includes('warning') ||
    s.includes('investigating') ||
    s.includes('stopped locally')
  ) {
    return 'warning';
  }
  if (
    s.includes('critical') ||
    s.includes('offline') ||
    s.includes('blocked') ||
    s === 'open'
  ) {
    return 'critical';
  }
  if (s === 'low' || s === 'paused') {
    return 'info';
  }
  return 'neutral';
}

export function StatusBadge({
  label,
  kind,
  showIcon = true,
}: {
  label: string;
  kind?: StatusKind;
  showIcon?: boolean;
}) {
  const resolvedKind = kind ?? mapStatusToKind(label);
  const Icon =
    label.toLowerCase().includes('offline') || label.toLowerCase().includes('blocked')
      ? XCircle
      : ICON_MAP[resolvedKind];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${STYLE_MAP[resolvedKind]}`}
    >
      {showIcon && <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
}
