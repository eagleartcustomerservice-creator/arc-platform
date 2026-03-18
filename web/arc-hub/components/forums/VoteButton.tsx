'use client';

interface Props {
  count: number;
  onVote: (value: 1 | -1) => void;
  vertical?: boolean;
}

export function VoteButton({ count, onVote, vertical = false }: Props) {
  return (
    <div className={`flex ${vertical ? 'flex-col' : ''} items-center gap-0.5`}>
      <button
        onClick={() => onVote(1)}
        className="p-0.5 rounded hover:bg-arc-bg-3 text-arc-text-3 hover:text-arc-success transition-colors"
        title="Upvote"
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 15.75l7.5-7.5 7.5 7.5" />
        </svg>
      </button>
      <span className="text-xs font-semibold text-arc-text-1 min-w-[2ch] text-center">{count}</span>
      <button
        onClick={() => onVote(-1)}
        className="p-0.5 rounded hover:bg-arc-bg-3 text-arc-text-3 hover:text-arc-danger transition-colors"
        title="Downvote"
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
        </svg>
      </button>
    </div>
  );
}
