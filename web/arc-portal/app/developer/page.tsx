'use client';

/**
 * Developer Console Page
 *
 * Advanced developer tools: API playground, webhook debugger, database query builder
 */

import { useState } from 'react';
import { APIPlayground } from '../../components/APIPlayground';
import { WebhookDebugger } from '../../components/WebhookDebugger';
import { DatabaseQueryBuilder } from '../../components/DatabaseQueryBuilder';

type Tab = 'api' | 'webhooks' | 'database';

export default function DeveloperPage() {
  const [activeTab, setActiveTab] = useState<Tab>('api');

  const tabs = [
    { id: 'api' as Tab, label: 'API Playground', icon: '🚀' },
    { id: 'webhooks' as Tab, label: 'Webhook Debugger', icon: '🔔' },
    { id: 'database' as Tab, label: 'Database Query', icon: '🗄️' },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-arc-text-1">Developer Console</h1>
        <p className="text-arc-text-2 mt-2">
          Advanced tools for API testing, webhook debugging, and database queries
        </p>
      </div>

      {/* Warning Banner */}
      <div className="bg-gradient-to-r from-arc-gold-dim to-arc-info-dim rounded-[var(--arc-radius-button)] p-6 border border-arc-gold-border">
        <div className="flex items-start gap-4">
          <div className="text-3xl">🔧</div>
          <div className="flex-1">
            <h3 className="font-semibold text-arc-gold-3 mb-2">Developer Tools Access</h3>
            <p className="text-sm text-arc-gold-3">
              These tools provide direct access to system internals. Use with caution in production environments.
              All actions are logged for security and audit purposes.
            </p>
            <div className="mt-3 flex items-center gap-4 text-xs text-arc-gold-1">
              <span>✓ API Endpoints</span>
              <span>✓ Webhook Testing</span>
              <span>✓ Database Queries</span>
              <span>✓ Full Audit Trail</span>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-arc-border-1">
        <nav className="-mb-px flex gap-6">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 py-3 px-1 border-b-2 font-medium text-sm transition-colors ${
                activeTab === tab.id
                  ? 'border-arc-info text-arc-info'
                  : 'border-transparent text-arc-text-3 hover:text-arc-text-2 hover:border-arc-border-2'
              }`}
            >
              <span className="text-lg">{tab.icon}</span>
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      <div className="py-4">
        {activeTab === 'api' && (
          <div className="space-y-4">
            <div className="bg-arc-info-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-info">
              <h3 className="font-semibold text-arc-info text-sm mb-1">🚀 API Playground</h3>
              <p className="text-xs text-arc-info">
                Test API endpoints interactively. Select HTTP methods, configure headers, and send requests
                to see real-time responses. Perfect for testing new endpoints or debugging API issues.
              </p>
            </div>
            <APIPlayground />
          </div>
        )}

        {activeTab === 'webhooks' && (
          <div className="space-y-4">
            <div className="bg-arc-gold-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-gold-border">
              <h3 className="font-semibold text-arc-gold-3 text-sm mb-1">🔔 Webhook Debugger</h3>
              <p className="text-xs text-arc-gold-3">
                Test webhook integrations by sending mock events to your endpoints. View full request/response
                logs, inspect payloads, and debug webhook delivery issues in real-time.
              </p>
            </div>
            <WebhookDebugger />
          </div>
        )}

        {activeTab === 'database' && (
          <div className="space-y-4">
            <div className="bg-arc-success-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-success">
              <h3 className="font-semibold text-arc-success text-sm mb-1">🗄️ Database Query Builder</h3>
              <p className="text-xs text-arc-success">
                Execute SQL queries directly against the database. Browse schema, write custom queries,
                and view results. Use quick queries for common operations or build complex queries manually.
              </p>
            </div>
            <DatabaseQueryBuilder />
          </div>
        )}
      </div>

      {/* Developer Resources */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow border border-arc-border-1 p-6">
          <div className="text-3xl mb-3">📚</div>
          <h3 className="font-semibold text-arc-text-1 mb-2">API Documentation</h3>
          <p className="text-sm text-arc-text-2 mb-4">
            Complete API reference with examples and authentication guides
          </p>
          <button className="text-sm text-arc-info hover:text-arc-info font-medium">
            View Docs →
          </button>
        </div>

        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow border border-arc-border-1 p-6">
          <div className="text-3xl mb-3">🔑</div>
          <h3 className="font-semibold text-arc-text-1 mb-2">API Keys</h3>
          <p className="text-sm text-arc-text-2 mb-4">
            Manage API keys and authentication tokens for your integrations
          </p>
          <button className="text-sm text-arc-info hover:text-arc-info font-medium">
            Manage Keys →
          </button>
        </div>

        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow border border-arc-border-1 p-6">
          <div className="text-3xl mb-3">📊</div>
          <h3 className="font-semibold text-arc-text-1 mb-2">Usage Analytics</h3>
          <p className="text-sm text-arc-text-2 mb-4">
            Monitor API usage, rate limits, and performance metrics
          </p>
          <button className="text-sm text-arc-info hover:text-arc-info font-medium">
            View Analytics →
          </button>
        </div>
      </div>
    </div>
  );
}
