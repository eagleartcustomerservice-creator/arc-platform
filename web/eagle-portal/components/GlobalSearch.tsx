'use client';

/**
 * Global Search Component — Eagle Portal
 *
 * Quick search across print jobs, orders, shipments, and QC reports
 */

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

interface SearchResult {
  id: string;
  type: 'print_job' | 'order' | 'shipment' | 'qc_report' | 'material';
  title: string;
  subtitle: string;
  href: string;
}

export function GlobalSearch() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  // Keyboard shortcut: Cmd+K or Ctrl+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === 'k') {
        e.preventDefault();
        setIsOpen(true);
      }
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Focus input when opened
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  // Search debounce
  useEffect(() => {
    if (!query) {
      setResults([]);
      return;
    }

    setIsLoading(true);
    const timer = setTimeout(() => {
      performSearch(query);
    }, 300);

    return () => clearTimeout(timer);
  }, [query]);

  const performSearch = async (searchQuery: string) => {
    try {
      // TODO: Replace with actual search API
      const mockResults = generateMockResults(searchQuery);
      setResults(mockResults);
      setSelectedIndex(0);
    } catch (error) {
      console.error('Search failed:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const generateMockResults = (searchQuery: string): SearchResult[] => {
    const q = searchQuery.toLowerCase();
    const allResults: SearchResult[] = [
      { id: '1', type: 'print_job', title: 'Print Job #PJ-1042', subtitle: 'Giclée 24×36 — In Progress', href: '/print?id=1042' },
      { id: '2', type: 'print_job', title: 'Print Job #PJ-1041', subtitle: 'Canvas 16×20 — Queued', href: '/print?id=1041' },
      { id: '3', type: 'order', title: 'Order #ORD-5823', subtitle: '$425.00 — 3 items — Processing', href: '/fulfillment?id=5823' },
      { id: '4', type: 'order', title: 'Order #ORD-5820', subtitle: '$180.00 — 1 item — Completed', href: '/fulfillment?id=5820' },
      { id: '5', type: 'shipment', title: 'Shipment #SHP-2201', subtitle: 'FedEx Priority — In Transit', href: '/shipping?id=2201' },
      { id: '6', type: 'qc_report', title: 'QC Report #QC-890', subtitle: 'Color calibration — Passed', href: '/qc?id=890' },
      { id: '7', type: 'material', title: 'Hahnemühle Photo Rag 308', subtitle: 'Stock: 42 sheets — Low', href: '/print?material=photo-rag-308' },
    ];

    return allResults.filter(result =>
      result.title.toLowerCase().includes(q) ||
      result.subtitle.toLowerCase().includes(q)
    ).slice(0, 8);
  };

  const handleSelect = (result: SearchResult) => {
    router.push(result.href);
    setIsOpen(false);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => Math.min(prev + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter' && results[selectedIndex]) {
      e.preventDefault();
      handleSelect(results[selectedIndex]);
    }
  };

  const getTypeIcon = (type: SearchResult['type']) => {
    const icons = {
      print_job: '🖨️',
      order: '📦',
      shipment: '🚚',
      qc_report: '🔍',
      material: '📄',
    };
    return icons[type];
  };

  const getTypeBadge = (type: SearchResult['type']) => {
    const labels: Record<string, string> = {
      print_job: 'Print',
      order: 'Order',
      shipment: 'Ship',
      qc_report: 'QC',
      material: 'Material',
    };
    return (
      <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded-full bg-[#f77f00]/15 text-[#f77f00] border border-[#f77f00]/30">
        {labels[type]}
      </span>
    );
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="flex items-center gap-2 px-3 py-1.5 bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-2 hover:border-arc-border-2 transition-colors"
      >
        <svg className="w-4 h-4 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        <span className="text-sm text-arc-text-3 hidden sm:inline">Search...</span>
        <kbd className="hidden lg:inline-block px-1.5 py-0.5 text-[10px] font-mono bg-arc-bg-2 text-arc-text-3 border border-arc-border-1 rounded">
          ⌘K
        </kbd>
      </button>
    );
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50"
        onClick={() => setIsOpen(false)}
      />

      {/* Search Modal */}
      <div className="fixed inset-0 z-50 flex items-start justify-center pt-20">
        <div
          className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] shadow-2xl w-full max-w-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Search Input */}
          <div className="p-4 border-b border-arc-border-1">
            <div className="flex items-center gap-3">
              <svg className="w-5 h-5 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
              <input
                ref={inputRef}
                type="text"
                placeholder="Search print jobs, orders, shipments..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                className="flex-1 text-base bg-transparent text-arc-text-1 placeholder:text-arc-text-3 outline-none"
              />
              {isLoading && (
                <div className="animate-spin h-5 w-5 border-2 border-[#f77f00] border-t-transparent rounded-full"></div>
              )}
            </div>
          </div>

          {/* Results */}
          {results.length > 0 ? (
            <ul className="max-h-96 overflow-y-auto">
              {results.map((result, index) => (
                <li key={result.id}>
                  <button
                    onClick={() => handleSelect(result)}
                    onMouseEnter={() => setSelectedIndex(index)}
                    className={`w-full flex items-center gap-4 px-4 py-3 text-left transition-colors ${
                      index === selectedIndex
                        ? 'bg-[#f77f00]/10 border-l-4 border-[#f77f00]'
                        : 'hover:bg-arc-bg-3/50 border-l-4 border-transparent'
                    }`}
                  >
                    <span className="text-xl">{getTypeIcon(result.type)}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <p className="text-sm font-medium text-arc-text-1 truncate">{result.title}</p>
                        {getTypeBadge(result.type)}
                      </div>
                      <p className="text-xs text-arc-text-3 truncate">{result.subtitle}</p>
                    </div>
                    <span className="text-arc-text-3">→</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : query ? (
            <div className="p-8 text-center text-arc-text-3 text-sm">
              No results found for &ldquo;{query}&rdquo;
            </div>
          ) : (
            <div className="p-8 text-center text-arc-text-3">
              <p className="text-sm mb-1">Start typing to search</p>
              <p className="text-xs">Search across print jobs, orders, shipments, and more</p>
            </div>
          )}

          {/* Footer */}
          <div className="px-4 py-2.5 border-t border-arc-border-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
            <div className="flex items-center gap-4">
              <span>↑↓ Navigate</span>
              <span>↵ Select</span>
              <span>ESC Close</span>
            </div>
            <span>⌘K to open</span>
          </div>
        </div>
      </div>
    </>
  );
}
