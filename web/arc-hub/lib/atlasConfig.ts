export interface PortalDef {
  id: string;
  name: string;
  shortName: string;
  description: string;
  port: number;
  path: string;
  domain: 'core' | 'creative' | 'production' | 'intelligence' | 'exchange' | 'public';
  icon: string;
  requiredCap: string | null;
}

export const PORTALS: PortalDef[] = [
  { id: 'marketplace', name: 'Marketplace', shortName: 'Market', description: 'Discover, collect, and trade verified artwork', port: 3100, path: '/marketplace', domain: 'core', icon: 'storefront', requiredCap: null },
  { id: 'artist-portal', name: 'Artist Portal', shortName: 'Artist', description: 'Creator dashboard — earnings, production, analytics', port: 3200, path: '/artist', domain: 'core', icon: 'palette', requiredCap: 'cap:ops.master_assets.read' },
  { id: 'arc-portal', name: 'ARC Portal', shortName: 'ARC Ops', description: 'Platform operations — verification, licensing, admin', port: 3300, path: '/arc', domain: 'core', icon: 'shield', requiredCap: 'cap:ops.control_tower.read' },
  { id: 'admin', name: 'Admin', shortName: 'Admin', description: 'System administration and EFOS operations', port: 3600, path: '/admin', domain: 'core', icon: 'settings', requiredCap: 'cap:admin.dashboard.read' },
  { id: 'chroma-portal', name: 'Chroma Studio', shortName: 'Studio', description: 'Museum-grade digital capture and color management', port: 3500, path: '/chroma', domain: 'creative', icon: 'camera', requiredCap: 'cap:cms.sessions.read' },
  { id: 'chroma', name: 'Chroma Public', shortName: 'Capture', description: 'Public capture booking and intake', port: 3900, path: '/chroma-pub', domain: 'creative', icon: 'aperture', requiredCap: null },
  { id: 'licensing-portal', name: 'Licensing Portal', shortName: 'Licensing', description: 'Enterprise licensing deals and contracts', port: 4200, path: '/licensing', domain: 'creative', icon: 'contract', requiredCap: null },
  { id: 'eagle-portal', name: 'Eagle Production', shortName: 'Eagle', description: 'Print production management and fulfillment', port: 3700, path: '/eagle', domain: 'production', icon: 'printer', requiredCap: 'cap:eagle.print_jobs.read' },
  { id: 'eagle-customer', name: 'Eagle Customer', shortName: 'Print', description: 'Print job submission and tracking', port: 3800, path: '/eagle-customer', domain: 'production', icon: 'package', requiredCap: null },
  { id: 'eagle-public', name: 'Eagle Public', shortName: 'Print Shop', description: 'Public print ordering storefront', port: 4000, path: '/eagle-public', domain: 'production', icon: 'shop', requiredCap: null },
  { id: 'developer-portal', name: 'Developer Portal', shortName: 'Dev', description: 'API documentation and developer console', port: 4100, path: '/developer', domain: 'production', icon: 'code', requiredCap: null },
  { id: 'cortex-dashboard', name: 'Cortex Dashboard', shortName: 'Cortex', description: 'Cognitive core control and observability', port: 3950, path: '/cortex', domain: 'intelligence', icon: 'brain', requiredCap: 'cap:cortex.read' },
  { id: 'cortex', name: 'Cortex AI', shortName: 'Chat', description: 'Cortex AI conversational interface', port: 3960, path: '/cortex-ai', domain: 'intelligence', icon: 'chat', requiredCap: 'cap:cortex.read' },
  { id: 'cortex-lab', name: 'Cortex Lab', shortName: 'Lab', description: 'AI experimentation environment', port: 3965, path: '/cortex-lab', domain: 'intelligence', icon: 'flask', requiredCap: 'cap:cortex.read' },
  { id: 'gallery-exchange', name: 'Gallery Exchange', shortName: 'Gallery', description: 'Fractional art trading platform', port: 4300, path: '/exchange', domain: 'exchange', icon: 'chart', requiredCap: null },
  { id: 'arc-exchange', name: 'ARC Exchange', shortName: 'Exchange', description: 'ARC token marketplace and trading', port: 4400, path: '/arc-exchange', domain: 'exchange', icon: 'exchange', requiredCap: null },
  { id: 'public-portal', name: 'Public Portal', shortName: 'Public', description: 'Public-facing information and trust center', port: 3400, path: '/public', domain: 'public', icon: 'globe', requiredCap: null },
];

export const DOMAIN_LABELS: Record<string, string> = {
  core: 'Core Platform',
  creative: 'Creative Suite',
  production: 'Production & Dev',
  intelligence: 'Intelligence',
  exchange: 'Exchange',
  public: 'Public',
};

export function portalUrl(portal: PortalDef): string {
  if (typeof window === 'undefined') return `http://localhost:${portal.port}`;
  const { protocol, hostname } = window.location;
  return `${protocol}//${hostname}:${portal.port}`;
}
