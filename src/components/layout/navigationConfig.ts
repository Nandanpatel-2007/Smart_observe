import {
  AlertTriangle,
  Building2,
  FileCheck2,
  History,
  LayoutDashboard,
  Radio,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { VeilOpsRole } from '@/src/types/auth';

export interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  section: string;
  allowedRoles?: VeilOpsRole[];
  hideInDemo?: boolean;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Main',
    items: [
      { label: 'Overview', path: '/', icon: LayoutDashboard, section: 'Main' },
      { label: 'Infrastructure', path: '/infrastructure', icon: Server, section: 'Main' },
      { label: 'Collectors', path: '/collectors', icon: Radio, section: 'Main' },
      { label: 'AI Insights', path: '/ai-insights', icon: Sparkles, section: 'Main' },
      { label: 'Incidents', path: '/incidents', icon: AlertTriangle, section: 'Main' },
    ],
  },
  {
    title: 'Privacy & Security',
    items: [
      { label: 'Privacy Center', path: '/privacy-center', icon: ShieldCheck, section: 'Privacy & Security' },
      { label: 'Data Protection', path: '/data-protection', icon: FileCheck2, section: 'Privacy & Security' },
      { label: 'Activity Audit', path: '/activity-audit', icon: History, section: 'Privacy & Security' },
    ],
  },
  {
    title: 'Management',
    items: [
      {
        label: 'Platform Approvals',
        path: '/admin/organizations',
        icon: ShieldAlert,
        section: 'Management',
        allowedRoles: ['platformAdmin'],
        hideInDemo: true,
      },
      {
        label: 'Organizations',
        path: '/organizations',
        icon: Building2,
        section: 'Management',
        allowedRoles: ['platformAdmin', 'organizationAdmin', 'organizationMember'],
      },
      { label: 'Settings', path: '/settings', icon: Settings, section: 'Management' },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((s) => s.items);
