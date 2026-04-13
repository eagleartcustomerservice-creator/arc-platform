import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { CommandPalette } from '../../components/CommandPalette';

describe('CommandPalette', () => {
  it('renders search input', () => {
    render(<CommandPalette onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByPlaceholderText(/Search actions/i)).toBeInTheDocument();
  });

  it('shows all actions when query is empty', () => {
    render(<CommandPalette onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('📅 Create event')).toBeInTheDocument();
    expect(screen.getByText('📝 New note')).toBeInTheDocument();
  });

  it('filters actions by query', () => {
    render(<CommandPalette onSelect={vi.fn()} onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText(/Search actions/i), { target: { value: 'email' } });
    expect(screen.getByText('✉️ Send email')).toBeInTheDocument();
    expect(screen.queryByText('📅 Create event')).not.toBeInTheDocument();
  });

  it('calls onSelect with the action message when item clicked', () => {
    const onSelect = vi.fn();
    render(<CommandPalette onSelect={onSelect} onClose={vi.fn()} />);
    fireEvent.click(screen.getByText('📅 Create event'));
    expect(onSelect).toHaveBeenCalledWith('Create a calendar event for me');
  });

  it('calls onClose when Escape pressed', () => {
    const onClose = vi.fn();
    render(<CommandPalette onSelect={vi.fn()} onClose={onClose} />);
    fireEvent.keyDown(screen.getByPlaceholderText(/Search actions/i), { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
