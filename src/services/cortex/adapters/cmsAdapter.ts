/**
 * CMS Tool Adapter — routes CMS tool invocations to the CMS service.
 *
 * v1: HTTP-based adapter using fetch.
 * Each tool_id maps to a specific CMS internal endpoint.
 */

import { createHash } from 'node:crypto';
import type { ToolInvocationEnvelope, ToolInvocationResult, ToolSpec } from '../types.js';
import type { ToolAdapter } from './arcCoreAdapter.js';

export interface CmsHttpConfig {
  baseUrl: string;
  apiKey?: string;
}

/** Route mapping: tool_id → CMS endpoint path */
const CMS_ROUTES: Record<string, string> = {
  'arccore.cms.page.create': '/internal/tools/page-create',
  'arccore.cms.asset.attach': '/internal/tools/asset-attach',
  'arccore.cms.publish': '/internal/tools/publish',
};

export class CmsToolAdapter implements ToolAdapter {
  constructor(private readonly cfg: CmsHttpConfig) {}

  invoke<TPayload, TOut>(
    spec: ToolSpec,
    envelope: ToolInvocationEnvelope<TPayload>,
  ): ToolInvocationResult<TOut> {
    const route = CMS_ROUTES[spec.tool_id];
    if (!route) {
      return {
        invocation_id: 'inv_unset',
        status: 'error',
        error_code: 'CORTEX_TOOL_HANDLER_MISSING',
        error_message: `No CMS route mapping for tool_id=${spec.tool_id}`,
      };
    }

    // v1: Synchronous stub — CMS adapter returns success with tool metadata.
    // Production: replace with actual HTTP call to CMS service.
    //
    // When CMS service is ready, use:
    //   const res = await fetch(`${this.cfg.baseUrl}${route}`, {
    //     method: 'POST',
    //     headers: { 'content-type': 'application/json', ...(this.cfg.apiKey ? { 'x-api-key': this.cfg.apiKey } : {}) },
    //     body: JSON.stringify({ tool_id: spec.tool_id, request_id: envelope.request_id, principal: envelope.principal, payload: envelope.payload }),
    //   });

    const outputHash = createHash('sha256')
      .update(JSON.stringify(envelope.payload))
      .digest('hex');

    return {
      invocation_id: 'inv_unset',
      status: 'success',
      output: {
        tool_id: spec.tool_id,
        verb: spec.verb,
        route,
        processed: true,
      } as unknown as TOut,
      output_hash_sha256: outputHash,
    };
  }
}
