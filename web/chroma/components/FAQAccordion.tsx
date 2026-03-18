'use client';

/**
 * FAQAccordion — Collapsible Q&A sections
 */

import { useState } from 'react';

export interface FAQItem {
  question: string;
  answer: string;
}

interface FAQAccordionProps {
  items: FAQItem[];
}

export function FAQAccordion({ items }: FAQAccordionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <div className="divide-y divide-arc-border-1 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2">
      {items.map((item, i) => {
        const isOpen = openIndex === i;
        return (
          <div key={i}>
            <button
              onClick={() => setOpenIndex(isOpen ? null : i)}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-arc-bg-3/30"
              aria-expanded={isOpen}
            >
              <span className="text-sm font-medium text-arc-text-1">{item.question}</span>
              <svg
                className={`w-5 h-5 shrink-0 text-arc-text-3 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {isOpen && (
              <div className="px-5 pb-4">
                <p className="text-sm leading-relaxed text-arc-text-2">{item.answer}</p>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
