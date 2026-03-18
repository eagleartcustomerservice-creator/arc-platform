'use client';

/**
 * Settings Page
 *
 * Platform configuration and admin preferences
 */

import { useState } from 'react';

export default function SettingsPage() {
  const [settings, setSettings] = useState({
    // General
    platform_name: 'ARC Platform',
    support_email: 'support@arc.io',
    timezone: 'America/New_York',

    // Features
    enable_certifications: true,
    enable_marketplace: true,
    auto_approve_artists: false,
    require_kyc: true,

    // Payments
    stripe_enabled: true,
    paypal_enabled: true,
    crypto_enabled: false,
    platform_fee_percentage: 2.5,

    // Blockchain
    network: 'polygon',
    auto_mint: false,
    gas_limit: 300000,
    max_retries: 3,

    // Notifications
    email_notifications: true,
    slack_notifications: true,
    critical_alerts_only: false,
  });

  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      // TODO: Save settings to API
      await new Promise(resolve => setTimeout(resolve, 1000));
      alert('Settings saved successfully!');
    } catch (error) {
      console.error('Failed to save settings:', error);
      alert('Failed to save settings');
    } finally {
      setIsSaving(false);
    }
  };

  const handleChange = (key: string, value: any) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-arc-text-1">Settings</h1>
        <p className="mt-2 text-arc-text-2">
          Configure platform settings and preferences
        </p>
      </div>

      <div className="space-y-6">
        {/* General Settings */}
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
          <h2 className="text-xl font-semibold mb-4">General Settings</h2>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-arc-text-2 mb-2">
                Platform Name
              </label>
              <input
                type="text"
                value={settings.platform_name}
                onChange={(e) => handleChange('platform_name', e.target.value)}
                className="w-full px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-arc-text-2 mb-2">
                Support Email
              </label>
              <input
                type="email"
                value={settings.support_email}
                onChange={(e) => handleChange('support_email', e.target.value)}
                className="w-full px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-arc-text-2 mb-2">
                Timezone
              </label>
              <select
                value={settings.timezone}
                onChange={(e) => handleChange('timezone', e.target.value)}
                className="w-full px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
              >
                <option value="America/New_York">America/New York (EST)</option>
                <option value="America/Chicago">America/Chicago (CST)</option>
                <option value="America/Denver">America/Denver (MST)</option>
                <option value="America/Los_Angeles">America/Los Angeles (PST)</option>
                <option value="UTC">UTC</option>
              </select>
            </div>
          </div>
        </div>

        {/* Feature Toggles */}
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
          <h2 className="text-xl font-semibold mb-4">Feature Toggles</h2>

          <div className="space-y-3">
            {[
              { key: 'enable_certifications', label: 'Enable Certifications', description: 'Allow master certification requests' },
              { key: 'enable_marketplace', label: 'Enable Marketplace', description: 'Public marketplace for NFT sales' },
              { key: 'auto_approve_artists', label: 'Auto-approve Artists', description: 'Automatically approve artist registrations' },
              { key: 'require_kyc', label: 'Require KYC', description: 'Require identity verification for high-value transactions' },
            ].map((toggle) => (
              <label key={toggle.key} className="flex items-start gap-3 p-3 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings[toggle.key as keyof typeof settings] as boolean}
                  onChange={(e) => handleChange(toggle.key, e.target.checked)}
                  className="mt-1 h-4 w-4 text-arc-info rounded focus:ring-2 focus:ring-arc-gold-1"
                />
                <div className="flex-1">
                  <p className="font-medium text-arc-text-1">{toggle.label}</p>
                  <p className="text-sm text-arc-text-2">{toggle.description}</p>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Payment Settings */}
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
          <h2 className="text-xl font-semibold mb-4">Payment Settings</h2>

          <div className="space-y-4">
            <div className="space-y-3">
              <label className="flex items-center gap-3 p-3 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.stripe_enabled}
                  onChange={(e) => handleChange('stripe_enabled', e.target.checked)}
                  className="h-4 w-4 text-arc-info rounded focus:ring-2 focus:ring-arc-gold-1"
                />
                <span className="font-medium text-arc-text-1">Stripe Payments</span>
              </label>

              <label className="flex items-center gap-3 p-3 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.paypal_enabled}
                  onChange={(e) => handleChange('paypal_enabled', e.target.checked)}
                  className="h-4 w-4 text-arc-info rounded focus:ring-2 focus:ring-arc-gold-1"
                />
                <span className="font-medium text-arc-text-1">PayPal Payments</span>
              </label>

              <label className="flex items-center gap-3 p-3 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.crypto_enabled}
                  onChange={(e) => handleChange('crypto_enabled', e.target.checked)}
                  className="h-4 w-4 text-arc-info rounded focus:ring-2 focus:ring-arc-gold-1"
                />
                <span className="font-medium text-arc-text-1">Crypto Payments</span>
              </label>
            </div>

            <div>
              <label className="block text-sm font-medium text-arc-text-2 mb-2">
                Platform Fee Percentage
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={settings.platform_fee_percentage}
                  onChange={(e) => handleChange('platform_fee_percentage', parseFloat(e.target.value))}
                  className="w-32 px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
                />
                <span className="text-arc-text-2">%</span>
              </div>
            </div>
          </div>
        </div>

        {/* Blockchain Settings */}
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
          <h2 className="text-xl font-semibold mb-4">Blockchain Settings</h2>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-arc-text-2 mb-2">
                Network
              </label>
              <select
                value={settings.network}
                onChange={(e) => handleChange('network', e.target.value)}
                className="w-full px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
              >
                <option value="ethereum">Ethereum Mainnet</option>
                <option value="polygon">Polygon</option>
                <option value="arbitrum">Arbitrum</option>
                <option value="optimism">Optimism</option>
              </select>
            </div>

            <label className="flex items-start gap-3 p-3 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-1 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.auto_mint}
                onChange={(e) => handleChange('auto_mint', e.target.checked)}
                className="mt-1 h-4 w-4 text-arc-info rounded focus:ring-2 focus:ring-arc-gold-1"
              />
              <div className="flex-1">
                <p className="font-medium text-arc-text-1">Auto-mint NFTs</p>
                <p className="text-sm text-arc-text-2">Automatically mint NFTs when certifications are approved</p>
              </div>
            </label>

            <div>
              <label className="block text-sm font-medium text-arc-text-2 mb-2">
                Gas Limit
              </label>
              <input
                type="number"
                min="100000"
                max="1000000"
                step="10000"
                value={settings.gas_limit}
                onChange={(e) => handleChange('gas_limit', parseInt(e.target.value))}
                className="w-full px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-arc-text-2 mb-2">
                Max Retry Attempts
              </label>
              <input
                type="number"
                min="0"
                max="10"
                value={settings.max_retries}
                onChange={(e) => handleChange('max_retries', parseInt(e.target.value))}
                className="w-full px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
              />
            </div>
          </div>
        </div>

        {/* Notification Settings */}
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
          <h2 className="text-xl font-semibold mb-4">Notification Settings</h2>

          <div className="space-y-3">
            {[
              { key: 'email_notifications', label: 'Email Notifications', description: 'Receive alerts via email' },
              { key: 'slack_notifications', label: 'Slack Notifications', description: 'Send alerts to Slack channel' },
              { key: 'critical_alerts_only', label: 'Critical Alerts Only', description: 'Only receive critical notifications' },
            ].map((toggle) => (
              <label key={toggle.key} className="flex items-start gap-3 p-3 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings[toggle.key as keyof typeof settings] as boolean}
                  onChange={(e) => handleChange(toggle.key, e.target.checked)}
                  className="mt-1 h-4 w-4 text-arc-info rounded focus:ring-2 focus:ring-arc-gold-1"
                />
                <div className="flex-1">
                  <p className="font-medium text-arc-text-1">{toggle.label}</p>
                  <p className="text-sm text-arc-text-2">{toggle.description}</p>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Save Button */}
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
          <div className="flex items-center justify-between">
            <p className="text-sm text-arc-text-2">
              Changes will be applied immediately after saving
            </p>
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="px-6 py-3 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info font-medium disabled:bg-arc-border-2 disabled:cursor-not-allowed transition-colors"
            >
              {isSaving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
