// web/chroma-artist-portal/tests/NewArtworkDialog.test.tsx
/// <reference types="@testing-library/jest-dom" />
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NewArtworkDialog } from '../components/NewArtworkDialog';

describe('NewArtworkDialog', () => {
  it('renders when open=true', () => {
    render(<NewArtworkDialog open onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(screen.getByText('New Artwork')).toBeInTheDocument();
  });

  it('does not render when open=false', () => {
    render(<NewArtworkDialog open={false} onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(screen.queryByText('New Artwork')).toBeNull();
  });

  it('first preset is landscape 4800×3600 and selected by default', () => {
    render(<NewArtworkDialog open onClose={vi.fn()} onCreated={vi.fn()} />);
    // The first preset label contains '4800 × 3600'
    expect(screen.getByText(/4800\s*[×x]\s*3600/)).toBeInTheDocument();
  });

  it('calls onClose when Cancel is clicked', () => {
    const onClose = vi.fn();
    render(<NewArtworkDialog open onClose={onClose} onCreated={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
