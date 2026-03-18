/**
 * Adapter barrel — composes domain adapters into the DomainToolRouter.
 */

import { DomainToolRouter } from '../toolInvoker.js';
import { ArcCoreToolAdapter, type ArcCoreServices } from './arcCoreAdapter.js';
import { CmsToolAdapter, type CmsHttpConfig } from './cmsAdapter.js';

export type { ArcCoreServices } from './arcCoreAdapter.js';
export type { CmsHttpConfig } from './cmsAdapter.js';
export { ArcCoreToolAdapter } from './arcCoreAdapter.js';
export { CmsToolAdapter } from './cmsAdapter.js';

/**
 * Build a fully-wired DomainToolRouter with all domain adapters.
 */
export function buildDomainToolRouter(
  arcCoreServices: ArcCoreServices,
  cmsCfg: CmsHttpConfig,
): DomainToolRouter {
  const router = new DomainToolRouter();
  const arcCore = new ArcCoreToolAdapter(arcCoreServices);

  // arc-core + identity share the same adapter
  router.register('arc-core', arcCore);
  router.register('identity', arcCore);
  router.register('cms', new CmsToolAdapter(cmsCfg));
  // ops also uses arc-core services
  router.register('ops', arcCore);

  return router;
}
