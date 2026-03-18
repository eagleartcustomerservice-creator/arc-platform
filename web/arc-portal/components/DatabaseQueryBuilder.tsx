'use client';

/**
 * Database Query Builder
 *
 * Visual SQL query builder with syntax highlighting and result preview
 */

import { useState } from 'react';

interface QueryResult {
  columns: string[];
  rows: any[][];
  rowCount: number;
  executionTime: number;
}

export function DatabaseQueryBuilder() {
  const [query, setQuery] = useState('SELECT * FROM users LIMIT 10;');
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isExecuting, setIsExecuting] = useState(false);

  const tables = [
    { name: 'users', icon: '👤', columns: ['id', 'email', 'name', 'created_at'] },
    { name: 'transactions', icon: '💰', columns: ['id', 'user_id', 'amount', 'status'] },
    { name: 'nfts', icon: '🖼️', columns: ['id', 'token_id', 'owner', 'metadata'] },
    { name: 'orders', icon: '📦', columns: ['id', 'user_id', 'status', 'total'] },
  ];

  const quickQueries = [
    { name: 'List Users', query: 'SELECT id, email, name, created_at FROM users ORDER BY created_at DESC LIMIT 10;' },
    { name: 'Active Transactions', query: 'SELECT * FROM transactions WHERE status = \'pending\' ORDER BY created_at DESC;' },
    { name: 'Recent Orders', query: 'SELECT o.id, u.email, o.total, o.status FROM orders o JOIN users u ON o.user_id = u.id ORDER BY o.created_at DESC LIMIT 10;' },
    { name: 'User Stats', query: 'SELECT COUNT(*) as total_users, COUNT(CASE WHEN created_at > datetime(\'now\', \'-7 days\') THEN 1 END) as new_this_week FROM users;' },
  ];

  const handleExecuteQuery = async () => {
    setIsExecuting(true);
    setError(null);
    const startTime = Date.now();

    try {
      // TODO: Replace with actual database query
      await new Promise(resolve => setTimeout(resolve, 500));

      // Mock result
      const mockResult: QueryResult = {
        columns: ['id', 'email', 'name', 'created_at'],
        rows: [
          ['1', 'alice@example.com', 'Alice Johnson', '2024-01-15T10:30:00Z'],
          ['2', 'bob@example.com', 'Bob Smith', '2024-01-16T14:22:00Z'],
          ['3', 'carol@example.com', 'Carol Williams', '2024-01-17T09:15:00Z'],
        ],
        rowCount: 3,
        executionTime: Date.now() - startTime,
      };

      setResult(mockResult);
    } catch (err) {
      setError(String(err));
    } finally {
      setIsExecuting(false);
    }
  };

  const insertTableName = (tableName: string) => {
    setQuery(prev => `${prev}\n${tableName}`);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
      {/* Sidebar - Schema Browser */}
      <div className="lg:col-span-1 bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow border border-arc-border-1">
        <div className="p-4 border-b border-arc-border-1 bg-arc-bg-1">
          <h3 className="font-semibold text-arc-text-1 text-sm">Database Schema</h3>
        </div>

        <div className="p-3 space-y-2 max-h-[600px] overflow-y-auto">
          {tables.map((table) => (
            <div key={table.name} className="border border-arc-border-1 rounded-[var(--arc-radius-button)] overflow-hidden">
              <button
                onClick={() => insertTableName(table.name)}
                className="w-full flex items-center gap-2 p-3 hover:bg-arc-bg-1 transition-colors text-left"
              >
                <span className="text-xl">{table.icon}</span>
                <span className="text-sm font-semibold text-arc-text-1">{table.name}</span>
              </button>
              <div className="bg-arc-bg-1 px-3 py-2 border-t border-arc-border-1">
                {table.columns.map((col) => (
                  <div key={col} className="text-xs text-arc-text-2 font-mono py-0.5">
                    • {col}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="p-3 border-t border-arc-border-1">
          <p className="text-xs text-arc-text-3">
            💡 Click table names to insert into query
          </p>
        </div>
      </div>

      {/* Main Panel - Query Editor + Results */}
      <div className="lg:col-span-3 space-y-6">
        {/* Query Editor */}
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow border border-arc-border-1">
          <div className="p-4 border-b border-arc-border-1 bg-arc-bg-1 flex items-center justify-between">
            <h3 className="font-semibold text-arc-text-1">SQL Query Editor</h3>
            <div className="flex items-center gap-2">
              <span className="text-xs text-arc-text-3">Quick Queries:</span>
              {quickQueries.map((q) => (
                <button
                  key={q.name}
                  onClick={() => setQuery(q.query)}
                  className="px-2 py-1 text-xs bg-arc-bg-2 text-arc-text-2 rounded hover:bg-arc-bg-3 transition-colors"
                >
                  {q.name}
                </button>
              ))}
            </div>
          </div>

          <div className="p-4">
            <textarea
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter SQL query..."
              className="w-full h-48 px-4 py-3 border border-arc-border-2 rounded font-mono text-sm focus:outline-none focus:ring-2 focus:ring-arc-gold-1 bg-arc-bg-1"
            />

            <div className="mt-4 flex items-center justify-between">
              <div className="text-xs text-arc-text-3">
                {query.split('\n').length} lines • {query.length} characters
              </div>
              <button
                onClick={handleExecuteQuery}
                disabled={isExecuting || !query.trim()}
                className="px-6 py-2 bg-arc-success text-white font-semibold rounded hover:bg-arc-success disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
              >
                {isExecuting ? (
                  <>
                    <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"></div>
                    Executing...
                  </>
                ) : (
                  <>
                    <span>▶</span>
                    Execute Query
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Query Results */}
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow border border-arc-border-1">
          <div className="p-4 border-b border-arc-border-1 bg-arc-bg-1">
            <h3 className="font-semibold text-arc-text-1">Query Results</h3>
          </div>

          {error && (
            <div className="p-4 bg-arc-danger-dim border-l-4 border-arc-danger">
              <p className="text-sm font-semibold text-arc-danger">Error</p>
              <p className="text-sm text-arc-danger mt-1 font-mono">{error}</p>
            </div>
          )}

          {result ? (
            <div>
              <div className="p-4 bg-arc-success-dim border-b border-arc-success flex items-center justify-between">
                <p className="text-sm font-medium text-arc-success">
                  ✓ Query executed successfully
                </p>
                <div className="flex items-center gap-4 text-xs text-arc-success">
                  <span>{result.rowCount} rows</span>
                  <span>{result.executionTime}ms</span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-arc-border-1">
                  <thead className="bg-arc-bg-1">
                    <tr>
                      {result.columns.map((col) => (
                        <th
                          key={col}
                          className="px-4 py-3 text-left text-xs font-semibold text-arc-text-2 uppercase tracking-wider"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="bg-arc-bg-2 divide-y divide-arc-border-1">
                    {result.rows.map((row, rowIdx) => (
                      <tr key={rowIdx} className="hover:bg-arc-bg-1">
                        {row.map((cell, cellIdx) => (
                          <td
                            key={cellIdx}
                            className="px-4 py-3 text-sm text-arc-text-1 font-mono"
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="p-12 text-center text-arc-text-3">
              <p className="text-4xl mb-2">🗄️</p>
              <p>Execute a query to see results</p>
              <p className="text-sm mt-1">Use the query editor above or select a quick query</p>
            </div>
          )}
        </div>

        {/* Safety Warning */}
        <div className="bg-arc-warning-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-warning">
          <h4 className="font-semibold text-arc-warning text-sm mb-1">⚠️ Safety Notice</h4>
          <p className="text-xs text-arc-warning">
            This tool provides direct database access. Be cautious with UPDATE and DELETE queries.
            All queries are logged for audit purposes. In production, this tool should be restricted
            to authorized administrators only.
          </p>
        </div>
      </div>
    </div>
  );
}
