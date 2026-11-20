import React from 'react';
import { motion } from 'motion/react';
import { useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { ToastContainer } from '@/src/components/shared/ToastContainer';
import { useAuth } from '@/src/context/AuthContext';

export function AppLayout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { demoMode, profile } = useAuth();

  return (
    <div className="min-h-screen flex bg-[#F6F8FC] dark:bg-[#0B1020] text-[#172033] dark:text-[#F3F6FC]">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar />
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-6"
          >
            {children}
          </motion.div>
        </main>
        <footer className="px-4 sm:px-6 lg:px-8 py-4 border-t border-[#E5EAF1] dark:border-[#1F2E47] text-xs text-[#69758A] dark:text-[#A5B1C5] flex flex-wrap items-center justify-between gap-2 max-w-[1440px] w-full mx-auto">
          <span>VEILOPS · Monitor everything. Expose nothing sensitive.</span>
          <span>
            {demoMode
              ? 'Demo Mode — Simulated monitoring data for product preview'
              : `Authenticated session · ${profile?.email || 'Verified Workspace'}`}
          </span>
        </footer>
      </div>
      <ToastContainer />
    </div>
  );
}
