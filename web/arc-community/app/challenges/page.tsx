'use client';

export default function ChallengesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-bold text-arc-text-1">Challenges</h1>
        <p className="text-xs text-arc-text-3 mt-0.5">Weekly creative challenges and community contests</p>
      </div>

      {/* Active Challenge Hero */}
      <div className="rounded-xl border border-arc-gold-border bg-gradient-to-br from-arc-bg-2 via-arc-bg-3/50 to-arc-bg-2 p-5">
        <div className="flex items-center gap-2 mb-2">
          <span className="px-2 py-0.5 rounded text-[0.5rem] font-bold bg-emerald-500/10 text-emerald-400 animate-pulse">ACTIVE</span>
          <span className="text-[0.625rem] text-arc-text-3">Ends in 3 days</span>
        </div>
        <h2 className="text-xl font-bold text-arc-text-1 mb-1">Natural Light Only</h2>
        <p className="text-sm text-arc-text-2 mb-3 leading-relaxed">
          Create a work using only natural light as your illumination source. Any medium. Capture the quality, direction, and emotion of sunlight in your art.
        </p>
        <div className="flex flex-wrap gap-4 text-xs text-arc-text-3 mb-4">
          <span className="flex items-center gap-1"><svg className="w-3.5 h-3.5 text-arc-gold-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M16.5 18.75h-9m9 0a3 3 0 013 3h-15a3 3 0 013-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497" /></svg> Featured on ARC Marketplace + 500 REP</span>
          <span>47 submissions</span>
          <span>128 participants</span>
        </div>
        <div className="flex flex-wrap gap-1.5 mb-4">
          {['Photography', 'Painting', 'Digital', 'Mixed Media', 'Open'].map((c) => (
            <span key={c} className="px-2 py-0.5 rounded-full text-[0.5625rem] bg-arc-bg-3 text-arc-text-3">{c}</span>
          ))}
        </div>
        <button className="px-5 py-2 rounded-lg text-sm font-semibold bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors">
          Enter Challenge
        </button>
      </div>

      {/* Past Challenges */}
      <div>
        <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Past Challenges</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { title: 'Monochrome Week', winner: 'James Liu', winnerWork: 'Ink Whisper', votes: 234, submissions: 89, category: 'Open' },
            { title: 'Urban Textures', winner: 'Elena Vasquez', winnerWork: 'Concrete Hymn', votes: 187, submissions: 64, category: 'Photography' },
            { title: 'Under 30 Minutes', winner: 'Kwame Asante', winnerWork: 'Quick Study #12', votes: 312, submissions: 142, category: 'Painting' },
            { title: 'Color of the Year', winner: 'Ana Petrova', winnerWork: 'Viva Magenta Study', votes: 198, submissions: 73, category: 'Mixed Media' },
          ].map((ch) => (
            <div key={ch.title} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-2">{ch.title}</h3>
              <div className="flex gap-3 mb-2">
                <div className="w-14 h-14 rounded-lg bg-arc-bg-2 border border-arc-gold-border flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5 text-arc-gold-1/40" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" /></svg>
                </div>
                <div>
                  <p className="text-xs text-arc-gold-1 font-medium">Winner: {ch.winner}</p>
                  <p className="text-[0.6875rem] text-arc-text-2">&ldquo;{ch.winnerWork}&rdquo;</p>
                  <p className="text-[0.625rem] text-arc-text-3">{ch.votes} votes</p>
                </div>
              </div>
              <div className="flex items-center justify-between text-[0.625rem] text-arc-text-3">
                <span>{ch.submissions} submissions</span>
                <span className="px-1.5 py-0.5 rounded bg-arc-bg-3">{ch.category}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Upcoming */}
      <div>
        <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Coming Soon</h2>
        <div className="space-y-2">
          {[
            { title: 'Self Portrait Reimagined', start: 'Mar 17', desc: 'Interpret the self-portrait through any medium or style.' },
            { title: 'Scale Shift', start: 'Mar 24', desc: 'Create something at an unexpected scale — tiny or massive.' },
            { title: 'Found Materials', start: 'Mar 31', desc: 'Art made entirely from found or recycled materials.' },
          ].map((ch) => (
            <div key={ch.title} className="flex items-center justify-between rounded-xl border border-arc-border-1 bg-arc-bg-1 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-arc-text-1">{ch.title}</p>
                <p className="text-[0.625rem] text-arc-text-3">Starts {ch.start} &middot; {ch.desc}</p>
              </div>
              <button className="px-3 py-1 rounded-lg text-[0.6875rem] font-medium bg-arc-bg-3 text-arc-text-2 hover:bg-arc-bg-2 transition-colors shrink-0">Remind Me</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
