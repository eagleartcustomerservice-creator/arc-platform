'use client';

import { useState } from 'react';

const REQUESTS = [
  { id: '1', collector: 'Gallery Nouveau', verified: true, title: 'Large abstract oil painting for lobby installation', desc: 'Looking for a bold, large-scale abstract work. Warm palette preferred. Must complement modernist architecture.', medium: 'Oil on canvas', size: '60x84 in', style: 'Abstract', budget: '$8,000 – $15,000', deadline: 'Jun 2026', proposals: 4 },
  { id: '2', collector: 'Robert Whitfield', verified: true, title: 'Portrait commission — family heirloom quality', desc: 'Classical portrait of three family members. Traditional technique, museum-quality materials. Will provide reference photos.', medium: 'Oil on linen', size: '36x48 in', style: 'Realism', budget: '$12,000 – $25,000', deadline: 'Sep 2026', proposals: 7 },
  { id: '3', collector: 'Meridian Hotel Group', verified: true, title: 'Series of 6 landscape photographs for suites', desc: 'Seeking cohesive landscape photography series. Minimalist aesthetic, muted tones. Archival prints for hospitality interiors.', medium: 'Archival pigment print', size: '24x36 in each', style: 'Minimalist landscape', budget: '$3,000 – $6,000 per piece', deadline: 'Apr 2026', proposals: 11 },
  { id: '4', collector: 'Sophia Ortiz', verified: false, title: 'Mixed media piece for private collection', desc: 'Interested in experimental mixed media work incorporating found objects. Theme: urban memory and transformation.', medium: 'Mixed media', size: 'Flexible', style: 'Contemporary', budget: '$5,000 – $10,000', deadline: 'Aug 2026', proposals: 2 },
  { id: '5', collector: 'TechCorp HQ', verified: true, title: 'Digital art installation for conference center', desc: 'Interactive or generative digital artwork for 10ft LED wall. Must be family-friendly and inspiring.', medium: 'Digital / Generative', size: '10x6 ft LED', style: 'Generative', budget: '$20,000 – $40,000', deadline: 'Dec 2026', proposals: 9 },
];

const ARTISTS = [
  { id: '1', name: 'Mira Okafor', rating: 4.9, specialties: ['Oil painting', 'Large-scale', 'Abstract'], priceRange: '$5,000 – $25,000', leadTime: '6-10 weeks' },
  { id: '2', name: 'James Liu', rating: 4.8, specialties: ['Watercolor', 'Ink wash', 'Landscape'], priceRange: '$3,000 – $12,000', leadTime: '4-8 weeks' },
  { id: '3', name: 'Elena Vasquez', rating: 4.9, specialties: ['Photography', 'Archival prints', 'Documentary'], priceRange: '$2,000 – $8,000', leadTime: '3-6 weeks' },
  { id: '4', name: 'Ana Petrova', rating: 4.7, specialties: ['Encaustic', 'Mixed media', 'Textile'], priceRange: '$4,000 – $15,000', leadTime: '8-12 weeks' },
  { id: '5', name: 'David Park', rating: 4.6, specialties: ['Digital art', 'Generative', 'Print'], priceRange: '$2,000 – $10,000', leadTime: '2-4 weeks' },
];

export default function CommissionsPage() {
  const [view, setView] = useState<'requests' | 'artists'>('requests');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-arc-text-1">Commission Board</h1>
          <p className="text-xs text-arc-text-3 mt-0.5">Connect with artists for custom work</p>
        </div>
        <button className="px-4 py-1.5 rounded-lg text-sm font-medium bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors">
          {view === 'requests' ? 'Post a Request' : 'Offer Services'}
        </button>
      </div>

      <div className="flex gap-1">
        <button onClick={() => setView('requests')} className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${view === 'requests' ? 'bg-arc-gold-dim text-arc-gold-1' : 'text-arc-text-3 hover:bg-arc-bg-2'}`}>Open Requests</button>
        <button onClick={() => setView('artists')} className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${view === 'artists' ? 'bg-arc-gold-dim text-arc-gold-1' : 'text-arc-text-3 hover:bg-arc-bg-2'}`}>Artists Available</button>
      </div>

      {view === 'requests' ? (
        <div className="space-y-3">
          {REQUESTS.map((req) => (
            <div key={req.id} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 hover:border-arc-border-2 transition-colors">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs font-medium text-arc-text-2">{req.collector}</span>
                {req.verified && <span className="px-1.5 py-0.5 rounded text-[0.5rem] font-semibold bg-emerald-500/10 text-emerald-400">Verified</span>}
              </div>
              <h3 className="text-sm font-semibold text-arc-text-1 mb-1">{req.title}</h3>
              <p className="text-xs text-arc-text-3 line-clamp-2 mb-3">{req.desc}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[0.6875rem] text-arc-text-3 mb-3">
                <span>Medium: <span className="text-arc-text-2">{req.medium}</span></span>
                <span>Size: <span className="text-arc-text-2">{req.size}</span></span>
                <span>Style: <span className="text-arc-text-2">{req.style}</span></span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-arc-gold-1">{req.budget}</span>
                <div className="flex items-center gap-3 text-[0.625rem] text-arc-text-3">
                  <span>Due: {req.deadline}</span>
                  <span>{req.proposals} proposals</span>
                  <button className="px-3 py-1 rounded-lg bg-arc-gold-1 text-arc-bg-1 text-[0.6875rem] font-medium hover:bg-arc-gold-2 transition-colors">Submit Proposal</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {ARTISTS.map((artist) => (
            <div key={artist.id} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 hover:border-arc-border-2 transition-colors">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-full bg-arc-gold-dim border border-arc-border-2 flex items-center justify-center">
                  <span className="text-sm font-semibold text-arc-gold-1">{artist.name.charAt(0)}</span>
                </div>
                <div>
                  <p className="text-sm font-semibold text-arc-text-1">{artist.name}</p>
                  <div className="flex items-center gap-1 text-[0.625rem]">
                    <span className="text-arc-gold-1">{'★'.repeat(Math.floor(artist.rating))}</span>
                    <span className="text-arc-text-3">{artist.rating}</span>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {artist.specialties.map((s) => (
                  <span key={s} className="px-2 py-0.5 rounded-full text-[0.5625rem] bg-arc-bg-3 text-arc-text-3">{s}</span>
                ))}
              </div>
              <div className="flex gap-2 mb-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-14 flex-1 rounded-lg bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center">
                    <svg className="w-4 h-4 text-arc-text-3/20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" /></svg>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between">
                <div className="flex gap-4 text-[0.6875rem] text-arc-text-3">
                  <span>{artist.priceRange}</span>
                  <span>{artist.leadTime}</span>
                </div>
                <button className="px-3 py-1 rounded-lg bg-arc-bg-3 text-arc-text-1 text-[0.6875rem] font-medium hover:bg-arc-bg-2 transition-colors">Contact</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
