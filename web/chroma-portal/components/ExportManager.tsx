'use client';

/**
 * Export Manager Component
 *
 * Universal export system for all data types with format options
 */

import { useState } from 'react';

interface ExportManagerProps {
  data: any[];
  filename: string;
  formats?: ('csv' | 'json' | 'pdf')[];
}

export function ExportManager({ data, filename, formats = ['csv', 'json'] }: ExportManagerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedFormat, setSelectedFormat] = useState<'csv' | 'json' | 'pdf'>('csv');
  const [includeHeaders, setIncludeHeaders] = useState(true);

  const exportToCSV = (data: any[], includeHeaders: boolean) => {
    if (data.length === 0) return;

    const headers = Object.keys(data[0]);
    let csv = '';

    if (includeHeaders) {
      csv = headers.join(',') + '\n';
    }

    data.forEach((row) => {
      const values = headers.map((header) => {
        const value = row[header];
        // Handle values with commas, quotes, or newlines
        if (typeof value === 'string' && (value.includes(',') || value.includes('"') || value.includes('\n'))) {
          return `"${value.replace(/"/g, '""')}"`;
        }
        return value;
      });
      csv += values.join(',') + '\n';
    });

    return csv;
  };

  const exportToJSON = (data: any[]) => {
    return JSON.stringify(data, null, 2);
  };

  const downloadFile = (content: string, filename: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExport = () => {
    if (data.length === 0) {
      alert('No data to export');
      return;
    }

    const timestamp = new Date().toISOString().split('T')[0];
    let content: string;
    let mimeType: string;
    let extension: string;

    switch (selectedFormat) {
      case 'csv':
        content = exportToCSV(data, includeHeaders) || '';
        mimeType = 'text/csv';
        extension = 'csv';
        break;

      case 'json':
        content = exportToJSON(data);
        mimeType = 'application/json';
        extension = 'json';
        break;

      case 'pdf':
        alert('PDF export coming soon!');
        return;

      default:
        return;
    }

    downloadFile(content, `${filename}_${timestamp}.${extension}`, mimeType);
    setIsOpen(false);
  };

  return (
    <div className="relative">
      {/* Trigger Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-4 py-2 bg-arc-success text-white rounded-[var(--arc-radius-button)] hover:bg-arc-success font-medium text-sm transition-colors"
      >
        <span>📥</span>
        <span>Export</span>
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
          />

          {/* Menu */}
          <div className="absolute right-0 mt-2 w-80 bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-panel)] border border-arc-border-1 z-50">
            <div className="p-4">
              <h3 className="font-semibold text-arc-text-1 mb-4">Export Data</h3>

              {/* Format Selection */}
              <div className="mb-4">
                <label className="block text-sm font-medium text-arc-text-2 mb-2">
                  Format
                </label>
                <div className="space-y-2">
                  {formats.includes('csv') && (
                    <label className="flex items-center gap-3 p-2 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-1 cursor-pointer">
                      <input
                        type="radio"
                        name="format"
                        value="csv"
                        checked={selectedFormat === 'csv'}
                        onChange={(e) => setSelectedFormat(e.target.value as 'csv')}
                        className="h-4 w-4 text-arc-info"
                      />
                      <div className="flex-1">
                        <p className="text-sm font-medium text-arc-text-1">CSV</p>
                        <p className="text-xs text-arc-text-2">Comma-separated values</p>
                      </div>
                    </label>
                  )}

                  {formats.includes('json') && (
                    <label className="flex items-center gap-3 p-2 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-1 cursor-pointer">
                      <input
                        type="radio"
                        name="format"
                        value="json"
                        checked={selectedFormat === 'json'}
                        onChange={(e) => setSelectedFormat(e.target.value as 'json')}
                        className="h-4 w-4 text-arc-info"
                      />
                      <div className="flex-1">
                        <p className="text-sm font-medium text-arc-text-1">JSON</p>
                        <p className="text-xs text-arc-text-2">JavaScript Object Notation</p>
                      </div>
                    </label>
                  )}

                  {formats.includes('pdf') && (
                    <label className="flex items-center gap-3 p-2 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-1 cursor-pointer opacity-50">
                      <input
                        type="radio"
                        name="format"
                        value="pdf"
                        disabled
                        className="h-4 w-4 text-arc-info"
                      />
                      <div className="flex-1">
                        <p className="text-sm font-medium text-arc-text-1">PDF</p>
                        <p className="text-xs text-arc-text-2">Coming soon</p>
                      </div>
                    </label>
                  )}
                </div>
              </div>

              {/* Options */}
              {selectedFormat === 'csv' && (
                <div className="mb-4">
                  <label className="flex items-center gap-3 p-2 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeHeaders}
                      onChange={(e) => setIncludeHeaders(e.target.checked)}
                      className="h-4 w-4 text-arc-info rounded"
                    />
                    <span className="text-sm text-arc-text-1">Include column headers</span>
                  </label>
                </div>
              )}

              {/* Stats */}
              <div className="mb-4 p-3 bg-arc-bg-1 rounded-[var(--arc-radius-button)]">
                <p className="text-xs text-arc-text-2">
                  Ready to export <span className="font-semibold text-arc-text-1">{data.length}</span> record{data.length !== 1 ? 's' : ''}
                </p>
              </div>

              {/* Actions */}
              <div className="flex gap-2">
                <button
                  onClick={() => setIsOpen(false)}
                  className="flex-1 px-4 py-2 bg-arc-bg-2 text-arc-text-2 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-3 font-medium text-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={handleExport}
                  disabled={data.length === 0}
                  className="flex-1 px-4 py-2 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info font-medium text-sm disabled:bg-arc-bg-3 disabled:cursor-not-allowed"
                >
                  Export
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
