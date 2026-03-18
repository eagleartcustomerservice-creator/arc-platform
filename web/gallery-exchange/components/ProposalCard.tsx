'use client';

import Link from 'next/link';

interface ProposalCardProps {
  proposalId: string;
  title: string;
  proposalType: string;
  artworkTitle?: string;
  votesFor: number;
  votesAgainst: number;
  votesAbstain: number;
  quorumRequired: number;
  totalVotingPower: number;
  status: string;
  expiresAt?: string;
}

export function ProposalCard({
  proposalId,
  title,
  proposalType,
  artworkTitle,
  votesFor,
  votesAgainst,
  votesAbstain,
  quorumRequired,
  totalVotingPower,
  status,
  expiresAt,
}: ProposalCardProps) {
  const totalVotes = votesFor + votesAgainst + votesAbstain;
  const quorumPct = totalVotingPower > 0 ? (totalVotes / totalVotingPower) * 100 : 0;
  const quorumMet = quorumPct >= quorumRequired;
  const forPct = totalVotes > 0 ? (votesFor / totalVotes) * 100 : 0;
  const againstPct = totalVotes > 0 ? (votesAgainst / totalVotes) * 100 : 0;

  const timeRemaining = expiresAt ? (() => {
    const ms = new Date(expiresAt).getTime() - Date.now();
    if (ms <= 0) return 'Expired';
    const hours = Math.floor(ms / 3600000);
    const days = Math.floor(hours / 24);
    if (days > 0) return `${days}d ${hours % 24}h left`;
    return `${hours}h left`;
  })() : null;

  const statusColors: Record<string, string> = {
    active: 'bg-[var(--exchange-accent-dim)] text-[var(--exchange-accent)] border-[var(--exchange-accent-border)]',
    passed: 'bg-blue-500/10 text-blue-400 border-blue-500',
    rejected: 'bg-red-500/10 text-red-400 border-red-500',
    executed: 'bg-purple-500/10 text-purple-400 border-purple-500',
  };

  return (
    <Link
      href={`/governance/${proposalId}`}
      className="block bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4 hover:border-[var(--exchange-accent-border)] transition-colors"
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <h3 className="text-sm font-semibold text-arc-text-1 line-clamp-2">{title}</h3>
        <span className={`shrink-0 inline-flex px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded-full border ${statusColors[status] ?? 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1'}`}>
          {status}
        </span>
      </div>

      <div className="flex items-center gap-2 mb-3">
        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-arc-bg-3 text-arc-text-3 uppercase tracking-wider">
          {proposalType.replace(/_/g, ' ')}
        </span>
        {artworkTitle && (
          <span className="text-xs text-arc-text-3 truncate">{artworkTitle}</span>
        )}
      </div>

      {/* Vote progress */}
      <div className="h-1.5 bg-arc-bg-3 rounded-full overflow-hidden flex mb-1">
        {forPct > 0 && <div className="bg-[var(--exchange-accent)] h-full" style={{ width: `${forPct}%` }} />}
        {againstPct > 0 && <div className="bg-red-400 h-full" style={{ width: `${againstPct}%` }} />}
      </div>
      <div className="flex items-center justify-between text-[10px] text-arc-text-3">
        <span>{forPct.toFixed(0)}% approve</span>
        <span className={quorumMet ? 'text-[var(--exchange-accent)]' : 'text-arc-text-3'}>
          Quorum: {quorumPct.toFixed(0)}% / {quorumRequired}%
        </span>
      </div>

      {timeRemaining && (
        <p className={`text-[10px] mt-2 ${timeRemaining === 'Expired' ? 'text-red-400' : 'text-arc-text-3'}`}>{timeRemaining}</p>
      )}
    </Link>
  );
}
