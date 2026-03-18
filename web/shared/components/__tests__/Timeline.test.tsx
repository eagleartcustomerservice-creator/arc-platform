import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Timeline } from '../Timeline';
import type { TimelineEvent } from '../Timeline';

const baseEvents: TimelineEvent[] = [
  {
    id: 'evt-1',
    timestamp: '2024-06-15T14:30:00Z',
    title: 'Asset certified',
    description: 'Certificate of authenticity generated',
    status: 'gold',
    actor: 'admin@arc.art',
  },
  {
    id: 'evt-2',
    timestamp: '2024-06-15T12:00:00Z',
    title: 'Metadata uploaded',
    status: 'success',
  },
  {
    id: 'evt-3',
    timestamp: '2024-06-14T09:15:00Z',
    title: 'Draft created',
    description: 'Initial master asset draft',
    status: 'neutral',
    actor: 'artist@example.com',
  },
];

describe('Timeline', () => {
  it('renders all events', () => {
    render(<Timeline events={baseEvents} />);
    expect(screen.getByText('Asset certified')).toBeInTheDocument();
    expect(screen.getByText('Metadata uploaded')).toBeInTheDocument();
    expect(screen.getByText('Draft created')).toBeInTheDocument();
  });

  it('each event shows its title', () => {
    render(<Timeline events={baseEvents} />);
    baseEvents.forEach((evt) => {
      expect(screen.getByText(evt.title)).toBeInTheDocument();
    });
  });

  it('renders timestamp in a <time> element', () => {
    render(<Timeline events={baseEvents} />);
    const timeElements = document.querySelectorAll('time');
    expect(timeElements).toHaveLength(baseEvents.length);
    timeElements.forEach((el) => {
      expect(el.textContent).toBeTruthy();
    });
  });

  it('shows description when provided', () => {
    render(<Timeline events={baseEvents} />);
    expect(screen.getByText('Certificate of authenticity generated')).toBeInTheDocument();
    expect(screen.getByText('Initial master asset draft')).toBeInTheDocument();
  });

  it('does not render description paragraph when not provided', () => {
    const eventsWithoutDesc: TimelineEvent[] = [
      { id: 'no-desc', timestamp: '2024-01-01T00:00:00Z', title: 'No description event' },
    ];
    const { container } = render(<Timeline events={eventsWithoutDesc} />);
    const paragraphs = container.querySelectorAll('p');
    // Only the title paragraph should exist, no description paragraph
    const texts = Array.from(paragraphs).map((p) => p.textContent);
    expect(texts).toContain('No description event');
    expect(texts).toHaveLength(1);
  });

  it('shows actor with "by" prefix when provided', () => {
    render(<Timeline events={baseEvents} />);
    expect(screen.getByText('by admin@arc.art')).toBeInTheDocument();
    expect(screen.getByText('by artist@example.com')).toBeInTheDocument();
  });

  it('does not render actor when not provided', () => {
    const eventsNoActor: TimelineEvent[] = [
      { id: 'no-actor', timestamp: '2024-01-01T00:00:00Z', title: 'Solo event' },
    ];
    render(<Timeline events={eventsNoActor} />);
    expect(screen.queryByText(/^by /)).not.toBeInTheDocument();
  });

  it('renders empty events array without error', () => {
    const { container } = render(<Timeline events={[]} />);
    expect(container).toBeInTheDocument();
  });

  it('applies custom className', () => {
    const { container } = render(<Timeline events={[]} className="mt-8 custom-timeline" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain('mt-8');
    expect(root.className).toContain('custom-timeline');
  });
});
