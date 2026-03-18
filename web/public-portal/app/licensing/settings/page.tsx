'use client';

import { useState, type FormEvent } from 'react';

export default function LicensingSettingsPage() {
  const [activeTab, setActiveTab] = useState<'profile' | 'notifications' | 'api'>('profile');
  const [saved, setSaved] = useState(false);

  const [profile, setProfile] = useState({
    display_name: '',
    email: '',
    organization: '',
    role: '',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });

  const [notifications, setNotifications] = useState({
    deal_updates: true,
    compliance_alerts: true,
    contract_reminders: true,
    usage_reports: true,
    team_changes: false,
    email_digest: 'daily',
  });

  function handleSave(e: FormEvent) {
    e.preventDefault();
    // In production, POST to API
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }

  const tabs = [
    { key: 'profile' as const, label: 'Profile' },
    { key: 'notifications' as const, label: 'Notifications' },
    { key: 'api' as const, label: 'API Keys' },
  ];

  return (
    <div className="mx-auto max-w-3xl px-6 py-16 lg:px-8 lg:py-24">
      <div className="mb-10">
        <p className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1 mb-3">Licensing Hub</p>
        <h1 className="text-3xl font-bold font-display text-arc-text-1 tracking-tight">Settings</h1>
        <p className="mt-2 text-base text-arc-text-2">Manage your licensing hub preferences.</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-8 border-b border-arc-border-1">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${activeTab === tab.key ? 'border-arc-gold-1 text-arc-gold-1' : 'border-transparent text-arc-text-3 hover:text-arc-text-2'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Profile */}
      {activeTab === 'profile' && (
        <form onSubmit={handleSave} className="space-y-6">
          <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Display Name</label>
                <input type="text" value={profile.display_name} onChange={(e) => setProfile((p) => ({ ...p, display_name: e.target.value }))} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors" placeholder="Jane Smith" />
              </div>
              <div>
                <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Email</label>
                <input type="email" value={profile.email} onChange={(e) => setProfile((p) => ({ ...p, email: e.target.value }))} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors" placeholder="jane@museum.org" />
              </div>
              <div>
                <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Organization</label>
                <input type="text" value={profile.organization} onChange={(e) => setProfile((p) => ({ ...p, organization: e.target.value }))} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors" placeholder="Metropolitan Museum" />
              </div>
              <div>
                <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Timezone</label>
                <input type="text" value={profile.timezone} onChange={(e) => setProfile((p) => ({ ...p, timezone: e.target.value }))} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors" />
              </div>
            </div>
          </div>
          <button type="submit" className="px-6 py-2.5 text-sm font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors">Save Changes</button>
          {saved && <span className="text-xs text-[#2D8A5E] ml-3">Saved ✓</span>}
        </form>
      )}

      {/* Notifications */}
      {activeTab === 'notifications' && (
        <form onSubmit={handleSave} className="space-y-6">
          <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-6 space-y-4">
            {[
              { key: 'deal_updates', label: 'Deal Updates', desc: 'Get notified when deals change stage or receive messages' },
              { key: 'compliance_alerts', label: 'Compliance Alerts', desc: 'Critical compliance events and violations' },
              { key: 'contract_reminders', label: 'Contract Reminders', desc: 'Expiration and renewal reminders' },
              { key: 'usage_reports', label: 'Usage Report Reminders', desc: 'When usage reports are due' },
              { key: 'team_changes', label: 'Team Changes', desc: 'When team members are added or removed' },
            ].map((item) => (
              <label key={item.key} className="flex items-start gap-3 cursor-pointer group">
                <input
                  type="checkbox"
                  checked={notifications[item.key as keyof typeof notifications] as boolean}
                  onChange={(e) => setNotifications((n) => ({ ...n, [item.key]: e.target.checked }))}
                  className="mt-1 w-4 h-4 rounded border-arc-border-1 bg-arc-bg-3 text-arc-gold-1 focus:ring-arc-gold-1/30"
                />
                <div>
                  <p className="text-sm font-medium text-arc-text-1 group-hover:text-arc-gold-1 transition-colors">{item.label}</p>
                  <p className="text-xs text-arc-text-3">{item.desc}</p>
                </div>
              </label>
            ))}

            <div className="pt-4 border-t border-arc-border-1">
              <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Email Digest Frequency</label>
              <select value={notifications.email_digest} onChange={(e) => setNotifications((n) => ({ ...n, email_digest: e.target.value }))} className="px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors">
                <option value="realtime">Real-time</option>
                <option value="daily">Daily Digest</option>
                <option value="weekly">Weekly Digest</option>
                <option value="none">None</option>
              </select>
            </div>
          </div>
          <button type="submit" className="px-6 py-2.5 text-sm font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors">Save Preferences</button>
          {saved && <span className="text-xs text-[#2D8A5E] ml-3">Saved ✓</span>}
        </form>
      )}

      {/* API Keys */}
      {activeTab === 'api' && (
        <div className="space-y-6">
          <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-6">
            <h2 className="text-sm font-semibold text-arc-text-1 mb-2">API Access</h2>
            <p className="text-xs text-arc-text-2 mb-4">
              Use API keys to programmatically access the ARC Licensing API for integration with
              your DAM, CMS, or internal tools.
            </p>
            <div className="p-4 rounded-[var(--arc-radius-card)] bg-arc-bg-3 border border-arc-border-1">
              <p className="text-xs text-arc-text-3 mb-2">Your API Key</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 text-xs font-mono text-arc-text-2 bg-arc-bg-1 px-3 py-2 rounded border border-arc-border-1">arc_live_••••••••••••••••••••</code>
                <button className="px-3 py-2 text-xs font-semibold text-arc-text-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-colors">Reveal</button>
                <button className="px-3 py-2 text-xs font-semibold text-arc-text-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-colors">Regenerate</button>
              </div>
            </div>
          </div>

          <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-6">
            <h2 className="text-sm font-semibold text-arc-text-1 mb-2">Webhook URL</h2>
            <p className="text-xs text-arc-text-2 mb-4">
              Receive real-time notifications when licensing events occur.
            </p>
            <div className="flex gap-2">
              <input type="url" placeholder="https://your-system.com/webhooks/arc" className="flex-1 px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors" />
              <button className="px-4 py-2.5 text-sm font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors">Save</button>
            </div>
          </div>

          <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2 p-6">
            <h2 className="text-sm font-semibold text-arc-text-1 mb-2">Documentation</h2>
            <p className="text-xs text-arc-text-2 mb-3">
              Full API reference for the ARC Licensing endpoints.
            </p>
            <a href="/api-docs" className="text-xs font-semibold text-arc-gold-1 hover:text-arc-gold-2 transition-colors">
              View API Documentation →
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
