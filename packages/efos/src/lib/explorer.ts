/**
 * Explorer URL Utilities
 *
 * Renders block-explorer deep-link URLs from templates stored in
 * efos_chain_network_registry.explorer_tx_url_template.
 *
 * Template contract:
 *   Must contain "{tx}" or "{tx_hash}" placeholder (seed data uses {tx}).
 *   Must start with http:// or https://.
 *
 * Example:
 *   template = "https://polygonscan.com/tx/{tx}"
 *   tx_hash  = "0xabc123..."
 *   result   = "https://polygonscan.com/tx/0xabc123..."
 */

/**
 * Replace {tx} and {tx_hash} placeholders in a template with the actual hash.
 *
 * Handles both placeholder formats for backward compatibility —
 * seed data uses {tx}, the formal spec uses {tx_hash}.
 */
export function renderExplorerTxUrl(template: string, txHash: string): string {
  return template.replace('{tx_hash}', txHash).replace('{tx}', txHash);
}

/**
 * Validate that a template looks correct before persisting.
 *
 * Returns null if valid, or an error message string if invalid.
 */
export function validateExplorerTemplate(template: string): string | null {
  if (!template.startsWith('http://') && !template.startsWith('https://')) {
    return 'explorer_tx_url_template must start with http:// or https://';
  }
  if (!template.includes('{tx_hash}') && !template.includes('{tx}')) {
    return 'explorer_tx_url_template must contain {tx_hash} or {tx} placeholder';
  }
  return null;
}
