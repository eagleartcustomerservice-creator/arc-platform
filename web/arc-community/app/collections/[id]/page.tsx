'use client';

import { Reactions, type ReactionCount } from '../../../components/Reactions';
import { FollowButton } from '../../../components/FollowButton';

const COLLECTION = {
  id: '1',
  title: 'Chromatic Abstractions',
  curator: 'Alex Reyes',
  curatorBio: 'Curator and collector focused on color field painting. ARC member since 2024.',
  desc: 'Exploring the boundaries of color field painting and its evolution in the digital age. This collection traces the lineage from Rothko and Frankenthaler through contemporary practitioners who are pushing the form into new territory with unconventional substrates, digital tools, and expanded palettes.',
  works: 24,
  followers: 186,
  upvotes: 310,
  created: 'Jan 2026',
  tags: ['abstract', 'color theory', 'contemporary', 'painting'],
  reactions: [
    { type: 'masterwork', count: 24, reacted: false },
    { type: 'inspiring', count: 45, reacted: true },
    { type: 'brilliant', count: 18, reacted: false },
  ] as ReactionCount[],
};

const WORKS = [
  { id: '1', title: 'Chromatic Study No. 7', artist: 'Mira Okafor', medium: 'Oil on linen', year: '2026' },
  { id: '2', title: 'Vermillion Passage', artist: 'James Liu', medium: 'Oil on panel', year: '2025' },
  { id: '3', title: 'Spectral Drift #12', artist: 'Kwame Asante', medium: 'Mixed media', year: '2026' },
  { id: '4', title: 'Horizon Line (Cerulean)', artist: 'Elena Vasquez', medium: 'Acrylic on canvas', year: '2025' },
  { id: '5', title: 'Color Field Study: Autumn', artist: 'Ana Petrova', medium: 'Encaustic on birch', year: '2025' },
  { id: '6', title: 'Untitled (Gold)', artist: 'David Park', medium: 'Pigment print', year: '2026' },
  { id: '7', title: 'Phthalo Dreams', artist: 'Nina Park', medium: 'Oil on canvas', year: '2025' },
  { id: '8', title: 'Cadmium Variations III', artist: 'Marco Silva', medium: 'Oil on linen', year: '2026' },
  { id: '9', title: 'Oxidation Study', artist: 'Sarah Chen', medium: 'Copper + patina', year: '2025' },
  { id: '10', title: 'Transparent Red Oxide', artist: 'Yuki Tanaka', medium: 'Watercolor on Arches', year: '2026' },
  { id: '11', title: 'Infrared Landscape', artist: 'Alex Reyes', medium: 'Digital print', year: '2025' },
  { id: '12', title: 'Cobalt Territory', artist: 'Mira Okafor', medium: 'Oil on linen', year: '2025' },
];

export default function CollectionDetailPage() {
  return (
    <div className="space-y-4">
      <a href="/collections" className="inline-flex items-center gap-1.5 text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors">
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" /></svg>
        Back to Collections
      </a>

      {/* Header */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-5">
        <div className="flex items-start justify-between mb-3">
          <div>
            <h1 className="text-xl font-bold text-arc-text-1 mb-1">{COLLECTION.title}</h1>
            <p className="text-sm text-arc-text-3">Curated by <span className="text-arc-text-1 font-medium">{COLLECTION.curator}</span> &middot; {COLLECTION.created}</p>
          </div>
          <FollowButton personId="curator-1" />
        </div>
        <p className="text-sm text-arc-text-2 leading-relaxed mb-3">{COLLECTION.desc}</p>
        <div className="flex flex-wrap gap-1.5 mb-3">
          {COLLECTION.tags.map((t) => (
            <span key={t} className="px-2 py-0.5 rounded-full text-[0.5625rem] bg-arc-bg-3 text-arc-text-3">{t}</span>
          ))}
        </div>
        <div className="flex items-center justify-between pt-3 border-t border-arc-border-1">
          <Reactions reactions={COLLECTION.reactions} />
          <div className="flex items-center gap-4 text-[0.625rem] text-arc-text-3">
            <span>{COLLECTION.works} works</span>
            <span>{COLLECTION.followers} followers</span>
            <span>{COLLECTION.upvotes} upvotes</span>
          </div>
        </div>
      </div>

      {/* Curator card */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-arc-gold-dim flex items-center justify-center">
          <span className="text-sm font-semibold text-arc-gold-1">{COLLECTION.curator.charAt(0)}</span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-arc-text-1">{COLLECTION.curator}</p>
          <p className="text-xs text-arc-text-3">{COLLECTION.curatorBio}</p>
        </div>
        <a href="/profile/1" className="px-3 py-1 rounded-lg text-xs font-medium bg-arc-bg-3 text-arc-text-2 hover:bg-arc-bg-2 transition-colors">View Profile</a>
      </div>

      {/* Works Grid */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-arc-text-1">{COLLECTION.works} Works</h2>
          <span className="text-[0.625rem] text-arc-text-3">Showing {WORKS.length} of {COLLECTION.works}</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {WORKS.map((work) => (
            <div key={work.id} className="rounded-lg border border-arc-border-1 bg-arc-bg-1 overflow-hidden group hover:border-arc-border-2 transition-all cursor-pointer">
              <div className="aspect-square bg-arc-bg-2 flex items-center justify-center">
                <svg className="w-8 h-8 text-arc-text-3/15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" /></svg>
              </div>
              <div className="p-2">
                <p className="text-[0.6875rem] font-medium text-arc-text-1 truncate group-hover:text-arc-gold-1 transition-colors">{work.title}</p>
                <p className="text-[0.5625rem] text-arc-text-3 truncate">{work.artist} &middot; {work.year}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
