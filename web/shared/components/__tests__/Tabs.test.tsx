import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tabs, TabPanel } from '../Tabs';

const tabs = [
  { id: 'overview', label: 'Overview' },
  { id: 'details', label: 'Details' },
  { id: 'history', label: 'History' },
];

describe('Tabs', () => {
  // ── Rendering ───────────────────────────────────────────────────────

  it('renders all tab labels', () => {
    render(<Tabs tabs={tabs} />);
    expect(screen.getByText('Overview')).toBeInTheDocument();
    expect(screen.getByText('Details')).toBeInTheDocument();
    expect(screen.getByText('History')).toBeInTheDocument();
  });

  it('renders with tablist role', () => {
    render(<Tabs tabs={tabs} />);
    expect(screen.getByRole('tablist')).toBeInTheDocument();
  });

  it('renders each tab with tab role', () => {
    render(<Tabs tabs={tabs} />);
    const tabElements = screen.getAllByRole('tab');
    expect(tabElements).toHaveLength(3);
  });

  it('first tab is selected by default', () => {
    render(<Tabs tabs={tabs} />);
    const firstTab = screen.getByRole('tab', { name: 'Overview' });
    expect(firstTab).toHaveAttribute('aria-selected', 'true');
  });

  it('respects defaultValue', () => {
    render(<Tabs tabs={tabs} defaultValue="details" />);
    expect(screen.getByRole('tab', { name: 'Details' })).toHaveAttribute('aria-selected', 'true');
  });

  // ── Controlled Mode ─────────────────────────────────────────────────

  it('respects controlled value', () => {
    render(<Tabs tabs={tabs} value="history" />);
    expect(screen.getByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'true');
  });

  it('calls onChange on tab click', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Tabs tabs={tabs} onChange={onChange} />);
    await user.click(screen.getByRole('tab', { name: 'Details' }));
    expect(onChange).toHaveBeenCalledWith('details');
  });

  // ── Variants ────────────────────────────────────────────────────────

  it('renders underline variant by default', () => {
    const { container } = render(<Tabs tabs={tabs} />);
    expect(container.querySelector('[aria-hidden="true"]')).toBeInTheDocument(); // gold indicator
  });

  it('renders pills variant', () => {
    render(<Tabs tabs={tabs} variant="pills" />);
    expect(screen.getByRole('tablist')).toBeInTheDocument();
  });

  // ── Disabled Tabs ───────────────────────────────────────────────────

  it('renders disabled tab as non-interactive', () => {
    const disabledTabs = [
      ...tabs,
      { id: 'settings', label: 'Settings', disabled: true },
    ];
    render(<Tabs tabs={disabledTabs} />);
    expect(screen.getByRole('tab', { name: 'Settings' })).toBeDisabled();
  });

  // ── Badge ───────────────────────────────────────────────────────────

  it('renders badge count', () => {
    const badgeTabs = [{ id: 'alerts', label: 'Alerts', badge: 5 }];
    render(<Tabs tabs={badgeTabs} />);
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  // ── Keyboard Navigation ─────────────────────────────────────────────

  it('navigates tabs with ArrowRight', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Tabs tabs={tabs} onChange={onChange} />);
    const firstTab = screen.getByRole('tab', { name: 'Overview' });
    firstTab.focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenCalledWith('details');
  });

  it('navigates tabs with ArrowLeft (wraps around)', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Tabs tabs={tabs} onChange={onChange} />);
    const firstTab = screen.getByRole('tab', { name: 'Overview' });
    firstTab.focus();
    await user.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenCalledWith('history');
  });

  // ── ARIA ────────────────────────────────────────────────────────────

  it('sets aria-controls on tabs', () => {
    render(<Tabs tabs={tabs} />);
    const tabElements = screen.getAllByRole('tab');
    tabElements.forEach(tab => {
      expect(tab).toHaveAttribute('aria-controls');
    });
  });

  it('only active tab has tabIndex 0', () => {
    render(<Tabs tabs={tabs} />);
    const tabElements = screen.getAllByRole('tab');
    const activeTab = tabElements.find(t => t.getAttribute('aria-selected') === 'true');
    const inactiveTabs = tabElements.filter(t => t.getAttribute('aria-selected') !== 'true');
    expect(activeTab).toHaveAttribute('tabindex', '0');
    inactiveTabs.forEach(tab => expect(tab).toHaveAttribute('tabindex', '-1'));
  });
});

describe('TabPanel', () => {
  it('renders children when active', () => {
    render(<TabPanel tabId="overview" activeTab="overview"><p>Panel content</p></TabPanel>);
    expect(screen.getByText('Panel content')).toBeInTheDocument();
  });

  it('does not render when inactive', () => {
    render(<TabPanel tabId="details" activeTab="overview"><p>Hidden</p></TabPanel>);
    expect(screen.queryByText('Hidden')).not.toBeInTheDocument();
  });

  it('has tabpanel role', () => {
    render(<TabPanel tabId="overview" activeTab="overview"><p>Panel</p></TabPanel>);
    expect(screen.getByRole('tabpanel')).toBeInTheDocument();
  });
});
