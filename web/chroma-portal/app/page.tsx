'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import api from '@arc/shared/lib/api-client';

interface DashboardStats {
  sessions_today: number;
  sessions_pending_qc: number;
  masters_created_today: number;
  sessions_in_progress: number;
}

function normalizeSessionStatus(status: unknown): string {
  return String(status ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

export default function ChromaDashboard() {
  const [stats, setStats] = useState<DashboardStats>({
    sessions_today: 0,
    sessions_pending_qc: 0,
    masters_created_today: 0,
    sessions_in_progress: 0,
  });
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        // Fetch real data from backend APIs
        const [sessions, masters] = await Promise.all([
          api.capture.list().catch(() => []),
          api.masters.list().catch(() => []),
        ]);

        const today = new Date().toDateString();

        setStats({
          sessions_today: sessions.filter((s: any) =>
            new Date(s.created_at).toDateString() === today
          ).length,
          sessions_pending_qc: sessions.filter((s: any) => {
            const status = normalizeSessionStatus(s.status);
            return status === 'pending_qc' || status === 'qc';
          }).length,
          masters_created_today: masters.filter((m: any) =>
            new Date(m.created_at).toDateString() === today
          ).length,
          sessions_in_progress: sessions.filter((s: any) => {
            const status = normalizeSessionStatus(s.status);
            return status === 'in_progress' || status === 'capturing';
          }).length,
        });
      } catch (error) {
        console.error('Failed to fetch dashboard stats:', error);
        // Keep default zeros on error
      } finally {
        setIsLoading(false);
      }
    };

    fetchStats();
  }, []);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-32">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#00b4d8] border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display">
          CHROMA Dashboard
        </h1>
        <p className="mt-1 text-sm text-arc-text-3">
          Digital capture studio operations overview
        </p>
      </header>

      {/* Stats grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-arc-text-3">Sessions Today</p>
              <p className="mt-2 text-3xl font-bold text-[#00b4d8]">
                {stats.sessions_today}
              </p>
            </div>
            <div className="h-12 w-12 rounded-full bg-[#00b4d8]/10 flex items-center justify-center">
              <svg className="h-6 w-6 text-[#00b4d8]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
          </div>
        </div>

        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-arc-text-3">Pending QC</p>
              <p className="mt-2 text-3xl font-bold text-[#0077b6]">
                {stats.sessions_pending_qc}
              </p>
            </div>
            <div className="h-12 w-12 rounded-full bg-[#0077b6]/10 flex items-center justify-center">
              <svg className="h-6 w-6 text-[#0077b6]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
              </svg>
            </div>
          </div>
        </div>

        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-arc-text-3">Masters Created</p>
              <p className="mt-2 text-3xl font-bold text-[#90e0ef]">
                {stats.masters_created_today}
              </p>
            </div>
            <div className="h-12 w-12 rounded-full bg-[#90e0ef]/10 flex items-center justify-center">
              <svg className="h-6 w-6 text-[#90e0ef]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
              </svg>
            </div>
          </div>
        </div>

        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-arc-text-3">In Progress</p>
              <p className="mt-2 text-3xl font-bold text-[#48cae4]">
                {stats.sessions_in_progress}
              </p>
            </div>
            <div className="h-12 w-12 rounded-full bg-[#48cae4]/10 flex items-center justify-center">
              <svg className="h-6 w-6 text-[#48cae4]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Photo Editor CTA */}
      <Link
        href="/studio/demo"
        className="block bg-gradient-to-r from-[#00b4d8]/10 to-[#0077b6]/10 border border-[#00b4d8]/30 rounded-[var(--arc-radius-button)] p-6 hover:border-[#00b4d8]/60 transition-all group"
      >
        <div className="flex items-center gap-5">
          <div className="h-14 w-14 rounded-xl bg-[#00b4d8]/20 flex items-center justify-center shrink-0">
            <svg className="h-7 w-7 text-[#00b4d8]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9.53 16.122a3 3 0 00-5.78 1.128 2.25 2.25 0 01-2.4 2.245 4.5 4.5 0 008.4-2.245c0-.399-.078-.78-.22-1.128zm0 0a15.998 15.998 0 003.388-1.62m-5.043-.025a15.994 15.994 0 011.622-3.395m3.42 3.42a15.995 15.995 0 004.764-4.648l3.876-5.814a1.151 1.151 0 00-1.597-1.597L14.146 6.32a15.996 15.996 0 00-4.649 4.763m3.42 3.42a6.776 6.776 0 00-3.42-3.42" />
            </svg>
          </div>
          <div className="flex-1">
            <h2 className="text-lg font-bold text-arc-text-1 group-hover:text-[#00b4d8] transition-colors">
              Open Photo Editor
            </h2>
            <p className="text-sm text-arc-text-3 mt-0.5">
              Chroma Master Studio — museum-grade editing with WebGL2 rendering, layers, color science, and 20+ professional tools
            </p>
          </div>
          <svg className="h-5 w-5 text-arc-text-3 group-hover:text-[#00b4d8] transition-colors shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
          </svg>
        </div>
      </Link>

      {/* Quick actions */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] p-6">
        <h2 className="text-lg font-semibold text-arc-text-1 mb-4">Quick Actions</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Link
            href="/studio/demo"
            className="flex items-center gap-3 p-4 bg-arc-bg-3 hover:bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] transition-colors"
          >
            <div className="h-10 w-10 rounded-full bg-[#00b4d8]/10 flex items-center justify-center">
              <svg className="h-5 w-5 text-[#00b4d8]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.53 16.122a3 3 0 00-5.78 1.128 2.25 2.25 0 01-2.4 2.245 4.5 4.5 0 008.4-2.245c0-.399-.078-.78-.22-1.128zm0 0a15.998 15.998 0 003.388-1.62m-5.043-.025a15.994 15.994 0 011.622-3.395m3.42 3.42a15.995 15.995 0 004.764-4.648l3.876-5.814a1.151 1.151 0 00-1.597-1.597L14.146 6.32a15.996 15.996 0 00-4.649 4.763m3.42 3.42a6.776 6.776 0 00-3.42-3.42" />
              </svg>
            </div>
            <div>
              <p className="font-medium text-arc-text-1">Photo Editor</p>
              <p className="text-sm text-arc-text-3">Open studio</p>
            </div>
          </Link>

          <Link
            href="/capture"
            className="flex items-center gap-3 p-4 bg-arc-bg-3 hover:bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] transition-colors"
          >
            <div className="h-10 w-10 rounded-full bg-[#0077b6]/10 flex items-center justify-center">
              <svg className="h-5 w-5 text-[#0077b6]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
            <div>
              <p className="font-medium text-arc-text-1">New Capture</p>
              <p className="text-sm text-arc-text-3">Start session</p>
            </div>
          </Link>

          <Link
            href="/studio"
            className="flex items-center gap-3 p-4 bg-arc-bg-3 hover:bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] transition-colors"
          >
            <div className="h-10 w-10 rounded-full bg-[#90e0ef]/10 flex items-center justify-center">
              <svg className="h-5 w-5 text-[#90e0ef]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 19a2 2 0 01-2-2V7a2 2 0 012-2h4l2 2h4a2 2 0 012 2v1M5 19h14a2 2 0 002-2v-5a2 2 0 00-2-2H9a2 2 0 00-2 2v5a2 2 0 01-2 2z" />
              </svg>
            </div>
            <div>
              <p className="font-medium text-arc-text-1">Sessions</p>
              <p className="text-sm text-arc-text-3">View all</p>
            </div>
          </Link>
        </div>
      </div>

      {/* Recent activity placeholder */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] p-6">
        <h2 className="text-lg font-semibold text-arc-text-1 mb-4">Recent Activity</h2>
        <p className="text-sm text-arc-text-3">No recent sessions</p>
      </div>
    </div>
  );
}
