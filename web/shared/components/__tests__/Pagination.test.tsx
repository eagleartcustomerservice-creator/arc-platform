import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Pagination } from '../Pagination';

describe('Pagination', () => {
  // ── Rendering ───────────────────────────────────────────────────────

  it('renders navigation element', () => {
    render(<Pagination page={1} totalPages={5} onPageChange={() => {}} />);
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toBeInTheDocument();
  });

  it('renders correct number of page buttons', () => {
    render(<Pagination page={1} totalPages={5} onPageChange={() => {}} />);
    for (let i = 1; i <= 5; i++) {
      expect(screen.getByRole('button', { name: `Page ${i}` })).toBeInTheDocument();
    }
  });

  it('highlights current page', () => {
    render(<Pagination page={3} totalPages={5} onPageChange={() => {}} />);
    const currentBtn = screen.getByRole('button', { name: 'Page 3' });
    expect(currentBtn).toHaveAttribute('aria-current', 'page');
  });

  it('returns null when totalPages <= 1 and no page size options', () => {
    const { container } = render(<Pagination page={1} totalPages={1} onPageChange={() => {}} />);
    expect(container.innerHTML).toBe('');
  });

  // ── Navigation ──────────────────────────────────────────────────────

  it('calls onPageChange when page button clicked', async () => {
    const onPageChange = vi.fn();
    const user = userEvent.setup();
    render(<Pagination page={1} totalPages={5} onPageChange={onPageChange} />);
    await user.click(screen.getByRole('button', { name: 'Page 3' }));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it('calls onPageChange with page+1 on Next click', async () => {
    const onPageChange = vi.fn();
    const user = userEvent.setup();
    render(<Pagination page={2} totalPages={5} onPageChange={onPageChange} />);
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it('calls onPageChange with page-1 on Previous click', async () => {
    const onPageChange = vi.fn();
    const user = userEvent.setup();
    render(<Pagination page={3} totalPages={5} onPageChange={onPageChange} />);
    await user.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  // ── Edge Cases ──────────────────────────────────────────────────────

  it('disables Previous on first page', () => {
    render(<Pagination page={1} totalPages={5} onPageChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  });

  it('disables Next on last page', () => {
    render(<Pagination page={5} totalPages={5} onPageChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });

  // ── Ellipsis ────────────────────────────────────────────────────────

  it('shows ellipsis for large page counts', () => {
    const { container } = render(<Pagination page={5} totalPages={20} onPageChange={() => {}} />);
    const ellipses = container.querySelectorAll('[aria-hidden="true"]');
    expect(ellipses.length).toBeGreaterThan(0);
  });

  it('always shows first and last page', () => {
    render(<Pagination page={10} totalPages={20} onPageChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Page 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Page 20' })).toBeInTheDocument();
  });

  // ── Range Text ──────────────────────────────────────────────────────

  it('shows range text when totalItems and pageSize are provided', () => {
    render(
      <Pagination page={2} totalPages={10} totalItems={200} pageSize={20} onPageChange={() => {}} />
    );
    expect(screen.getByText(/21–40 of 200/)).toBeInTheDocument();
  });

  it('clamps range end to totalItems', () => {
    render(
      <Pagination page={10} totalPages={10} totalItems={195} pageSize={20} onPageChange={() => {}} />
    );
    expect(screen.getByText(/181–195 of 195/)).toBeInTheDocument();
  });

  // ── Page Size Selector ──────────────────────────────────────────────

  it('renders page size selector', () => {
    render(
      <Pagination
        page={1} totalPages={10} pageSize={20}
        pageSizeOptions={[10, 20, 50]}
        onPageChange={() => {}}
        onPageSizeChange={() => {}}
      />
    );
    expect(screen.getByRole('combobox', { name: 'Items per page' })).toBeInTheDocument();
  });

  it('calls onPageSizeChange when size changes', async () => {
    const onPageSizeChange = vi.fn();
    const user = userEvent.setup();
    render(
      <Pagination
        page={1} totalPages={10} pageSize={20}
        pageSizeOptions={[10, 20, 50]}
        onPageChange={() => {}}
        onPageSizeChange={onPageSizeChange}
      />
    );
    await user.selectOptions(screen.getByRole('combobox', { name: 'Items per page' }), '50');
    expect(onPageSizeChange).toHaveBeenCalledWith(50);
  });
});
