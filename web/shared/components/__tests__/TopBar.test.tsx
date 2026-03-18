import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TopBar } from '../TopBar';

describe('TopBar', () => {
  it('renders title when provided', () => {
    render(<TopBar title="Dashboard" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
  });

  it('does not render title when not provided', () => {
    render(<TopBar />);
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });

  it('renders actions when provided', () => {
    render(<TopBar actions={<button>Export</button>} />);
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument();
  });

  it('shows userName and displays first initial in avatar', () => {
    render(<TopBar userName="Alice" />);
    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('A')).toBeInTheDocument();
  });

  it('shows environment badge for staging with warning colors', () => {
    const { container } = render(<TopBar environment="staging" />);
    const badge = screen.getByText('staging');
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain('text-arc-warning');
    expect(badge.className).toContain('bg-arc-warning-dim');
  });

  it('shows environment badge for development with info colors', () => {
    const { container } = render(<TopBar environment="development" />);
    const badge = screen.getByText('development');
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain('text-arc-info');
    expect(badge.className).toContain('bg-arc-info-dim');
  });

  it('does not show environment badge for production', () => {
    render(<TopBar environment="production" />);
    expect(screen.queryByText('production')).not.toBeInTheDocument();
  });

  it('renders search input when onSearch is provided', () => {
    const onSearch = vi.fn();
    render(<TopBar onSearch={onSearch} />);
    expect(screen.getByPlaceholderText('Search...')).toBeInTheDocument();
  });

  it('does not render search input when onSearch is not provided', () => {
    render(<TopBar />);
    expect(screen.queryByPlaceholderText('Search...')).not.toBeInTheDocument();
  });

  it('calls onSearch with input value when typing', async () => {
    const onSearch = vi.fn();
    const user = userEvent.setup();
    render(<TopBar onSearch={onSearch} />);
    const input = screen.getByPlaceholderText('Search...');
    await user.type(input, 'hello');
    expect(onSearch).toHaveBeenCalledWith('h');
    expect(onSearch).toHaveBeenCalledWith('he');
    expect(onSearch).toHaveBeenCalledWith('hel');
    expect(onSearch).toHaveBeenCalledWith('hell');
    expect(onSearch).toHaveBeenCalledWith('hello');
    expect(onSearch).toHaveBeenCalledTimes(5);
  });
});
