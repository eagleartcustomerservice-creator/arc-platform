import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SideNav, NavSection } from '../SideNav';
import type { NavItem } from '../SideNav';

const baseItems: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: <span>icon</span> },
  { href: '/assets', label: 'Assets', icon: <span>icon</span> },
  { href: '/settings', label: 'Settings', icon: <span>icon</span> },
];

describe('SideNav', () => {
  it('renders all nav items as links', () => {
    render(<SideNav items={baseItems} />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(3);
  });

  it('each link has correct href', () => {
    render(<SideNav items={baseItems} />);
    expect(screen.getByRole('link', { name: /Dashboard/ })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: /Assets/ })).toHaveAttribute('href', '/assets');
    expect(screen.getByRole('link', { name: /Settings/ })).toHaveAttribute('href', '/settings');
  });

  it('each link shows its label text', () => {
    render(<SideNav items={baseItems} />);
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Assets')).toBeInTheDocument();
    expect(screen.getByText('Settings')).toBeInTheDocument();
  });

  it('active item via active prop has gold styling', () => {
    const items: NavItem[] = [
      { href: '/dashboard', label: 'Dashboard', icon: <span>icon</span>, active: true },
      { href: '/assets', label: 'Assets', icon: <span>icon</span> },
    ];
    render(<SideNav items={items} />);
    const activeLink = screen.getByRole('link', { name: /Dashboard/ });
    expect(activeLink.className).toContain('bg-arc-gold-dim');
  });

  it('active item via currentPath match has gold styling', () => {
    render(<SideNav items={baseItems} currentPath="/assets" />);
    const activeLink = screen.getByRole('link', { name: /Assets/ });
    expect(activeLink.className).toContain('bg-arc-gold-dim');
  });

  it('non-active items do not have gold styling', () => {
    render(<SideNav items={baseItems} currentPath="/assets" />);
    const inactiveLink = screen.getByRole('link', { name: /Dashboard/ });
    expect(inactiveLink.className).not.toContain('bg-arc-gold-dim');
  });

  it('badge shown when greater than 0', () => {
    const items: NavItem[] = [
      { href: '/inbox', label: 'Inbox', icon: <span>icon</span>, badge: 5 },
    ];
    render(<SideNav items={items} />);
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('badge shows 99+ when greater than 99', () => {
    const items: NavItem[] = [
      { href: '/inbox', label: 'Inbox', icon: <span>icon</span>, badge: 150 },
    ];
    render(<SideNav items={items} />);
    expect(screen.getByText('99+')).toBeInTheDocument();
  });

  it('badge not shown when undefined', () => {
    const items: NavItem[] = [
      { href: '/inbox', label: 'Inbox', icon: <span>icon</span> },
    ];
    const { container } = render(<SideNav items={items} />);
    const badges = container.querySelectorAll('.rounded-full');
    expect(badges).toHaveLength(0);
  });

  it('badge not shown when 0', () => {
    const items: NavItem[] = [
      { href: '/inbox', label: 'Inbox', icon: <span>icon</span>, badge: 0 },
    ];
    const { container } = render(<SideNav items={items} />);
    const badges = container.querySelectorAll('.rounded-full');
    expect(badges).toHaveLength(0);
  });
});

describe('NavSection', () => {
  it('renders label in uppercase', () => {
    render(<NavSection label="Management" />);
    const label = screen.getByText('Management');
    expect(label).toBeInTheDocument();
    expect(label.className).toContain('uppercase');
  });
});
