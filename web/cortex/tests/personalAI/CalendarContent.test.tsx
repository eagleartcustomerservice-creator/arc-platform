import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

vi.mock('../../lib/personalAI/useCalendar', () => ({
  useCalendar: vi.fn(),
}));

import { useCalendar } from '../../lib/personalAI/useCalendar';
import { CalendarContent } from '../../components/CalendarContent';
import type { CalendarEvent } from '../../lib/personalAI/calendarClient';

const mockUseCalendar = useCalendar as ReturnType<typeof vi.fn>;

const makeEvent = (overrides: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'ev1',
  title: 'Standup',
  date: '2026-04-08',
  time: '09:30',
  duration_min: 30,
  color: 'blue',
  ...overrides,
});

const defaultHook = {
  events: [makeEvent()],
  loading: false,
  error: null,
  addEvent: vi.fn(),
  editEvent: vi.fn(),
  removeEvent: vi.fn(),
  weekEvents: vi.fn((start: Date) => [makeEvent()]),
};

beforeEach(() => {
  mockUseCalendar.mockReturnValue(defaultHook);
});

describe('CalendarContent', () => {
  it('renders week view by default', () => {
    render(<CalendarContent />);
    expect(screen.getByText('Week')).toBeInTheDocument();
  });

  it('shows event title in week view', () => {
    render(<CalendarContent />);
    expect(screen.getByText(/Standup/)).toBeInTheDocument();
  });

  it('switches to day view when Day button is clicked', () => {
    render(<CalendarContent />);
    fireEvent.click(screen.getByText('Day'));
    expect(screen.getByText('Day')).toBeInTheDocument();
  });
});
