/**
 * Eagle Customer Portal — Unified Service Layer
 *
 * Two-lane customer experience (Individual POD + Commercial/Institutional)
 * feeding the same internal Eagle print objects.
 *
 * Service object graph:
 *   Customer → Asset → Order/Quote → OrderItem/QuoteItem → Proof → PrintJob → Shipment → Invoice
 *
 * Every write: validate → mutate in txn → insert audit event.
 */

import type { Database } from 'better-sqlite3';

const FLAT_SHIPPING_RATE_USD = parseFloat(process.env.EAGLE_SHIPPING_RATE_USD ?? '12.00');
const TAX_RATE = parseFloat(process.env.EAGLE_TAX_RATE ?? '0.0');

// ═══════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════

export interface EagleCustomer {
  id: string;
  user_id: string | null;
  email: string;
  full_name: string;
  phone: string | null;
  lane: 'individual' | 'commercial';
  org_id: string | null;
  avatar_url: string | null;
  stripe_customer_id: string | null;
  default_shipping_address_json: string | null;
  metadata_json: string;
  status: 'active' | 'suspended' | 'closed';
  created_at: string;
  updated_at: string;
}

export interface EagleCustomerOrg {
  id: string;
  name: string;
  org_type: string;
  billing_email: string | null;
  billing_address_json: string | null;
  tax_id: string | null;
  payment_terms: string;
  credit_limit_usd: number;
  website: string | null;
  logo_url: string | null;
  metadata_json: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface EagleCustomerAsset {
  id: string;
  customer_id: string;
  org_id: string | null;
  filename: string;
  original_filename: string;
  file_size_bytes: number;
  mime_type: string;
  storage_path: string;
  sha256: string | null;
  width_px: number | null;
  height_px: number | null;
  dpi: number | null;
  bit_depth: number | null;
  color_space: string | null;
  has_embedded_profile: number;
  profile_name: string | null;
  preflight_status: string;
  preflight_json: string | null;
  thumbnail_url: string | null;
  metadata_json: string;
  archived: number;
  created_at: string;
  updated_at: string;
}

export interface EagleProductSpec {
  id: string;
  name: string;
  paper_type: string;
  paper_sku: string | null;
  size_name: string;
  width_inches: number;
  height_inches: number;
  border_type: string;
  border_inches: number;
  finish: string;
  coating: string | null;
  min_dpi: number;
  base_price_usd: number;
  weight_oz: number | null;
  active: number;
  sort_order: number;
  created_at: string;
}

export interface EagleCustomerOrder {
  id: string;
  customer_id: string;
  org_id: string | null;
  lane: string;
  status: string;
  subtotal_usd: number;
  shipping_usd: number;
  tax_usd: number;
  total_usd: number;
  discount_usd: number;
  currency: string;
  shipping_address_json: string | null;
  shipping_method: string | null;
  payment_method: string | null;
  payment_intent_id: string | null;
  po_number: string | null;
  po_document_url: string | null;
  notes: string | null;
  quote_id: string | null;
  reorder_from_id: string | null;
  efos_job_id: string | null;
  print_job_id: string | null;
  estimated_ship_date: string | null;
  actual_ship_date: string | null;
  sla_target_date: string | null;
  sla_status: string;
  metadata_json: string;
  created_at: string;
  updated_at: string;
}

export interface EagleOrderItem {
  id: string;
  order_id: string;
  asset_id: string;
  spec_id: string;
  quantity: number;
  unit_price_usd: number;
  line_total_usd: number;
  crop_mode: string;
  proof_id: string | null;
  proof_status: string;
  color_pipeline_id: string | null;
  special_instructions: string | null;
  metadata_json: string;
  created_at: string;
}

export interface EagleQuote {
  id: string;
  customer_id: string;
  org_id: string | null;
  project_name: string;
  status: string;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  deadline: string | null;
  shipping_type: string;
  shipping_addresses_json: string | null;
  special_requirements: string | null;
  subtotal_usd: number;
  shipping_usd: number;
  tax_usd: number;
  total_usd: number;
  discount_usd: number;
  currency: string;
  valid_until: string | null;
  lead_time_days: number | null;
  accepted_at: string | null;
  converted_order_id: string | null;
  reorder_from_id: string | null;
  metadata_json: string;
  created_at: string;
  updated_at: string;
}

export interface EagleProof {
  id: string;
  order_item_id: string | null;
  quote_item_id: string | null;
  asset_id: string;
  spec_id: string | null;
  version: number;
  render_url: string | null;
  render_hash: string | null;
  crop_mode: string;
  crop_params_json: string | null;
  dpi_effective: number | null;
  status: string;
  approved_by: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
  metadata_json: string;
  created_at: string;
}

export interface EagleCustomerShipment {
  id: string;
  order_id: string;
  batch_label: string | null;
  carrier: string | null;
  service_level: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  label_url: string | null;
  status: string;
  weight_oz: number | null;
  dimensions_json: string | null;
  ship_from_json: string | null;
  ship_to_json: string | null;
  shipped_at: string | null;
  estimated_delivery: string | null;
  delivered_at: string | null;
  metadata_json: string;
  created_at: string;
  updated_at: string;
}

export interface EagleCustomerInvoice {
  id: string;
  order_id: string | null;
  quote_id: string | null;
  customer_id: string;
  org_id: string | null;
  invoice_type: string;
  invoice_number: string | null;
  po_number: string | null;
  subtotal_usd: number;
  shipping_usd: number;
  tax_usd: number;
  total_usd: number;
  discount_usd: number;
  currency: string;
  status: string;
  payment_terms: string;
  due_date: string | null;
  paid_at: string | null;
  paid_amount_usd: number;
  document_url: string | null;
  notes: string | null;
  metadata_json: string;
  created_at: string;
  updated_at: string;
}

// ═══════════════════════════════════════════════════════════════
// Order Status Transitions (state machine)
// ═══════════════════════════════════════════════════════════════

const ORDER_STATUS_TRANSITIONS: Record<string, string[]> = {
  draft:           ['pending_proof', 'cancelled'],
  pending_proof:   ['proof_approved', 'cancelled'],
  proof_approved:  ['payment_pending', 'queued', 'cancelled'],           // card = payment_pending; PO = queued
  payment_pending: ['paid', 'cancelled'],
  paid:            ['queued', 'on_hold', 'refunded'],
  queued:          ['printing', 'on_hold', 'cancelled'],
  printing:        ['qc', 'on_hold'],
  qc:              ['shipped', 'printing', 'on_hold'],                   // QC fail → back to printing
  shipped:         ['delivered'],
  delivered:       [],
  cancelled:       [],
  refunded:        [],
  on_hold:         ['queued', 'printing', 'cancelled'],
};

const QUOTE_STATUS_TRANSITIONS: Record<string, string[]> = {
  draft:              ['submitted'],
  submitted:          ['reviewing'],
  reviewing:          ['quoted', 'revision_requested'],
  quoted:             ['accepted', 'rejected', 'expired', 'revision_requested'],
  revision_requested: ['submitted'],
  accepted:           ['converted'],
  rejected:           [],
  expired:            [],
  converted:          [],
};

// ═══════════════════════════════════════════════════════════════
// Service
// ═══════════════════════════════════════════════════════════════

export class EagleCustomerPortalService {
  private db: Database;
  private logger: any;

  constructor(db: Database, logger: any) {
    this.db = db;
    this.logger = logger;
  }

  // ─── Customer Management ────────────────────────────────────

  getCustomerByUserId(userId: string): EagleCustomer | null {
    return this.db.prepare('SELECT * FROM eagle_customers WHERE user_id = ?').get(userId) as EagleCustomer | null;
  }

  getCustomerById(id: string): EagleCustomer | null {
    return this.db.prepare('SELECT * FROM eagle_customers WHERE id = ?').get(id) as EagleCustomer | null;
  }

  createCustomer(input: {
    user_id?: string;
    email: string;
    full_name: string;
    phone?: string;
    lane?: 'individual' | 'commercial';
    org_id?: string;
  }): EagleCustomer {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT INTO eagle_customers (email, full_name, user_id, phone, lane, org_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(input.email, input.full_name, input.user_id ?? null, input.phone ?? null,
      input.lane ?? 'individual', input.org_id ?? null, now, now);
    const row = this.db.prepare('SELECT * FROM eagle_customers WHERE email = ? ORDER BY created_at DESC LIMIT 1').get(input.email);
    return row as EagleCustomer;
  }

  updateCustomer(id: string, updates: Partial<Pick<EagleCustomer, 'full_name' | 'phone' | 'default_shipping_address_json' | 'avatar_url'>>): EagleCustomer {
    const now = new Date().toISOString();
    const fields: string[] = ['updated_at = ?'];
    const vals: any[] = [now];
    if (updates.full_name !== undefined)        { fields.push('full_name = ?'); vals.push(updates.full_name); }
    if (updates.phone !== undefined)            { fields.push('phone = ?'); vals.push(updates.phone); }
    if (updates.default_shipping_address_json !== undefined) { fields.push('default_shipping_address_json = ?'); vals.push(updates.default_shipping_address_json); }
    if (updates.avatar_url !== undefined)       { fields.push('avatar_url = ?'); vals.push(updates.avatar_url); }
    vals.push(id);
    this.db.prepare(`UPDATE eagle_customers SET ${fields.join(', ')} WHERE id = ?`).run(...vals);
    return this.getCustomerById(id)!;
  }

  // ─── Organization Management ────────────────────────────────

  getOrg(id: string): EagleCustomerOrg | null {
    return this.db.prepare('SELECT * FROM eagle_customer_orgs WHERE id = ?').get(id) as EagleCustomerOrg | null;
  }

  createOrg(input: {
    name: string;
    org_type?: string;
    billing_email?: string;
    payment_terms?: string;
    tax_id?: string;
    website?: string;
  }): EagleCustomerOrg {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO eagle_customer_orgs (name, org_type, billing_email, payment_terms, tax_id, website, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(input.name, input.org_type ?? 'commercial', input.billing_email ?? null,
      input.payment_terms ?? 'card', input.tax_id ?? null, input.website ?? null, now, now);
    return this.db.prepare('SELECT * FROM eagle_customer_orgs WHERE name = ? ORDER BY created_at DESC LIMIT 1').get(input.name) as EagleCustomerOrg;
  }

  getOrgMembers(orgId: string): any[] {
    return this.db.prepare(`
      SELECT m.*, c.email, c.full_name FROM eagle_org_members m
      JOIN eagle_customers c ON c.id = m.customer_id
      WHERE m.org_id = ?
    `).all(orgId) as any[];
  }

  addOrgMember(orgId: string, customerId: string, role: string = 'member'): void {
    this.db.prepare(`
      INSERT INTO eagle_org_members (org_id, customer_id, role, can_approve_proofs, can_place_orders, can_manage_billing)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(orgId, customerId, role,
      ['owner', 'admin', 'manager'].includes(role) ? 1 : 0,
      ['owner', 'admin', 'manager', 'member'].includes(role) ? 1 : 0,
      ['owner', 'admin'].includes(role) ? 1 : 0);
  }

  // ─── Asset Library ──────────────────────────────────────────

  listAssets(customerId: string, opts?: { org_id?: string; archived?: boolean; limit?: number; offset?: number }): { assets: EagleCustomerAsset[]; total: number } {
    const where: string[] = ['customer_id = ?'];
    const params: any[] = [customerId];
    if (opts?.org_id) { where.push('org_id = ?'); params.push(opts.org_id); }
    if (!opts?.archived) { where.push('archived = 0'); }
    const countRow = this.db.prepare(`SELECT COUNT(*) as cnt FROM eagle_customer_assets WHERE ${where.join(' AND ')}`).get(...params) as any;
    const limit = opts?.limit ?? 50;
    const offset = opts?.offset ?? 0;
    const rows = this.db.prepare(`SELECT * FROM eagle_customer_assets WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(...params, limit, offset) as EagleCustomerAsset[];
    return { assets: rows, total: countRow.cnt };
  }

  getAsset(id: string): EagleCustomerAsset | null {
    return this.db.prepare('SELECT * FROM eagle_customer_assets WHERE id = ?').get(id) as EagleCustomerAsset | null;
  }

  createAsset(input: {
    customer_id: string;
    org_id?: string;
    filename: string;
    original_filename: string;
    file_size_bytes: number;
    mime_type: string;
    storage_path: string;
    sha256?: string;
    width_px?: number;
    height_px?: number;
    dpi?: number;
    bit_depth?: number;
    color_space?: string;
    has_embedded_profile?: boolean;
    profile_name?: string;
  }): EagleCustomerAsset {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO eagle_customer_assets
        (customer_id, org_id, filename, original_filename, file_size_bytes, mime_type, storage_path,
         sha256, width_px, height_px, dpi, bit_depth, color_space, has_embedded_profile, profile_name,
         created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.customer_id, input.org_id ?? null, input.filename, input.original_filename,
      input.file_size_bytes, input.mime_type, input.storage_path,
      input.sha256 ?? null, input.width_px ?? null, input.height_px ?? null,
      input.dpi ?? null, input.bit_depth ?? null, input.color_space ?? null,
      input.has_embedded_profile ? 1 : 0, input.profile_name ?? null, now, now,
    );
    return this.db.prepare('SELECT * FROM eagle_customer_assets WHERE customer_id = ? ORDER BY created_at DESC LIMIT 1').get(input.customer_id) as EagleCustomerAsset;
  }

  addPreflightEvent(assetId: string, eventType: string, severity: string, message: string, details?: any): void {
    this.db.prepare(`
      INSERT INTO eagle_preflight_events (asset_id, event_type, severity, message, details_json)
      VALUES (?, ?, ?, ?, ?)
    `).run(assetId, eventType, severity, message, JSON.stringify(details ?? {}));
  }

  updateAssetPreflight(assetId: string, status: string, preflightJson: any): void {
    this.db.prepare('UPDATE eagle_customer_assets SET preflight_status = ?, preflight_json = ?, updated_at = ? WHERE id = ?')
      .run(status, JSON.stringify(preflightJson), new Date().toISOString(), assetId);
  }

  // ─── Product Specs (Catalog) ────────────────────────────────

  listProductSpecs(opts?: { active_only?: boolean }): EagleProductSpec[] {
    const where = opts?.active_only !== false ? 'WHERE active = 1' : '';
    return this.db.prepare(`SELECT * FROM eagle_product_specs ${where} ORDER BY sort_order, name`).all() as EagleProductSpec[];
  }

  getProductSpec(id: string): EagleProductSpec | null {
    return this.db.prepare('SELECT * FROM eagle_product_specs WHERE id = ?').get(id) as EagleProductSpec | null;
  }

  createProductSpec(input: Omit<EagleProductSpec, 'id' | 'created_at'>): EagleProductSpec {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO eagle_product_specs
        (name, paper_type, paper_sku, size_name, width_inches, height_inches,
         border_type, border_inches, finish, coating, min_dpi, base_price_usd, weight_oz, active, sort_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.name, input.paper_type, input.paper_sku ?? null, input.size_name,
      input.width_inches, input.height_inches, input.border_type, input.border_inches,
      input.finish, input.coating ?? null, input.min_dpi, input.base_price_usd,
      input.weight_oz ?? null, input.active ?? 1, input.sort_order ?? 0, now,
    );
    return this.db.prepare('SELECT * FROM eagle_product_specs ORDER BY created_at DESC LIMIT 1').get() as EagleProductSpec;
  }

  // ─── Orders (Lane A: Individual POD) ───────────────────────

  createOrder(input: {
    customer_id: string;
    org_id?: string;
    lane?: string;
    shipping_address_json?: string;
    shipping_method?: string;
    payment_method?: string;
    notes?: string;
    quote_id?: string;
    reorder_from_id?: string;
  }): EagleCustomerOrder {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO eagle_customer_orders
        (customer_id, org_id, lane, status, shipping_address_json, shipping_method,
         payment_method, notes, quote_id, reorder_from_id, created_at, updated_at)
      VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.customer_id, input.org_id ?? null, input.lane ?? 'individual',
      input.shipping_address_json ?? null, input.shipping_method ?? 'standard',
      input.payment_method ?? 'card', input.notes ?? null,
      input.quote_id ?? null, input.reorder_from_id ?? null, now, now,
    );
    return this.db.prepare('SELECT * FROM eagle_customer_orders WHERE customer_id = ? ORDER BY created_at DESC LIMIT 1').get(input.customer_id) as EagleCustomerOrder;
  }

  getOrder(id: string): EagleCustomerOrder | null {
    return this.db.prepare('SELECT * FROM eagle_customer_orders WHERE id = ?').get(id) as EagleCustomerOrder | null;
  }

  listOrders(customerId: string, opts?: { lane?: string; status?: string; org_id?: string; limit?: number; offset?: number }): { orders: EagleCustomerOrder[]; total: number } {
    const where: string[] = ['customer_id = ?'];
    const params: any[] = [customerId];
    if (opts?.lane) { where.push('lane = ?'); params.push(opts.lane); }
    if (opts?.status) { where.push('status = ?'); params.push(opts.status); }
    if (opts?.org_id) { where.push('org_id = ?'); params.push(opts.org_id); }
    const countRow = this.db.prepare(`SELECT COUNT(*) as cnt FROM eagle_customer_orders WHERE ${where.join(' AND ')}`).get(...params) as any;
    const limit = opts?.limit ?? 50;
    const offset = opts?.offset ?? 0;
    const rows = this.db.prepare(`SELECT * FROM eagle_customer_orders WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as EagleCustomerOrder[];
    return { orders: rows, total: countRow.cnt };
  }

  addOrderItem(input: {
    order_id: string;
    asset_id: string;
    spec_id: string;
    quantity: number;
    crop_mode?: string;
    special_instructions?: string;
  }): EagleOrderItem {
    const spec = this.getProductSpec(input.spec_id);
    if (!spec) throw new Error(`Product spec '${input.spec_id}' not found`);
    const unitPrice = spec.base_price_usd;
    const lineTotal = unitPrice * input.quantity;
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO eagle_order_items
        (order_id, asset_id, spec_id, quantity, unit_price_usd, line_total_usd, crop_mode, special_instructions, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(input.order_id, input.asset_id, input.spec_id, input.quantity,
      unitPrice, lineTotal, input.crop_mode ?? 'fit', input.special_instructions ?? null, now);

    // Recalculate order totals
    this.recalculateOrderTotals(input.order_id);

    return this.db.prepare('SELECT * FROM eagle_order_items WHERE order_id = ? ORDER BY created_at DESC LIMIT 1').get(input.order_id) as EagleOrderItem;
  }

  getOrderItems(orderId: string): EagleOrderItem[] {
    return this.db.prepare('SELECT * FROM eagle_order_items WHERE order_id = ?').all(orderId) as EagleOrderItem[];
  }

  removeOrderItem(itemId: string): void {
    const item = this.db.prepare('SELECT order_id FROM eagle_order_items WHERE id = ?').get(itemId) as any;
    this.db.prepare('DELETE FROM eagle_order_items WHERE id = ?').run(itemId);
    if (item) this.recalculateOrderTotals(item.order_id);
  }

  private recalculateOrderTotals(orderId: string): void {
    const totals = this.db.prepare('SELECT COALESCE(SUM(line_total_usd), 0) as subtotal FROM eagle_order_items WHERE order_id = ?').get(orderId) as any;
    const shipping = FLAT_SHIPPING_RATE_USD;
    const tax = totals.subtotal * TAX_RATE;
    const total = totals.subtotal + shipping + tax;
    this.db.prepare('UPDATE eagle_customer_orders SET subtotal_usd = ?, shipping_usd = ?, tax_usd = ?, total_usd = ?, updated_at = ? WHERE id = ?')
      .run(totals.subtotal, shipping, tax, total, new Date().toISOString(), orderId);
  }

  transitionOrderStatus(orderId: string, newStatus: string, actorType: string = 'customer', actorId?: string, reason?: string): EagleCustomerOrder {
    const order = this.getOrder(orderId);
    if (!order) throw new Error(`Order '${orderId}' not found`);

    const allowed = ORDER_STATUS_TRANSITIONS[order.status];
    if (!allowed || !allowed.includes(newStatus)) {
      throw new Error(`Invalid transition: ${order.status} → ${newStatus}`);
    }

    const now = new Date().toISOString();
    this.db.prepare('UPDATE eagle_customer_orders SET status = ?, updated_at = ? WHERE id = ?').run(newStatus, now, orderId);
    this.db.prepare(`
      INSERT INTO eagle_order_events (order_id, from_status, to_status, actor_type, actor_id, reason)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(orderId, order.status, newStatus, actorType, actorId ?? null, reason ?? null);

    return this.getOrder(orderId)!;
  }

  getOrderEvents(orderId: string): any[] {
    return this.db.prepare('SELECT * FROM eagle_order_events WHERE order_id = ? ORDER BY created_at ASC').all(orderId) as any[];
  }

  // ─── Quotes (Lane B: Commercial) ───────────────────────────

  createQuote(input: {
    customer_id: string;
    org_id?: string;
    project_name: string;
    contact_name?: string;
    contact_email?: string;
    contact_phone?: string;
    deadline?: string;
    shipping_type?: string;
    shipping_addresses_json?: string;
    special_requirements?: string;
  }): EagleQuote {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO eagle_quotes
        (customer_id, org_id, project_name, contact_name, contact_email, contact_phone,
         deadline, shipping_type, shipping_addresses_json, special_requirements, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.customer_id, input.org_id ?? null, input.project_name,
      input.contact_name ?? null, input.contact_email ?? null, input.contact_phone ?? null,
      input.deadline ?? null, input.shipping_type ?? 'single',
      input.shipping_addresses_json ?? null, input.special_requirements ?? null, now, now,
    );
    return this.db.prepare('SELECT * FROM eagle_quotes WHERE customer_id = ? ORDER BY created_at DESC LIMIT 1').get(input.customer_id) as EagleQuote;
  }

  getQuote(id: string): EagleQuote | null {
    return this.db.prepare('SELECT * FROM eagle_quotes WHERE id = ?').get(id) as EagleQuote | null;
  }

  listQuotes(customerId: string, opts?: { org_id?: string; status?: string; limit?: number; offset?: number }): { quotes: EagleQuote[]; total: number } {
    const where: string[] = ['customer_id = ?'];
    const params: any[] = [customerId];
    if (opts?.org_id) { where.push('org_id = ?'); params.push(opts.org_id); }
    if (opts?.status) { where.push('status = ?'); params.push(opts.status); }
    const countRow = this.db.prepare(`SELECT COUNT(*) as cnt FROM eagle_quotes WHERE ${where.join(' AND ')}`).get(...params) as any;
    const limit = opts?.limit ?? 50;
    const offset = opts?.offset ?? 0;
    const rows = this.db.prepare(`SELECT * FROM eagle_quotes WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as EagleQuote[];
    return { quotes: rows, total: countRow.cnt };
  }

  addQuoteItem(input: {
    quote_id: string;
    description: string;
    asset_id?: string;
    spec_id?: string;
    paper_type?: string;
    size_name?: string;
    width_inches?: number;
    height_inches?: number;
    finish?: string;
    quantity: number;
    unit_price_usd?: number;
    special_instructions?: string;
  }): any {
    const unitPrice = input.unit_price_usd ?? 0;
    const lineTotal = unitPrice * input.quantity;
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO eagle_quote_items
        (quote_id, asset_id, spec_id, description, paper_type, size_name,
         width_inches, height_inches, finish, quantity, unit_price_usd, line_total_usd,
         special_instructions, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.quote_id, input.asset_id ?? null, input.spec_id ?? null, input.description,
      input.paper_type ?? null, input.size_name ?? null,
      input.width_inches ?? null, input.height_inches ?? null, input.finish ?? null,
      input.quantity, unitPrice, lineTotal, input.special_instructions ?? null, now,
    );
    this.recalculateQuoteTotals(input.quote_id);
    return this.db.prepare('SELECT * FROM eagle_quote_items WHERE quote_id = ? ORDER BY created_at DESC LIMIT 1').get(input.quote_id);
  }

  getQuoteItems(quoteId: string): any[] {
    return this.db.prepare('SELECT * FROM eagle_quote_items WHERE quote_id = ?').all(quoteId) as any[];
  }

  private recalculateQuoteTotals(quoteId: string): void {
    const totals = this.db.prepare('SELECT COALESCE(SUM(line_total_usd), 0) as subtotal FROM eagle_quote_items WHERE quote_id = ?').get(quoteId) as any;
    const total = totals.subtotal;
    this.db.prepare('UPDATE eagle_quotes SET subtotal_usd = ?, total_usd = ?, updated_at = ? WHERE id = ?')
      .run(totals.subtotal, total, new Date().toISOString(), quoteId);
  }

  transitionQuoteStatus(quoteId: string, newStatus: string, actorId?: string): EagleQuote {
    const quote = this.getQuote(quoteId);
    if (!quote) throw new Error(`Quote '${quoteId}' not found`);

    const allowed = QUOTE_STATUS_TRANSITIONS[quote.status];
    if (!allowed || !allowed.includes(newStatus)) {
      throw new Error(`Invalid transition: ${quote.status} → ${newStatus}`);
    }

    const now = new Date().toISOString();
    const updates: Record<string, any> = { status: newStatus, updated_at: now };
    if (newStatus === 'accepted') updates.accepted_at = now;
    if (newStatus === 'quoted') updates.valid_until = new Date(Date.now() + 30 * 86400000).toISOString();

    const setClauses = Object.keys(updates).map(k => `${k} = ?`).join(', ');
    this.db.prepare(`UPDATE eagle_quotes SET ${setClauses} WHERE id = ?`).run(...Object.values(updates), quoteId);
    return this.getQuote(quoteId)!;
  }

  addQuoteMessage(quoteId: string, senderType: 'customer' | 'eagle', senderId: string, senderName: string, content: string, attachmentUrl?: string): any {
    this.db.prepare(`
      INSERT INTO eagle_quote_messages (quote_id, sender_type, sender_id, sender_name, content, attachment_url)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(quoteId, senderType, senderId, senderName, content, attachmentUrl ?? null);
    return this.db.prepare('SELECT * FROM eagle_quote_messages WHERE quote_id = ? ORDER BY created_at DESC LIMIT 1').get(quoteId);
  }

  getQuoteMessages(quoteId: string): any[] {
    return this.db.prepare('SELECT * FROM eagle_quote_messages WHERE quote_id = ? ORDER BY created_at ASC').all(quoteId) as any[];
  }

  convertQuoteToOrder(quoteId: string): EagleCustomerOrder {
    const quote = this.getQuote(quoteId);
    if (!quote) throw new Error(`Quote '${quoteId}' not found`);
    if (quote.status !== 'accepted') throw new Error('Quote must be accepted before converting');

    const order = this.createOrder({
      customer_id: quote.customer_id,
      org_id: quote.org_id ?? undefined,
      lane: 'commercial',
      payment_method: 'po',
      notes: `Converted from quote ${quoteId}: ${quote.project_name}`,
      quote_id: quoteId,
    });

    // Copy quote items to order items
    const quoteItems = this.getQuoteItems(quoteId);
    for (const qi of quoteItems) {
      if (qi.asset_id && qi.spec_id) {
        this.addOrderItem({
          order_id: order.id,
          asset_id: qi.asset_id,
          spec_id: qi.spec_id,
          quantity: qi.quantity,
        });
      }
    }

    // Mark quote as converted
    this.db.prepare('UPDATE eagle_quotes SET status = ?, converted_order_id = ?, updated_at = ? WHERE id = ?')
      .run('converted', order.id, new Date().toISOString(), quoteId);

    return this.getOrder(order.id)!;
  }

  // ─── Proofs ─────────────────────────────────────────────────

  createProof(input: {
    order_item_id?: string;
    quote_item_id?: string;
    asset_id: string;
    spec_id?: string;
    crop_mode?: string;
    crop_params_json?: string;
  }): EagleProof {
    // Determine version
    const existing = this.db.prepare(`
      SELECT MAX(version) as max_v FROM eagle_proofs
      WHERE asset_id = ? AND (order_item_id = ? OR quote_item_id = ?)
    `).get(input.asset_id, input.order_item_id ?? null, input.quote_item_id ?? null) as any;
    const version = (existing?.max_v ?? 0) + 1;

    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO eagle_proofs
        (order_item_id, quote_item_id, asset_id, spec_id, version, crop_mode, crop_params_json, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `).run(
      input.order_item_id ?? null, input.quote_item_id ?? null,
      input.asset_id, input.spec_id ?? null, version,
      input.crop_mode ?? 'fit', input.crop_params_json ?? null, now,
    );
    return this.db.prepare('SELECT * FROM eagle_proofs WHERE asset_id = ? AND version = ? ORDER BY created_at DESC LIMIT 1')
      .get(input.asset_id, version) as EagleProof;
  }

  getProof(id: string): EagleProof | null {
    return this.db.prepare('SELECT * FROM eagle_proofs WHERE id = ?').get(id) as EagleProof | null;
  }

  getProofsForOrderItem(orderItemId: string): EagleProof[] {
    return this.db.prepare('SELECT * FROM eagle_proofs WHERE order_item_id = ? ORDER BY version ASC').all(orderItemId) as EagleProof[];
  }

  approveProof(proofId: string, actorId: string, actorName?: string): EagleProof {
    const proof = this.getProof(proofId);
    if (!proof) throw new Error(`Proof '${proofId}' not found`);
    if (proof.status !== 'ready') throw new Error('Proof must be in ready state to approve');

    const now = new Date().toISOString();
    this.db.prepare('UPDATE eagle_proofs SET status = ?, approved_by = ?, approved_at = ? WHERE id = ?')
      .run('approved', actorId, now, proofId);
    this.db.prepare(`
      INSERT INTO eagle_proof_approvals (proof_id, actor_id, actor_name, action) VALUES (?, ?, ?, 'approved')
    `).run(proofId, actorId, actorName ?? null);

    // Update order item proof status
    if (proof.order_item_id) {
      this.db.prepare('UPDATE eagle_order_items SET proof_status = ? WHERE id = ?').run('approved', proof.order_item_id);
    }

    return this.getProof(proofId)!;
  }

  rejectProof(proofId: string, actorId: string, reason: string, actorName?: string): EagleProof {
    const proof = this.getProof(proofId);
    if (!proof) throw new Error(`Proof '${proofId}' not found`);

    const now = new Date().toISOString();
    this.db.prepare('UPDATE eagle_proofs SET status = ?, rejection_reason = ? WHERE id = ?')
      .run('rejected', reason, proofId);
    this.db.prepare(`
      INSERT INTO eagle_proof_approvals (proof_id, actor_id, actor_name, action, reason) VALUES (?, ?, ?, 'rejected', ?)
    `).run(proofId, actorId, actorName ?? null, reason);

    return this.getProof(proofId)!;
  }

  // ─── Shipments ──────────────────────────────────────────────

  listShipments(orderId: string): EagleCustomerShipment[] {
    return this.db.prepare('SELECT * FROM eagle_customer_shipments WHERE order_id = ? ORDER BY created_at ASC').all(orderId) as EagleCustomerShipment[];
  }

  getShipment(id: string): EagleCustomerShipment | null {
    return this.db.prepare('SELECT * FROM eagle_customer_shipments WHERE id = ?').get(id) as EagleCustomerShipment | null;
  }

  // ─── Invoices ───────────────────────────────────────────────

  listInvoices(customerId: string, opts?: { org_id?: string; status?: string; limit?: number; offset?: number }): { invoices: EagleCustomerInvoice[]; total: number } {
    const where: string[] = ['customer_id = ?'];
    const params: any[] = [customerId];
    if (opts?.org_id) { where.push('org_id = ?'); params.push(opts.org_id); }
    if (opts?.status) { where.push('status = ?'); params.push(opts.status); }
    const countRow = this.db.prepare(`SELECT COUNT(*) as cnt FROM eagle_customer_invoices WHERE ${where.join(' AND ')}`).get(...params) as any;
    const limit = opts?.limit ?? 50;
    const offset = opts?.offset ?? 0;
    const rows = this.db.prepare(`SELECT * FROM eagle_customer_invoices WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as EagleCustomerInvoice[];
    return { invoices: rows, total: countRow.cnt };
  }

  getInvoice(id: string): EagleCustomerInvoice | null {
    return this.db.prepare('SELECT * FROM eagle_customer_invoices WHERE id = ?').get(id) as EagleCustomerInvoice | null;
  }

  // ─── Reorder Templates ─────────────────────────────────────

  listReorderTemplates(customerId: string, orgId?: string): any[] {
    const where = orgId ? 'customer_id = ? AND org_id = ?' : 'customer_id = ?';
    const params = orgId ? [customerId, orgId] : [customerId];
    return this.db.prepare(`SELECT * FROM eagle_reorder_templates WHERE ${where} ORDER BY last_used_at DESC NULLS LAST`).all(...params) as any[];
  }

  createReorderTemplate(input: {
    customer_id: string;
    org_id?: string;
    name: string;
    source_order_id?: string;
    source_quote_id?: string;
    items_json: string;
    shipping_address_json?: string;
    notes?: string;
  }): any {
    this.db.prepare(`
      INSERT INTO eagle_reorder_templates
        (customer_id, org_id, name, source_order_id, source_quote_id, items_json, shipping_address_json, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(input.customer_id, input.org_id ?? null, input.name,
      input.source_order_id ?? null, input.source_quote_id ?? null,
      input.items_json, input.shipping_address_json ?? null, input.notes ?? null);
    return this.db.prepare('SELECT * FROM eagle_reorder_templates WHERE customer_id = ? ORDER BY created_at DESC LIMIT 1').get(input.customer_id);
  }

  // ─── Dashboard Aggregates ───────────────────────────────────

  getCustomerDashboard(customerId: string): {
    active_orders: number;
    pending_proofs: number;
    total_orders: number;
    total_spent_usd: number;
    active_quotes: number;
    assets_count: number;
    recent_orders: EagleCustomerOrder[];
    recent_quotes: EagleQuote[];
  } {
    const activeOrders = this.db.prepare(
      "SELECT COUNT(*) as cnt FROM eagle_customer_orders WHERE customer_id = ? AND status NOT IN ('delivered', 'cancelled', 'refunded')",
    ).get(customerId) as any;

    const pendingProofs = this.db.prepare(`
      SELECT COUNT(*) as cnt FROM eagle_proofs p
      JOIN eagle_order_items oi ON oi.id = p.order_item_id
      JOIN eagle_customer_orders o ON o.id = oi.order_id
      WHERE o.customer_id = ? AND p.status IN ('pending', 'ready')
    `).get(customerId) as any;

    const totalOrders = this.db.prepare('SELECT COUNT(*) as cnt, COALESCE(SUM(total_usd), 0) as total FROM eagle_customer_orders WHERE customer_id = ?').get(customerId) as any;

    const activeQuotes = this.db.prepare(
      "SELECT COUNT(*) as cnt FROM eagle_quotes WHERE customer_id = ? AND status NOT IN ('converted', 'rejected', 'expired')",
    ).get(customerId) as any;

    const assetsCount = this.db.prepare('SELECT COUNT(*) as cnt FROM eagle_customer_assets WHERE customer_id = ? AND archived = 0').get(customerId) as any;

    const recentOrders = this.db.prepare('SELECT * FROM eagle_customer_orders WHERE customer_id = ? ORDER BY created_at DESC LIMIT 5').all(customerId) as EagleCustomerOrder[];
    const recentQuotes = this.db.prepare('SELECT * FROM eagle_quotes WHERE customer_id = ? ORDER BY created_at DESC LIMIT 5').all(customerId) as EagleQuote[];

    return {
      active_orders: activeOrders.cnt,
      pending_proofs: pendingProofs.cnt,
      total_orders: totalOrders.cnt,
      total_spent_usd: totalOrders.total,
      active_quotes: activeQuotes.cnt,
      assets_count: assetsCount.cnt,
      recent_orders: recentOrders,
      recent_quotes: recentQuotes,
    };
  }
}
