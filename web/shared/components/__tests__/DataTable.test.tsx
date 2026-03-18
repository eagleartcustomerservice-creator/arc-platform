import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTable } from '../DataTable';

interface TestRow {
  id: string;
  name: string;
  amount: number;
}

const columns = [
  { key: 'id', header: 'ID', mono: true },
  { key: 'name', header: 'Name' },
  { key: 'amount', header: 'Amount', align: 'right' as const },
];

const data: TestRow[] = [
  { id: 'ART-001', name: 'Sunset Canvas', amount: 1200 },
  { id: 'ART-002', name: 'Ocean Waves', amount: 800 },
  { id: 'ART-003', name: 'Mountain Peak', amount: 1500 },
];

describe('DataTable', () => {
  it('renders a table element', () => {
    render(<DataTable columns={columns} data={data} rowKey={(r) => r.id} />);
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('renders column headers', () => {
    render(<DataTable columns={columns} data={data} rowKey={(r) => r.id} />);
    expect(screen.getByText('ID')).toBeInTheDocument();
    expect(screen.getByText('Name')).toBeInTheDocument();
    expect(screen.getByText('Amount')).toBeInTheDocument();
  });

  it('renders row data', () => {
    render(<DataTable columns={columns} data={data} rowKey={(r) => r.id} />);
    expect(screen.getByText('ART-001')).toBeInTheDocument();
    expect(screen.getByText('Sunset Canvas')).toBeInTheDocument();
    expect(screen.getByText('1200')).toBeInTheDocument();
  });

  it('renders all rows', () => {
    render(<DataTable columns={columns} data={data} rowKey={(r) => r.id} />);
    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(4); // 1 header + 3 data
  });

  it('shows empty message when no data', () => {
    render(<DataTable columns={columns} data={[]} rowKey={(r: TestRow) => r.id} />);
    expect(screen.getByText('No data available')).toBeInTheDocument();
  });

  it('shows custom empty message', () => {
    render(
      <DataTable columns={columns} data={[]} rowKey={(r: TestRow) => r.id} emptyMessage="No artworks found" />
    );
    expect(screen.getByText('No artworks found')).toBeInTheDocument();
  });

  it('calls onRowClick when row is clicked', async () => {
    const onRowClick = vi.fn();
    const user = userEvent.setup();
    render(<DataTable columns={columns} data={data} rowKey={(r) => r.id} onRowClick={onRowClick} />);
    await user.click(screen.getByText('Sunset Canvas'));
    expect(onRowClick).toHaveBeenCalledWith(data[0]);
  });

  it('uses custom render function', () => {
    const customColumns = [
      ...columns,
      { key: 'status', header: 'Status', render: () => <span data-testid="badge">Active</span> },
    ];
    render(<DataTable columns={customColumns} data={data} rowKey={(r) => r.id} />);
    expect(screen.getAllByTestId('badge')).toHaveLength(3);
  });

  it('applies mono font to mono columns', () => {
    const { container } = render(<DataTable columns={columns} data={data} rowKey={(r) => r.id} />);
    const monoCell = container.querySelector('.font-mono');
    expect(monoCell).toBeInTheDocument();
  });

  it('supports compact mode', () => {
    const { container } = render(<DataTable columns={columns} data={data} rowKey={(r) => r.id} compact />);
    const firstCell = container.querySelector('td');
    expect(firstCell?.className).toContain('px-3');
  });
});
