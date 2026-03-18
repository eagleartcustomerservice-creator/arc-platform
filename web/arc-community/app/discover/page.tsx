'use client';

import { useState } from 'react';

const NODES = [
  { id: 'n1', label: 'Mira Okafor', type: 'Artist', x: 50, y: 40, size: 'lg' },
  { id: 'n2', label: 'Color Field', type: 'Movement', x: 25, y: 25, size: 'md' },
  { id: 'n3', label: 'Impasto', type: 'Technique', x: 75, y: 20, size: 'sm' },
  { id: 'n4', label: 'Ana Petrova', type: 'Artist', x: 20, y: 60, size: 'md' },
  { id: 'n5', label: 'Encaustic', type: 'Technique', x: 35, y: 75, size: 'sm' },
  { id: 'n6', label: 'Neo-Expressionism', type: 'Movement', x: 70, y: 55, size: 'md' },
  { id: 'n7', label: 'Oil on Linen', type: 'Material', x: 60, y: 80, size: 'sm' },
  { id: 'n8', label: 'James Liu', type: 'Artist', x: 80, y: 40, size: 'sm' },
];

const CONNECTIONS = [
  { from: 'n1', to: 'n2', label: 'part of' },
  { from: 'n1', to: 'n3', label: 'uses' },
  { from: 'n1', to: 'n6', label: 'influenced by' },
  { from: 'n4', to: 'n5', label: 'specializes in' },
  { from: 'n4', to: 'n2', label: 'part of' },
  { from: 'n1', to: 'n7', label: 'works with' },
  { from: 'n6', to: 'n8', label: 'includes' },
];

const TYPE_COLOR: Record<string, string> = {
  Artist: 'border-arc-gold-1 bg-arc-gold-dim text-arc-gold-1',
  Movement: 'border-purple-400 bg-purple-500/10 text-purple-400',
  Technique: 'border-sky-400 bg-sky-500/10 text-sky-400',
  Material: 'border-emerald-400 bg-emerald-500/10 text-emerald-400',
};

const CHIPS = ['Artists', 'Movements', 'Techniques', 'Materials', 'Periods'] as const;

export default function DiscoverPage() {
  const [search, setSearch] = useState('');
  const [selectedNode, setSelectedNode] = useState(NODES[0]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold text-arc-text-1">Discover</h1>
        <p className="text-xs text-arc-text-3 mt-0.5">Explore the art world through connections</p>
      </div>

      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search artists, movements, techniques, materials..."
        className="w-full px-4 py-2.5 rounded-lg bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
      />

      <div className="flex gap-1.5">
        {CHIPS.map((c) => (
          <button key={c} className="px-2.5 py-1 rounded-full text-[0.625rem] font-medium bg-arc-bg-2 border border-arc-border-1 text-arc-text-3 hover:border-arc-border-2 hover:text-arc-text-1 transition-colors">{c}</button>
        ))}
      </div>

      {/* Knowledge Graph Placeholder */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 relative" style={{ minHeight: 280 }}>
        <p className="text-[0.5rem] uppercase tracking-wider text-arc-text-3 mb-2">Knowledge Graph</p>
        <div className="relative" style={{ height: 240 }}>
          {/* SVG Lines */}
          <svg className="absolute inset-0 w-full h-full" style={{ zIndex: 0 }}>
            {CONNECTIONS.map((c, i) => {
              const from = NODES.find((n) => n.id === c.from);
              const to = NODES.find((n) => n.id === c.to);
              if (!from || !to) return null;
              return <line key={i} x1={`${from.x}%`} y1={`${from.y}%`} x2={`${to.x}%`} y2={`${to.y}%`} stroke="var(--arc-border-1, #333)" strokeWidth={1} strokeDasharray="4 4" />;
            })}
          </svg>
          {/* Nodes */}
          {NODES.map((node) => {
            const isSelected = selectedNode.id === node.id;
            const sizeClass = node.size === 'lg' ? 'w-20 h-20' : node.size === 'md' ? 'w-16 h-16' : 'w-12 h-12';
            return (
              <button
                key={node.id}
                onClick={() => setSelectedNode(node)}
                className={`absolute rounded-full border-2 flex items-center justify-center transition-all ${TYPE_COLOR[node.type]} ${sizeClass} ${isSelected ? 'ring-2 ring-arc-gold-1 ring-offset-2 ring-offset-arc-bg-1 scale-110' : 'hover:scale-105'}`}
                style={{ left: `${node.x}%`, top: `${node.y}%`, transform: `translate(-50%, -50%) ${isSelected ? 'scale(1.1)' : ''}` }}
              >
                <span className="text-[0.5rem] font-semibold text-center leading-tight px-1">{node.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected entity */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
        <div className="flex items-center gap-2 mb-2">
          <h3 className="text-sm font-bold text-arc-text-1">{selectedNode.label}</h3>
          <span className={`px-1.5 py-0.5 rounded text-[0.5rem] font-semibold ${TYPE_COLOR[selectedNode.type]}`}>{selectedNode.type}</span>
        </div>
        <p className="text-xs text-arc-text-2 mb-3 leading-relaxed">
          {selectedNode.type === 'Artist'
            ? `${selectedNode.label} is a contemporary artist known for bold, large-scale works that explore color relationships and material texture. Active member of the ARC community since 2024.`
            : `${selectedNode.label} is a key element in the ARC art ecosystem, connecting multiple artists and works across the platform.`}
        </p>
        <p className="text-[0.625rem] text-arc-text-3 font-semibold uppercase tracking-wider mb-2">Connected To</p>
        <div className="space-y-1.5">
          {CONNECTIONS
            .filter((c) => c.from === selectedNode.id || c.to === selectedNode.id)
            .map((c, i) => {
              const other = NODES.find((n) => n.id === (c.from === selectedNode.id ? c.to : c.from));
              if (!other) return null;
              return (
                <button key={i} onClick={() => setSelectedNode(other)} className="flex items-center gap-2 text-xs text-arc-text-2 hover:text-arc-gold-1 transition-colors w-full text-left">
                  <span className={`w-2 h-2 rounded-full ${TYPE_COLOR[other.type].split(' ')[1]}`} />
                  <span>{other.label}</span>
                  <span className="text-arc-text-3 text-[0.5625rem] ml-auto">{c.label}</span>
                </button>
              );
            })}
        </div>
      </div>
    </div>
  );
}
