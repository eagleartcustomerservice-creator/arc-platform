'use client';

import { useState, useCallback, useRef } from 'react';

const SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'] as const;

const INPUT_CLS =
  'rounded-lg border border-arc-border-1 bg-arc-bg-3 text-arc-text-1 px-2.5 py-1.5 text-sm focus:border-[#f77f00] focus:ring-1 focus:ring-[#f77f00] outline-none w-full';

export interface RosterEntry {
  name: string;
  number: string;
  size: string;
}

interface RosterEditorProps {
  entries: RosterEntry[];
  onEntriesChange: (entries: RosterEntry[]) => void;
}

function parseCSV(text: string): RosterEntry[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return [];

  // Detect header row
  const firstLine = lines[0].toLowerCase();
  const hasHeader = firstLine.includes('name') || firstLine.includes('number') || firstLine.includes('size');
  const startIdx = hasHeader ? 1 : 0;

  // Parse header to determine column order
  let nameCol = 0;
  let numberCol = 1;
  let sizeCol = 2;

  if (hasHeader) {
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    headers.forEach((h, i) => {
      if (h.includes('name')) nameCol = i;
      else if (h.includes('number') || h === '#' || h === 'no') numberCol = i;
      else if (h.includes('size')) sizeCol = i;
    });
  }

  const entries: RosterEntry[] = [];
  for (let i = startIdx; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    if (cols.length === 0 || !cols[nameCol]?.trim()) continue;

    const rawSize = (cols[sizeCol] ?? 'M').toUpperCase().trim();
    const size = SIZES.includes(rawSize as typeof SIZES[number]) ? rawSize : 'M';

    entries.push({
      name: cols[nameCol]?.trim() ?? '',
      number: cols[numberCol]?.trim() ?? '',
      size,
    });
  }

  return entries;
}

export function RosterEditor({ entries, onEntriesChange }: RosterEditorProps) {
  const [dragActive, setDragActive] = useState(false);
  const [parsedCount, setParsedCount] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result;
      if (typeof text !== 'string') return;
      const parsed = parseCSV(text);
      if (parsed.length > 0) {
        onEntriesChange(parsed);
        setParsedCount(parsed.length);
      }
    };
    reader.readAsText(file);
  }, [onEntriesChange]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files[0];
    if (file && (file.name.endsWith('.csv') || file.type === 'text/csv' || file.type === 'text/plain')) {
      handleFile(file);
    }
  }, [handleFile]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setDragActive(false);
  }, []);

  const updateEntry = useCallback((index: number, field: keyof RosterEntry, value: string) => {
    const updated = entries.map((entry, i) =>
      i === index ? { ...entry, [field]: value } : entry,
    );
    onEntriesChange(updated);
  }, [entries, onEntriesChange]);

  const removeEntry = useCallback((index: number) => {
    onEntriesChange(entries.filter((_, i) => i !== index));
  }, [entries, onEntriesChange]);

  const addRow = useCallback(() => {
    onEntriesChange([...entries, { name: '', number: '', size: 'M' }]);
  }, [entries, onEntriesChange]);

  const clearAll = useCallback(() => {
    if (window.confirm('Clear all roster entries?')) {
      onEntriesChange([]);
      setParsedCount(null);
    }
  }, [onEntriesChange]);

  return (
    <div className="space-y-4">
      {/* CSV Upload Zone */}
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-xl px-4 py-3 text-center cursor-pointer transition-colors ${
          dragActive
            ? 'border-[#f77f00] bg-[#f77f00]/10'
            : 'border-arc-border-1 bg-arc-bg-3/50 hover:border-[#f77f00]/40'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
          }}
        />
        <p className="text-sm text-arc-text-2">
          <span className="text-[#f77f00] font-medium">Upload CSV</span>
          {' '}or drag & drop (Name, Number, Size columns)
        </p>
        {parsedCount !== null && (
          <p className="text-xs text-arc-text-3 mt-1">
            Parsed {parsedCount} entries from CSV
          </p>
        )}
      </div>

      {/* Inline Spreadsheet Table */}
      <div className="border border-arc-border-1 rounded-xl overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="bg-arc-bg-2">
              <th className="text-left text-xs font-medium text-arc-text-3 px-3 py-2">Name</th>
              <th className="text-left text-xs font-medium text-arc-text-3 px-3 py-2 w-20">Number</th>
              <th className="text-left text-xs font-medium text-arc-text-3 px-3 py-2 w-24">Size</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {entries.map((entry, i) => (
              <tr key={i} className="border-t border-arc-border-1">
                <td className="px-2 py-1.5">
                  <input
                    type="text"
                    value={entry.name}
                    onChange={(e) => updateEntry(i, 'name', e.target.value)}
                    className={INPUT_CLS}
                    placeholder="Player name"
                  />
                </td>
                <td className="px-2 py-1.5">
                  <input
                    type="text"
                    value={entry.number}
                    onChange={(e) => updateEntry(i, 'number', e.target.value)}
                    className={INPUT_CLS}
                    placeholder="#"
                  />
                </td>
                <td className="px-2 py-1.5">
                  <select
                    value={entry.size}
                    onChange={(e) => updateEntry(i, 'size', e.target.value)}
                    className={INPUT_CLS}
                  >
                    {SIZES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </td>
                <td className="px-2 py-1.5 text-center">
                  <button
                    type="button"
                    onClick={() => removeEntry(i)}
                    className="text-arc-text-3 hover:text-red-400 transition-colors text-sm"
                    aria-label={`Remove ${entry.name || 'entry'}`}
                  >
                    &times;
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Add Row */}
        <div className="border-t border-arc-border-1 px-3 py-2">
          <button
            type="button"
            onClick={addRow}
            className="text-sm font-medium text-[#f77f00] hover:text-[#e06f00] transition-colors"
          >
            + Add Row
          </button>
        </div>
      </div>

      {/* Footer: count + clear */}
      <div className="flex items-center justify-between">
        <span className="text-sm text-arc-text-3">
          {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
        </span>
        {entries.length > 0 && (
          <button
            type="button"
            onClick={clearAll}
            className="text-sm font-medium text-red-400 hover:text-red-300 transition-colors"
          >
            Clear All
          </button>
        )}
      </div>
    </div>
  );
}
