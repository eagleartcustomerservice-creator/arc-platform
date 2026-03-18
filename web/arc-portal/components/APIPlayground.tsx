'use client';

/**
 * API Playground
 *
 * Interactive API testing and exploration tool
 */

import { useState } from 'react';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestConfig {
  method: HttpMethod;
  endpoint: string;
  headers: Record<string, string>;
  body: string;
}

export function APIPlayground() {
  const [config, setConfig] = useState<RequestConfig>({
    method: 'GET',
    endpoint: '/v1/users',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer YOUR_TOKEN_HERE',
    },
    body: '',
  });

  const [response, setResponse] = useState<{
    status?: number;
    statusText?: string;
    headers?: Record<string, string>;
    body?: any;
    time?: number;
  } | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'headers' | 'body'>('headers');

  const handleSendRequest = async () => {
    setIsLoading(true);
    const startTime = Date.now();

    try {
      // TODO: Replace with actual API call
      await new Promise(resolve => setTimeout(resolve, 500));

      // Mock response
      const mockResponse = {
        status: 200,
        statusText: 'OK',
        headers: {
          'content-type': 'application/json',
          'x-request-id': `req_${Math.random().toString(36).substr(2, 9)}`,
        },
        body: {
          ok: true,
          data: [
            { id: '1', email: 'user1@example.com', name: 'User One' },
            { id: '2', email: 'user2@example.com', name: 'User Two' },
          ],
        },
        time: Date.now() - startTime,
      };

      setResponse(mockResponse);
    } catch (error) {
      setResponse({
        status: 500,
        statusText: 'Error',
        body: { error: 'Request failed', message: String(error) },
        time: Date.now() - startTime,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const updateHeader = (key: string, value: string) => {
    setConfig(prev => ({
      ...prev,
      headers: { ...prev.headers, [key]: value },
    }));
  };

  const removeHeader = (key: string) => {
    setConfig(prev => {
      const { [key]: _, ...rest } = prev.headers;
      return { ...prev, headers: rest };
    });
  };

  const addHeader = () => {
    const key = prompt('Header name:');
    if (key) {
      updateHeader(key, '');
    }
  };

  const getMethodColor = (method: HttpMethod) => {
    const colors = {
      GET: 'bg-arc-info-dim text-arc-info',
      POST: 'bg-arc-success-dim text-arc-success',
      PUT: 'bg-arc-warning-dim text-arc-warning',
      PATCH: 'bg-arc-gold-dim text-arc-gold-3',
      DELETE: 'bg-arc-danger-dim text-arc-danger',
    };
    return colors[method];
  };

  const quickTemplates = [
    { name: 'List Users', method: 'GET' as HttpMethod, endpoint: '/v1/users' },
    { name: 'Get User', method: 'GET' as HttpMethod, endpoint: '/v1/users/:id' },
    { name: 'Create User', method: 'POST' as HttpMethod, endpoint: '/v1/users', body: '{\n  "email": "new@example.com",\n  "name": "New User"\n}' },
    { name: 'Update User', method: 'PUT' as HttpMethod, endpoint: '/v1/users/:id', body: '{\n  "name": "Updated Name"\n}' },
    { name: 'Delete User', method: 'DELETE' as HttpMethod, endpoint: '/v1/users/:id' },
  ];

  const loadTemplate = (template: typeof quickTemplates[0]) => {
    setConfig(prev => ({
      ...prev,
      method: template.method,
      endpoint: template.endpoint,
      body: template.body || '',
    }));
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Request Panel */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow border border-arc-border-1">
        <div className="p-4 border-b border-arc-border-1 bg-arc-bg-1">
          <h3 className="font-semibold text-arc-text-1">Request</h3>
        </div>

        <div className="p-4 space-y-4">
          {/* Quick Templates */}
          <div>
            <label className="block text-xs font-semibold text-arc-text-2 mb-2">Quick Templates</label>
            <div className="flex flex-wrap gap-2">
              {quickTemplates.map((template) => (
                <button
                  key={template.name}
                  onClick={() => loadTemplate(template)}
                  className="px-3 py-1.5 text-xs font-medium bg-arc-bg-2 text-arc-text-2 rounded hover:bg-arc-bg-3 transition-colors"
                >
                  {template.name}
                </button>
              ))}
            </div>
          </div>

          {/* Method + Endpoint */}
          <div>
            <label className="block text-xs font-semibold text-arc-text-2 mb-2">Endpoint</label>
            <div className="flex gap-2">
              <select
                value={config.method}
                onChange={(e) => setConfig({ ...config, method: e.target.value as HttpMethod })}
                className={`px-3 py-2 rounded font-semibold text-sm border border-arc-border-2 focus:outline-none focus:ring-2 focus:ring-arc-gold-1 ${getMethodColor(
                  config.method
                )}`}
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="PATCH">PATCH</option>
                <option value="DELETE">DELETE</option>
              </select>
              <input
                type="text"
                value={config.endpoint}
                onChange={(e) => setConfig({ ...config, endpoint: e.target.value })}
                placeholder="/v1/resource"
                className="flex-1 px-3 py-2 border border-arc-border-2 rounded focus:outline-none focus:ring-2 focus:ring-arc-gold-1 font-mono text-sm"
              />
            </div>
          </div>

          {/* Tabs */}
          <div>
            <div className="flex border-b border-arc-border-1">
              <button
                onClick={() => setActiveTab('headers')}
                className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === 'headers'
                    ? 'border-arc-info text-arc-info'
                    : 'border-transparent text-arc-text-2 hover:text-arc-text-1'
                }`}
              >
                Headers
              </button>
              <button
                onClick={() => setActiveTab('body')}
                className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === 'body'
                    ? 'border-arc-info text-arc-info'
                    : 'border-transparent text-arc-text-2 hover:text-arc-text-1'
                }`}
              >
                Body
              </button>
            </div>

            {/* Headers Tab */}
            {activeTab === 'headers' && (
              <div className="mt-4 space-y-2">
                {Object.entries(config.headers).map(([key, value]) => (
                  <div key={key} className="flex gap-2">
                    <input
                      type="text"
                      value={key}
                      readOnly
                      className="flex-1 px-3 py-2 border border-arc-border-2 rounded text-sm bg-arc-bg-1 font-mono"
                    />
                    <input
                      type="text"
                      value={value}
                      onChange={(e) => updateHeader(key, e.target.value)}
                      className="flex-1 px-3 py-2 border border-arc-border-2 rounded text-sm font-mono"
                    />
                    <button
                      onClick={() => removeHeader(key)}
                      className="px-3 py-2 text-arc-danger hover:bg-arc-danger-dim rounded transition-colors"
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <button
                  onClick={addHeader}
                  className="text-sm text-arc-info hover:text-arc-info font-medium"
                >
                  + Add Header
                </button>
              </div>
            )}

            {/* Body Tab */}
            {activeTab === 'body' && (
              <div className="mt-4">
                <textarea
                  value={config.body}
                  onChange={(e) => setConfig({ ...config, body: e.target.value })}
                  placeholder="Request body (JSON)"
                  className="w-full h-48 px-3 py-2 border border-arc-border-2 rounded font-mono text-sm focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
                />
              </div>
            )}
          </div>

          {/* Send Button */}
          <button
            onClick={handleSendRequest}
            disabled={isLoading}
            className="w-full px-4 py-3 bg-arc-info text-white font-semibold rounded hover:bg-arc-info disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <>
                <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"></div>
                Sending...
              </>
            ) : (
              <>
                <span>⚡</span>
                Send Request
              </>
            )}
          </button>
        </div>
      </div>

      {/* Response Panel */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow border border-arc-border-1">
        <div className="p-4 border-b border-arc-border-1 bg-arc-bg-1">
          <h3 className="font-semibold text-arc-text-1">Response</h3>
        </div>

        {response ? (
          <div className="p-4 space-y-4">
            {/* Status */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span
                  className={`px-3 py-1 rounded font-semibold text-sm ${
                    response.status && response.status < 300
                      ? 'bg-arc-success-dim text-arc-success'
                      : 'bg-arc-danger-dim text-arc-danger'
                  }`}
                >
                  {response.status} {response.statusText}
                </span>
                <span className="text-sm text-arc-text-2">{response.time}ms</span>
              </div>
            </div>

            {/* Response Headers */}
            {response.headers && (
              <div>
                <p className="text-xs font-semibold text-arc-text-2 mb-2">Response Headers</p>
                <div className="bg-arc-bg-1 rounded p-3 font-mono text-xs space-y-1">
                  {Object.entries(response.headers).map(([key, value]) => (
                    <div key={key}>
                      <span className="text-arc-info">{key}:</span> {value}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Response Body */}
            <div>
              <p className="text-xs font-semibold text-arc-text-2 mb-2">Response Body</p>
              <pre className="bg-arc-bg-1 rounded p-3 font-mono text-xs overflow-x-auto">
                {JSON.stringify(response.body, null, 2)}
              </pre>
            </div>
          </div>
        ) : (
          <div className="p-12 text-center text-arc-text-3">
            <p className="text-4xl mb-2">🚀</p>
            <p>Send a request to see the response</p>
          </div>
        )}
      </div>
    </div>
  );
}
