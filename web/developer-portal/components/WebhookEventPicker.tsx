'use client';

// ---------------------------------------------------------------------------
// WebhookEventPicker — Inline checkbox picker grouped by category
// ---------------------------------------------------------------------------

interface EventDef {
  name: string;
  description: string;
}

interface EventCategory {
  category: string;
  events: EventDef[];
}

const EVENT_CATALOG: EventCategory[] = [
  {
    category: 'Artwork',
    events: [
      { name: 'artwork.created', description: 'A new artwork master has been registered.' },
      { name: 'artwork.updated', description: 'Artwork metadata or state has changed.' },
      { name: 'artwork.deleted', description: 'An artwork master has been removed or archived.' },
    ],
  },
  {
    category: 'Marketplace',
    events: [
      { name: 'order.created', description: 'A new purchase order has been initiated.' },
      { name: 'order.completed', description: 'An order has been fulfilled and payment settled.' },
      { name: 'order.cancelled', description: 'An order has been cancelled.' },
    ],
  },
  {
    category: 'Licensing',
    events: [
      { name: 'license.created', description: 'A new license agreement has been issued.' },
      { name: 'license.renewed', description: 'An existing license has been renewed.' },
      { name: 'license.expired', description: 'A license has reached its expiration date.' },
    ],
  },
  {
    category: 'Blockchain',
    events: [
      { name: 'nft.minted', description: 'A new NFT has been minted on-chain.' },
      { name: 'nft.transferred', description: 'An NFT ownership transfer.' },
    ],
  },
  {
    category: 'ARC TV',
    events: [
      { name: 'device.registered', description: 'A new display device has been registered.' },
      { name: 'playlist.played', description: 'A playlist has begun playback on a device.' },
    ],
  },
];

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface WebhookEventPickerProps {
  selected: string[];
  onChange: (events: string[]) => void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function WebhookEventPicker({ selected, onChange }: WebhookEventPickerProps) {
  const selectedSet = new Set(selected);

  const toggleEvent = (eventName: string) => {
    const next = new Set(selectedSet);
    if (next.has(eventName)) {
      next.delete(eventName);
    } else {
      next.add(eventName);
    }
    onChange(Array.from(next));
  };

  const toggleCategory = (category: EventCategory) => {
    const categoryEvents = category.events.map((e) => e.name);
    const allSelected = categoryEvents.every((e) => selectedSet.has(e));

    const next = new Set(selectedSet);
    if (allSelected) {
      categoryEvents.forEach((e) => next.delete(e));
    } else {
      categoryEvents.forEach((e) => next.add(e));
    }
    onChange(Array.from(next));
  };

  return (
    <div className="space-y-4">
      {EVENT_CATALOG.map((category) => {
        const categoryEvents = category.events.map((e) => e.name);
        const allSelected = categoryEvents.every((e) => selectedSet.has(e));
        const someSelected = categoryEvents.some((e) => selectedSet.has(e));

        return (
          <div
            key={category.category}
            className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 overflow-hidden"
          >
            {/* Category header with select-all toggle */}
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-arc-border-1">
              <span className="text-[0.6875rem] font-semibold uppercase tracking-widest text-arc-text-3">
                {category.category}
              </span>
              <button
                type="button"
                onClick={() => toggleCategory(category)}
                className="text-[0.6875rem] font-medium text-arc-info hover:text-arc-gold-1 transition-colors"
              >
                {allSelected ? 'Deselect All' : 'Select All'}
              </button>
            </div>

            {/* Event checkboxes */}
            <div className="divide-y divide-arc-border-1/40">
              {category.events.map((event) => {
                const isChecked = selectedSet.has(event.name);
                return (
                  <label
                    key={event.name}
                    className="flex items-start gap-3 px-4 py-3 cursor-pointer hover:bg-arc-bg-2 transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleEvent(event.name)}
                      className="mt-0.5 h-4 w-4 rounded border-arc-border-1 bg-arc-bg-2 accent-[var(--arc-gold-1)] cursor-pointer"
                    />
                    <div className="flex-1 min-w-0">
                      <code className="text-xs font-mono text-arc-info">
                        {event.name}
                      </code>
                      <p className="text-xs text-arc-text-3 mt-0.5">
                        {event.description}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Selection summary */}
      <p className="text-xs text-arc-text-3">
        {selected.length} of 13 events selected
      </p>
    </div>
  );
}

export default WebhookEventPicker;
