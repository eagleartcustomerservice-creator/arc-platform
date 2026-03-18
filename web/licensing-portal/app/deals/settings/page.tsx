/**
 * Settings — licensing portal configuration
 */

'use client';

import { useAuth } from '@arc/shared/hooks/useAuth';

export default function SettingsPage() {
  const { actor, logout } = useAuth();

  return (
    <div className="p-10 max-w-3xl">
      <div className="mb-8">
        <div className="text-xs font-bold uppercase tracking-widest text-arc-purple-1 mb-2">Settings</div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">Portal Settings</h1>
        <p className="text-sm text-arc-text-2 mt-2">
          Manage your licensing portal preferences and account settings.
        </p>
      </div>

      {/* Account */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-6 mb-6">
        <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Account</h3>
        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between py-2 border-b border-arc-border-1">
            <span className="text-arc-text-2">Name</span>
            <span className="text-arc-text-1 font-medium">{actor?.full_name || '—'}</span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-arc-border-1">
            <span className="text-arc-text-2">Email</span>
            <span className="text-arc-text-1 font-medium">{actor?.email || '—'}</span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-arc-border-1">
            <span className="text-arc-text-2">Account Type</span>
            <span className="text-arc-text-1 font-medium capitalize">{actor?.identity_type || '—'}</span>
          </div>
        </div>
      </div>

      {/* Notifications */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-6 mb-6">
        <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Notifications</h3>
        <div className="space-y-3">
          {['Deal stage changes', 'Contract ready for signature', 'Invoice due reminders', 'Compliance alerts'].map((label) => (
            <label key={label} className="flex items-center justify-between py-1.5 cursor-pointer">
              <span className="text-sm text-arc-text-2">{label}</span>
              <div className="w-9 h-5 bg-arc-purple-1 rounded-full relative">
                <div className="absolute right-0.5 top-0.5 w-4 h-4 bg-white rounded-full" />
              </div>
            </label>
          ))}
        </div>
      </div>

      {/* Sign out */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-6">
        <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Session</h3>
        <button
          onClick={() => logout()}
          className="px-5 py-2 text-sm font-semibold bg-arc-danger/10 text-arc-danger border border-arc-danger/20 rounded-[var(--arc-radius-button)] hover:bg-arc-danger/20 transition-colors"
        >
          Sign Out
        </button>
      </div>
    </div>
  );
}
