'use client';

import { DataTable } from '@arc/shared/components';
import type { Column } from '@arc/shared/components';

interface Holding {
  listing_id: string;
  title: string;
  shares: number;
  avg_cost: number;
  current_price: number;
}

interface HoldingsTableProps {
  holdings: Holding[];
}

export function HoldingsTable({ holdings }: HoldingsTableProps) {
  const columns: Column<Holding>[] = [
    { key: 'title', header: 'Artwork' },
    { key: 'shares', header: 'Shares', align: 'right', mono: true },
    {
      key: 'avg_cost',
      header: 'Avg Cost',
      align: 'right',
      mono: true,
      render: (row) => `$${row.avg_cost.toFixed(2)}`,
    },
    {
      key: 'current_price',
      header: 'Current',
      align: 'right',
      mono: true,
      render: (row) => `$${row.current_price.toFixed(2)}`,
    },
    {
      key: 'pnl',
      header: 'P&L',
      align: 'right',
      mono: true,
      render: (row) => {
        const pnl = (row.current_price - row.avg_cost) * row.shares;
        const pct = row.avg_cost > 0 ? ((row.current_price - row.avg_cost) / row.avg_cost) * 100 : 0;
        return (
          <span className={pnl >= 0 ? 'text-[var(--exchange-accent)]' : 'text-red-400'}>
            {pnl >= 0 ? '+' : ''}${pnl.toFixed(2)} ({pct >= 0 ? '+' : ''}{pct.toFixed(1)}%)
          </span>
        );
      },
    },
  ];

  return <DataTable columns={columns} data={holdings} rowKey={(row) => row.listing_id} emptyMessage="No holdings yet" />;
}
