'use client';

/**
 * Webhook Debugger
 *
 * Test and debug webhook endpoints with request history
 */

import { useState } from 'react';

interface WebhookLog {
  id: string;
  timestamp: string;
  event: string;
  url: string;
  status: number;
  statusText: string;
  requestBody: any;
  responseBody: any;
  duration: number;
}

export function WebhookDebugger() {
  const [webhookUrl, setWebhookUrl] = useState('https://example.com/webhook');
  const [eventType, setEventType] = useState('user.created');
  const [payload, setPayload] = useState(JSON.stringify({
    event: 'user.created',
    timestamp: new Date().toISOString(),
    data: {
      id: 'usr_123',
      email: 'user@example.com',
      name: 'Test User',
    },
  }, null, 2));

  const [logs, setLogs] = useState<WebhookLog[]>([
    {
      id: '1',
      timestamp: new Date(Date.now() - 300000).toISOString(),
      event: 'user.created',
      url: 'https://example.com/webhook',
      status: 200,
      statusText: 'OK',
      requestBody: { event: 'user.created', data: { id: 'usr_122' } },
      responseBody: { success: true },
      duration: 145,
    },
    {
      id: '2',
      timestamp: new Date(Date.now() - 600000).toISOString(),
      event: 'payment.completed',
      url: 'https://example.com/webhook',
      status: 500,
      statusText: 'Internal Server Error',
      requestBody: { event: 'payment.completed', data: { amount: 5000 } },
      responseBody: { error: 'Database connection failed' },
      duration: 2340,
    },
  ]);

  const [selectedLog, setSelectedLog] = useState<WebhookLog | null>(null);
  const [isSending, setIsSending] = useState(false);

  const eventTemplates = [
    { name: 'user.created', label: 'User Created' },
    { name: 'user.updated', label: 'User Updated' },
    { name: 'payment.completed', label: 'Payment Completed' },
    { name: 'nft.minted', label: 'NFT Minted' },
    { name: 'order.placed', label: 'Order Placed' },
    { name: 'certification.approved', label: 'Certification Approved' },
  ];

  const handleSendWebhook = async () => {
    setIsSending(true);
    const startTime = Date.now();

    try {
      // TODO: Replace with actual webhook dispatch
      await new Promise(resolve => setTimeout(resolve, 800));

      const newLog: WebhookLog = {
        id: `log_${Date.now()}`,
        timestamp: new Date().toISOString(),
        event: eventType,
        url: webhookUrl,
        status: 200,
        statusText: 'OK',
        requestBody: JSON.parse(payload),
        responseBody: { success: true, received: true },
        duration: Date.now() - startTime,
      };

      setLogs(prev => [newLog, ...prev]);
      setSelectedLog(newLog);
    } catch (error) {
      const errorLog: WebhookLog = {
        id: `log_${Date.now()}`,
        timestamp: new Date().toISOString(),
        event: eventType,
        url: webhookUrl,
        status: 500,
        statusText: 'Error',
        requestBody: JSON.parse(payload),
        responseBody: { error: String(error) },
        duration: Date.now() - startTime,
      };

      setLogs(prev => [errorLog, ...prev]);
      setSelectedLog(errorLog);
    } finally {
      setIsSending(false);
    }
  };

  const loadTemplate = (eventName: string) => {
    setEventType(eventName);
    const templates: Record<string, any> = {
      'user.created': {
        event: 'user.created',
        timestamp: new Date().toISOString(),
        data: { id: 'usr_123', email: 'user@example.com', name: 'Test User' },
      },
      'payment.completed': {
        event: 'payment.completed',
        timestamp: new Date().toISOString(),
        data: { id: 'pay_456', amount: 5000, currency: 'USD' },
      },
      'nft.minted': {
        event: 'nft.minted',
        timestamp: new Date().toISOString(),
        data: { tokenId: '789', contractAddress: '0x...', owner: '0x...' },
      },
    };

    setPayload(JSON.stringify(templates[eventName] || {}, null, 2));
  };

  const getStatusColor = (status: number) => {
    if (status < 300) return 'bg-arc-success-dim text-arc-success';
    if (status < 400) return 'bg-arc-info-dim text-arc-info';
    if (status < 500) return 'bg-arc-warning-dim text-arc-warning';
    return 'bg-arc-danger-dim text-arc-danger';
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Configuration Panel */}
      <div className="lg:col-span-1 bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow border border-arc-border-1">
        <div className="p-4 border-b border-arc-border-1 bg-arc-bg-1">
          <h3 className="font-semibold text-arc-text-1">Send Webhook</h3>
        </div>

        <div className="p-4 space-y-4">
          {/* Webhook URL */}
          <div>
            <label className="block text-xs font-semibold text-arc-text-2 mb-2">Webhook URL</label>
            <input
              type="text"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://example.com/webhook"
              className="w-full px-3 py-2 border border-arc-border-2 rounded font-mono text-sm focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
            />
          </div>

          {/* Event Type */}
          <div>
            <label className="block text-xs font-semibold text-arc-text-2 mb-2">Event Type</label>
            <div className="space-y-2">
              {eventTemplates.map((template) => (
                <button
                  key={template.name}
                  onClick={() => loadTemplate(template.name)}
                  className={`w-full text-left px-3 py-2 rounded text-sm font-medium transition-colors ${
                    eventType === template.name
                      ? 'bg-arc-info-dim text-arc-info border border-arc-info'
                      : 'bg-arc-bg-1 text-arc-text-2 border border-arc-border-1 hover:bg-arc-bg-2'
                  }`}
                >
                  {template.label}
                </button>
              ))}
            </div>
          </div>

          {/* Payload */}
          <div>
            <label className="block text-xs font-semibold text-arc-text-2 mb-2">Payload (JSON)</label>
            <textarea
              value={payload}
              onChange={(e) => setPayload(e.target.value)}
              className="w-full h-48 px-3 py-2 border border-arc-border-2 rounded font-mono text-xs focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
            />
          </div>

          {/* Send Button */}
          <button
            onClick={handleSendWebhook}
            disabled={isSending}
            className="w-full px-4 py-3 bg-arc-gold-3 text-white font-semibold rounded hover:bg-arc-gold-3 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
          >
            {isSending ? (
              <>
                <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"></div>
                Sending...
              </>
            ) : (
              <>
                <span>🔔</span>
                Send Webhook
              </>
            )}
          </button>
        </div>
      </div>

      {/* Logs Panel */}
      <div className="lg:col-span-2 bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow border border-arc-border-1">
        <div className="p-4 border-b border-arc-border-1 bg-arc-bg-1 flex items-center justify-between">
          <h3 className="font-semibold text-arc-text-1">Webhook History</h3>
          <button
            onClick={() => setLogs([])}
            className="text-xs text-arc-danger hover:text-arc-danger font-medium"
          >
            Clear All
          </button>
        </div>

        <div className="divide-y divide-arc-border-1 max-h-[600px] overflow-y-auto">
          {logs.length === 0 ? (
            <div className="p-12 text-center text-arc-text-3">
              <p className="text-4xl mb-2">📡</p>
              <p>No webhook logs yet</p>
              <p className="text-sm mt-1">Send a webhook to see logs here</p>
            </div>
          ) : (
            logs.map((log) => (
              <div
                key={log.id}
                onClick={() => setSelectedLog(log)}
                className={`p-4 cursor-pointer transition-colors ${
                  selectedLog?.id === log.id ? 'bg-arc-info-dim' : 'hover:bg-arc-bg-1'
                }`}
              >
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <span className="text-sm font-semibold text-arc-text-1">{log.event}</span>
                    <p className="text-xs text-arc-text-3 mt-0.5">
                      {new Date(log.timestamp).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-1 rounded text-xs font-semibold ${getStatusColor(log.status)}`}>
                      {log.status} {log.statusText}
                    </span>
                    <span className="text-xs text-arc-text-2">{log.duration}ms</span>
                  </div>
                </div>

                {selectedLog?.id === log.id && (
                  <div className="mt-4 space-y-3">
                    <div>
                      <p className="text-xs font-semibold text-arc-text-2 mb-1">Request URL</p>
                      <code className="block bg-arc-bg-2 rounded px-2 py-1 text-xs font-mono">
                        {log.url}
                      </code>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-arc-text-2 mb-1">Request Body</p>
                      <pre className="bg-arc-bg-2 rounded p-2 text-xs font-mono overflow-x-auto">
                        {JSON.stringify(log.requestBody, null, 2)}
                      </pre>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-arc-text-2 mb-1">Response Body</p>
                      <pre className="bg-arc-bg-2 rounded p-2 text-xs font-mono overflow-x-auto">
                        {JSON.stringify(log.responseBody, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
