'use client';

export function JsonBox({ value }: { value: unknown }) {
  return (
    <pre className="text-xs bg-gray-50 rounded-xl p-3 overflow-auto max-h-[28rem]">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}
