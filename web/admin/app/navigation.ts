/**
 * Admin Portal Navigation Configuration
 *
 * Centralized navigation structure for all admin pages.
 */

export interface NavItem {
  title: string;
  href: string;
  icon: string;
  description: string;
  badge?: string;
}

export const adminNavigation: NavItem[] = [
  {
    title: 'Blockchain Monitor',
    href: '/blockchain',
    icon: '⛓️',
    description: 'Real-time blockchain operations monitoring',
  },
  {
    title: 'Fraud Detection',
    href: '/fraud-detection',
    icon: '🛡️',
    description: 'AI-powered fraud detection and risk assessment',
    badge: 'New',
  },
  {
    title: 'Exhibition Loans',
    href: '/exhibition-loans',
    icon: '🏛️',
    description: 'Museum and gallery loan management',
    badge: 'New',
  },
  {
    title: 'Fractional Ownership',
    href: '/fractional-ownership',
    icon: '💎',
    description: 'Fractional art ownership marketplace',
    badge: 'New',
  },
  {
    title: 'DAO Governance',
    href: '/governance',
    icon: '🗳️',
    description: 'Shareholder proposals and voting',
    badge: 'New',
  },
  {
    title: 'Secondary Marketplace',
    href: '/marketplace',
    icon: '📈',
    description: 'Peer-to-peer fractional share trading',
    badge: 'Live',
  },
  {
    title: 'Licensing Deals',
    href: '/licensing-deals',
    icon: '📋',
    description: 'Deal pipeline and licensing CRM',
    badge: 'New',
  },
  {
    title: 'Contracts',
    href: '/contracts',
    icon: '📝',
    description: 'Contract templates, documents, and approvals',
    badge: 'New',
  },
  {
    title: 'Asset Passports',
    href: '/asset-passports',
    icon: '🛂',
    description: 'Unified asset provenance and rights view',
    badge: 'New',
  },
  {
    title: 'EFOS Print',
    href: '/efos-print',
    icon: '🖨️',
    description: 'RIP pipeline monitoring — strip rates, cache KPIs, ETA',
    badge: 'New',
  },
  {
    title: 'ChannelSets',
    href: '/admin/efos/rip/channelsets',
    icon: '🎛️',
    description: 'Device channel-key governance — staged/approved/archived lifecycle with attestation',
    badge: 'New',
  },
  {
    title: 'ICC Profiles',
    href: '/admin/efos/color/icc-profiles',
    icon: '🎨',
    description: 'ICC profile registry — approval governance, device binding, provenance',
    badge: 'New',
  },
  {
    title: 'Color Pipelines',
    href: '/admin/efos/color/pipelines',
    icon: '🎛️',
    description: 'CPC registry — operator-grade pipeline selection with staged/approved lifecycle',
    badge: 'New',
  },
  {
    title: 'CMS Sessions',
    href: '/admin/cms/sessions',
    icon: '🧬',
    description: 'Chroma Master Studio deterministic mastering sessions and edit-graph governance',
    badge: 'New',
  },
  {
    title: 'CMS Approvals',
    href: '/admin/cms/approvals',
    icon: '🔐',
    description: 'Governance approval inbox — approve or reject pending CMS actions',
    badge: 'New',
  },
  {
    title: 'CMS Notifications',
    href: '/admin/cms/notifications',
    icon: '🔔',
    description: 'Cooldown notification audit trail — view status, errors, and retry failed sends',
  },
  {
    title: 'Print Jobs',
    href: '/efos/print-jobs',
    icon: '📊',
    description: 'Print jobs list with anchor counts and chain-level filtering',
    badge: 'New',
  },
  {
    title: 'SLA Incidents',
    href: '/efos/incidents',
    icon: '🚨',
    description: 'SLA violation tracking — ready-but-unanchored job incidents',
    badge: 'New',
  },
  {
    title: 'EFOS Derivatives',
    href: '/efos/derivatives',
    icon: '🖼️',
    description: 'EFOS derivative job management and forensic verification',
  },
  {
    title: 'Anchor Jobs',
    href: '/efos/anchors',
    icon: '⚓',
    description: 'On-chain commitment anchoring for the EFOS Ops Ledger',
    badge: 'New',
  },
  {
    title: 'Tail Batches',
    href: '/efos/anchors/tail',
    icon: '🌿',
    description: 'Periodic Merkle batch commitments with proof verification',
    badge: 'New',
  },
  {
    title: 'Ops Ledger Anchors',
    href: '/efos/ops/ledger/anchors',
    icon: '🔏',
    description: 'On-chain commitment of the global ops hash-chain head',
    badge: 'New',
  },
  {
    title: 'Anchoring KPIs',
    href: '/efos/anchoring-kpis',
    icon: '📉',
    description: 'Live anchoring performance — stuck rate, confirm time, bump counts',
    badge: 'New',
  },
  {
    title: 'Anchor Cost',
    href: '/efos/anchor-cost',
    icon: '⛽',
    description: 'On-chain gas cost analytics — total spend, per-anchor cost, daily series',
    badge: 'New',
  },
  {
    title: 'FX Health',
    href: '/efos/fx-health',
    icon: '💱',
    description: 'Dual-source ETH/USD monitoring — confidence grade, spread, staleness',
    badge: 'New',
  },
  {
    title: 'EPIS Recommendations',
    href: '/efos/epis/recommendations',
    icon: '🧠',
    description: 'AI advisory recommendations — drift detection, maintenance, incident triage',
    badge: 'New',
  },
  {
    title: 'Chain Registry',
    href: '/chain-registry',
    icon: '🔗',
    description: 'Manage supported blockchain networks for attestation anchoring',
  },
];

/**
 * Get navigation item by href
 */
export function getNavItem(href: string): NavItem | undefined {
  return adminNavigation.find((item) => item.href === href);
}

/**
 * Check if current path matches nav item
 */
export function isActiveNav(currentPath: string, navHref: string): boolean {
  return currentPath.startsWith(navHref);
}
