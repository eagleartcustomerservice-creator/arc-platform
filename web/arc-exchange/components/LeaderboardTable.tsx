'use client';

import { DataTable } from '@arc/shared/components';
import type { Column } from '@arc/shared/components';

interface LeaderboardEntry {
  rank: number;
  name: string;
  metric: string;
  value: number;
  change?: number;
}

interface LeaderboardTableProps {
  entries: LeaderboardEntry[];
  metricLabel?: string;
}

export function LeaderboardTable({ entries, metricLabel = 'Returns' }: LeaderboardTableProps) {
  const columns: Column<LeaderboardEntry>[] = [
    {
      key: 'rank',
      header: '#',
      width: '3rem',
      mono: true,
      render: (row) => (
        <span className={row.rank <= 3 ? 'text-[var(--exchange-accent)] font-semibold' : 'text-arc-text-3'}>
          {row.rank}
        </span>
      ),
    },
    { key: 'name', header: 'Name' },
    { key: 'metric', header: 'Category', render: (row) => <span className="text-arc-text-3 text-xs">{row.metric}</span> },
    {
      key: 'value',
      header: metricLabel,
      align: 'right',
      mono: true,
      render: (row) => `$${row.value.toLocaleString()}`,
    },
    {
      key: 'change',
      header: 'Change',
      align: 'right',
      mono: true,
      render: (row) => {
        if (row.change === undefined) return '--';
        return (
          <span className={row.change >= 0 ? 'text-[var(--exchange-accent)]' : 'text-red-400'}>
            {row.change >= 0 ? '+' : ''}{row.change.toFixed(1)}%
          </span>
        );
      },
    },
  ];

  return <DataTable columns={columns} data={entries} rowKey={(row) => `${row.rank}-${row.name}`} emptyMessage="No data available" />;
}
