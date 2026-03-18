'use client';

export function RenderBadge({ status }: { status: string }) {
  const cls =
    status === 'succeeded'
      ? 'bg-green-50 text-green-700 border-green-200'
      : status === 'failed'
        ? 'bg-red-50 text-red-700 border-red-200'
        : status === 'running'
          ? 'bg-yellow-50 text-yellow-800 border-yellow-200'
          : 'bg-gray-50 text-gray-700 border-gray-200';

  return (
    <span className={`inline-flex rounded-xl border px-2 py-1 text-xs font-mono ${cls}`}>
      {status}
    </span>
  );
}
