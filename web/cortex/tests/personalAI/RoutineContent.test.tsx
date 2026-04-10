import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

vi.mock('../../lib/personalAI/useRoutine', () => ({
  useRoutine: vi.fn(),
}));

import { useRoutine } from '../../lib/personalAI/useRoutine';
import { RoutineContent } from '../../components/RoutineContent';
import type { ScheduleBlock, Habit, HabitCompletion } from '../../lib/personalAI/routineClient';

const mockUseRoutine = useRoutine as ReturnType<typeof vi.fn>;

const block: ScheduleBlock = {
  id: 'b1', title: 'Standup', date: '2026-04-08',
  time: '09:30', duration_min: 30, color: 'blue',
};

const habit: Habit = {
  id: 'h1', title: 'Morning run', time: '06:00',
  duration_min: 30, color: 'green',
};

const completion: HabitCompletion = {
  habit_id: 'h1', date: '2026-04-08', done: true,
};

const defaultHook = {
  day: { blocks: [block], habits: [habit], completions: [completion] },
  loading: false,
  error: null,
  selectedDate: '2026-04-08',
  setDate: vi.fn(),
  addBlock: vi.fn(),
  removeBlock: vi.fn(),
  addHabit: vi.fn(),
  removeHabit: vi.fn(),
  toggleCompletion: vi.fn(),
  timelineItems: [
    { type: 'habit' as const, item: habit, status: 'done' as const },
    { type: 'now' as const },
    { type: 'block' as const, item: block, status: 'upcoming' as const },
  ],
};

beforeEach(() => {
  mockUseRoutine.mockReturnValue(defaultHook);
});

describe('RoutineContent', () => {
  it('renders habit title', () => {
    render(<RoutineContent />);
    expect(screen.getByText('Morning run')).toBeInTheDocument();
  });

  it('renders block title', () => {
    render(<RoutineContent />);
    expect(screen.getByText('Standup')).toBeInTheDocument();
  });

  it('renders NOW marker', () => {
    render(<RoutineContent />);
    expect(screen.getByText('NOW')).toBeInTheDocument();
  });

  it('calls toggleCompletion when habit checkbox is clicked', () => {
    render(<RoutineContent />);
    const checkbox = screen.getByRole('button', { name: /toggle h1/i });
    fireEvent.click(checkbox);
    expect(defaultHook.toggleCompletion).toHaveBeenCalledWith('h1');
  });
});
