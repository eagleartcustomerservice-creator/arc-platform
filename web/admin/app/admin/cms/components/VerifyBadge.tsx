'use client';

export function VerifyBadge(props: { status: 'unknown' | 'match' | 'mismatch' | 'missing'; title?: string }) {
  const cls =
    props.status === 'match' ? 'bg-green-50 text-green-700 border-green-200' :
    props.status === 'mismatch' ? 'bg-red-50 text-red-700 border-red-200' :
    props.status === 'missing' ? 'bg-gray-50 text-gray-700 border-gray-200' :
    'bg-gray-50 text-gray-700 border-gray-200';

  const label =
    props.status === 'match' ? 'MATCH' :
    props.status === 'mismatch' ? 'MISMATCH' :
    props.status === 'missing' ? 'MISSING' :
    '\u2014';

  return (
    <span className={`inline-flex rounded-xl border px-2 py-1 text-xs font-mono ${cls}`} title={props.title ?? ''}>
      {label}
    </span>
  );
}
