import { useState } from 'react';
import { FileCheck2, Lock, ShieldCheck } from 'lucide-react';
import { DATA_PROTECTION_RULES } from '@/src/data/mock/veilopsData';
import { DataProtectionRule } from '@/src/types/veilops';
import { PageHeader } from '@/src/components/shared/PageHeader';
import { StatusBadge } from '@/src/components/shared/StatusBadge';
import { DetailDrawer } from '@/src/components/shared/DetailDrawer';

export function DataProtectionPage() {
  const [filter, setFilter] = useState<'All' | 'Approved' | 'Blocked'>('All');
  const [selectedRule, setSelectedRule] = useState<DataProtectionRule | null>(null);

  const rules = DATA_PROTECTION_RULES.filter(
    (r) => filter === 'All' || r.categoryType === filter
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Protection"
        description="View your company's data protection rules showing which categories are approved and which are blocked locally."
        meta="READ-ONLY IN DEMO MODE"
      />

      <div className="p-3.5 rounded-md bg-[#0EA5C6]/8 dark:bg-[#35C6D8]/10 border border-[#0EA5C6]/25 text-xs flex items-center gap-2.5">
        <Lock className="w-4 h-4 text-[#0EA5C6] dark:text-[#35C6D8] shrink-0" />
        <span>
          Demo Protection Notice: Policy rules are read-only in this frontend demonstration so security policies cannot be accidentally disabled.
        </span>
      </div>

      {/* Policy Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
        <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-4">
          <span className="text-[#69758A] dark:text-[#A5B1C5]">Privacy Policy Status</span>
          <p className="text-base font-semibold text-[#16A34A] dark:text-[#25C78A] mt-1">
            All 5 Rules Active
          </p>
        </div>
        <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-4">
          <span className="text-[#69758A] dark:text-[#A5B1C5]">Last Policy Update</span>
          <p className="text-base font-semibold mt-1">Nov 18, 2026</p>
        </div>
        <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-4">
          <span className="text-[#69758A] dark:text-[#A5B1C5]">Protection Activity (24h)</span>
          <p className="text-base font-mono font-semibold tabular-nums mt-1">
            19,512 items checked
          </p>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex items-center gap-1 p-1 w-fit rounded-md bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47]">
        {(['All', 'Approved', 'Blocked'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              filter === tab
                ? 'bg-[#0EA5C6] dark:bg-[#35C6D8] text-white dark:text-[#0B1020] font-semibold'
                : 'text-[#69758A] dark:text-[#A5B1C5]'
            }`}
          >
            {tab === 'All' ? 'All Rules' : `${tab} Categories`}
          </button>
        ))}
      </div>

      {/* Rules List */}
      <div className="space-y-3">
        {rules.map((rule) => (
          <div
            key={rule.id}
            className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-lg p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-[#0EA5C6] dark:text-[#35C6D8]" />
                <h2 className="text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
                  {rule.title}
                </h2>
                <StatusBadge label={rule.categoryType} />
                <StatusBadge label={rule.policyStatus} />
              </div>
              <p className="text-xs text-[#69758A] dark:text-[#A5B1C5]">
                Examples: {rule.examples}
              </p>
              <p className="text-[11px] text-[#69758A] dark:text-[#A5B1C5] tabular-nums">
                Last updated: {rule.lastUpdated} · Handled in 24h: {rule.itemsHandled24h.toLocaleString()} items
              </p>
            </div>

            <button
              type="button"
              onClick={() => setSelectedRule(rule)}
              className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#E5EAF1] dark:border-[#1F2E47] hover:bg-[#F0F4FA] dark:hover:bg-[#19263B] shrink-0"
            >
              View Policy Details
            </button>
          </div>
        ))}
      </div>

      <DetailDrawer
        open={Boolean(selectedRule)}
        onClose={() => setSelectedRule(null)}
        title={selectedRule ? selectedRule.title : ''}
        subtitle={selectedRule ? `Last updated ${selectedRule.lastUpdated}` : ''}
      >
        {selectedRule && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-2">
              <StatusBadge label={selectedRule.categoryType} />
              <StatusBadge label={selectedRule.policyStatus} />
            </div>
            <div className="p-4 rounded-md bg-[#F6F8FC] dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] space-y-2">
              <p className="font-semibold">What this rule covers</p>
              <p className="text-[#69758A] dark:text-[#A5B1C5]">{selectedRule.examples}</p>
            </div>
            <div className="p-4 rounded-md bg-[#F6F8FC] dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-[#16A34A] dark:text-[#25C78A]">
                <ShieldCheck className="w-4 h-4" />
                <span>How it works</span>
              </div>
              <p className="text-[#69758A] dark:text-[#A5B1C5]">
                {selectedRule.categoryType === 'Blocked'
                  ? 'Any data matching this category is stopped inside your local collector and never transmitted to the VEILOPS Cloud.'
                  : 'Only numeric health scores and sanitized summaries in this category are approved for cloud visibility.'}
              </p>
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
