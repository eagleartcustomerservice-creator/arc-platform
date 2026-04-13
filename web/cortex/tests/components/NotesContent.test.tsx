import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

vi.mock('../../lib/personalAI/useNotes', () => ({
  useNotes: vi.fn(),
}));

import { useNotes } from '../../lib/personalAI/useNotes';
import { NotesContent } from '../../components/NotesContent';

const mockUseNotes = useNotes as ReturnType<typeof vi.fn>;

const makeNote = (overrides = {}) => ({
  id: 'n1', body: 'Test body', tags: ['work'], pinned: false,
  created_at: '2026-04-12T09:00:00', updated_at: '2026-04-12T09:00:00',
  ...overrides,
});

const defaultHook = {
  notes: [makeNote()],
  digest: { count: 1, themes: ['work'], flagged_count: 0 },
  loading: false,
  error: null,
  createNote: vi.fn().mockResolvedValue(makeNote({ id: 'n2', body: 'New note' })),
  updateNote: vi.fn().mockResolvedValue(undefined),
  pinNote: vi.fn().mockResolvedValue(undefined),
  deleteNote: vi.fn().mockResolvedValue(undefined),
  searchNotes: vi.fn().mockResolvedValue([]),
  refreshDigest: vi.fn(),
};

beforeEach(() => {
  mockUseNotes.mockReturnValue(defaultHook);
});

describe('NotesContent', () => {
  it('renders note body in the grid', () => {
    render(<NotesContent />);
    expect(screen.getByText('Test body')).toBeInTheDocument();
  });

  it('renders AI digest bar with theme', () => {
    render(<NotesContent />);
    expect(screen.getByText(/work/i)).toBeInTheDocument();
  });

  it('hides digest bar when digest is null', () => {
    mockUseNotes.mockReturnValue({ ...defaultHook, digest: null });
    render(<NotesContent />);
    expect(screen.queryByText(/Themes:/i)).not.toBeInTheDocument();
  });

  it('pinned notes show pin indicator', () => {
    mockUseNotes.mockReturnValue({
      ...defaultHook,
      notes: [makeNote({ pinned: true })],
    });
    render(<NotesContent />);
    expect(screen.getByText('📌')).toBeInTheDocument();
  });

  it('filters notes by tag when tag chip is clicked', () => {
    mockUseNotes.mockReturnValue({
      ...defaultHook,
      notes: [
        makeNote({ id: 'n1', body: 'Work note', tags: ['work'] }),
        makeNote({ id: 'n2', body: 'Personal note', tags: ['personal'] }),
      ],
    });
    render(<NotesContent />);
    fireEvent.click(screen.getByText('work'));
    expect(screen.queryByText('Personal note')).not.toBeInTheDocument();
    expect(screen.getByText('Work note')).toBeInTheDocument();
  });
});
