import React from 'react';
import { Link } from 'react-router-dom';
import { Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { VeilOpsLogo } from '@/src/components/layout/VeilOpsLogo';
import { useVeilOps } from '@/src/context/VeilOpsContext';
import { ToastContainer } from '@/src/components/shared/ToastContainer';

export function AuthLayout({
  children,
  maxWidthClass = 'max-w-md',
}: {
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  const { theme, toggleTheme } = useVeilOps();

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FC] dark:bg-[#0B1020] text-[#172033] dark:text-[#F3F6FC]">
      <header className="h-16 px-4 sm:px-8 border-b border-[#E5EAF1] dark:border-[#1F2E47] bg-white/95 dark:bg-[#0E1628]/95 backdrop-blur flex items-center justify-between gap-4">
        <Link to="/login" className="focus-visible:outline-none">
          <VeilOpsLogo />
        </Link>

        <div className="flex items-center gap-3">
          <Link
            to="/demo"
            className="text-xs font-medium text-[#69758A] dark:text-[#A5B1C5] hover:text-[#0EA5C6] dark:hover:text-[#35C6D8] transition-colors whitespace-nowrap"
          >
            Demo Preview
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="h-9 w-9 rounded-md flex items-center justify-center border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#121D30] text-[#69758A] dark:text-[#A5B1C5] hover:text-[#172033] dark:hover:text-[#F3F6FC] transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:px-6">
        <div className={`w-full ${maxWidthClass} space-y-6`}>
          {children}

          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-[#69758A] dark:text-[#A5B1C5]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#25C78A]" />
              Privacy-First Enterprise Monitoring
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#0EA5C6] dark:text-[#35C6D8]" />
              Verified Token Authorization
            </span>
          </div>
        </div>
      </main>

      <footer className="px-4 sm:px-8 py-4 border-t border-[#E5EAF1] dark:border-[#1F2E47] text-xs text-[#69758A] dark:text-[#A5B1C5] flex flex-wrap items-center justify-between gap-2">
        <span>VEILOPS · Monitor everything. Expose nothing sensitive.</span>
        <span>Intelligent Observability. Absolute Control.</span>
      </footer>

      <ToastContainer />
    </div>
  );
}
