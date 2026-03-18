import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppShell } from '../AppShell';

describe('AppShell', () => {
  const defaultProps = {
    sidebar: <div>Sidebar Content</div>,
    topbar: <div>Topbar Content</div>,
    portal: 'Admin',
  };

  it('renders children in the main area', () => {
    render(
      <AppShell {...defaultProps}>
        <p>Main Content</p>
      </AppShell>,
    );
    const main = screen.getByRole('main');
    expect(main).toHaveTextContent('Main Content');
  });

  it('renders sidebar content in aside element', () => {
    render(
      <AppShell {...defaultProps}>
        <p>Body</p>
      </AppShell>,
    );
    const aside = screen.getByRole('complementary');
    expect(aside).toHaveTextContent('Sidebar Content');
  });

  it('renders topbar content in header element', () => {
    render(
      <AppShell {...defaultProps}>
        <p>Body</p>
      </AppShell>,
    );
    const header = screen.getByRole('banner');
    expect(header).toHaveTextContent('Topbar Content');
  });

  it('shows ARC branding', () => {
    render(
      <AppShell {...defaultProps}>
        <p>Body</p>
      </AppShell>,
    );
    expect(screen.getByText('ARC')).toBeInTheDocument();
  });

  it('shows portal name', () => {
    render(
      <AppShell {...defaultProps}>
        <p>Body</p>
      </AppShell>,
    );
    expect(screen.getByText('Admin')).toBeInTheDocument();
  });

  it('has a collapse button with correct aria-label', () => {
    render(
      <AppShell {...defaultProps}>
        <p>Body</p>
      </AppShell>,
    );
    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toBeInTheDocument();
  });

  it('toggles aria-label to "Expand sidebar" after clicking collapse', async () => {
    const user = userEvent.setup();
    render(
      <AppShell {...defaultProps}>
        <p>Body</p>
      </AppShell>,
    );
    const toggle = screen.getByRole('button', { name: 'Collapse sidebar' });
    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();
  });
});
