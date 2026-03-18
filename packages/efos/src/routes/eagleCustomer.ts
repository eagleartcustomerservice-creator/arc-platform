/**
 * Eagle Customer Portal — API Routes
 *
 * Prefix: /v1/eagle/customer
 *
 * Two-lane customer experience:
 *   Lane A (Individual POD): /orders, /cart, /checkout
 *   Lane B (Commercial):     /quotes, /projects, /invoices
 *   Shared:                  /me, /assets, /proofs, /shipments, /dashboard, /specs, /reorder-templates
 */

import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { FastifyPluginAsync } from 'fastify';
import multipart from '@fastify/multipart';
import { sendOk, sendError, toHttpError } from '@arc/shared/utils/response';

const eagleCustomerRoutes: FastifyPluginAsync = async (fastify) => {
  await fastify.register(multipart, {
    limits: {
      fileSize: 2 * 1024 * 1024 * 1024, // 2 GB
      files: 1,
      fields: 5,
    },
  });
  const svc = () => (fastify as any).eagleCustomerPortalService;

  // ══════════════════════════════════════════════════════════════
  // CUSTOMER PROFILE
  // ══════════════════════════════════════════════════════════════

  // GET /me — current customer profile (or 404 → prompt creation)
  fastify.get('/me', async (request, reply) => {
    try {
      const userId = (request as any).userId || (request.query as any)?.user_id;
      if (!userId) return sendError(reply, 400, 'BAD_REQUEST', 'user_id required');
      const customer = svc().getCustomerByUserId(userId);
      if (!customer) return sendError(reply, 404, 'NOT_FOUND', 'Customer profile not found');
      return sendOk(reply, { customer });
    } catch (err) { throw toHttpError(err); }
  });

  // POST /me — create customer profile
  fastify.post('/me', async (request, reply) => {
    try {
      const body = request.body as any;
      if (!body.email || !body.full_name) return sendError(reply, 400, 'BAD_REQUEST', 'email and full_name required');
      const customer = svc().createCustomer(body);
      return sendOk(reply, { customer }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  // PATCH /me — update customer profile
  fastify.patch('/me', async (request, reply) => {
    try {
      const userId = (request as any).userId || (request.query as any)?.user_id;
      const existing = svc().getCustomerByUserId(userId);
      if (!existing) return sendError(reply, 404, 'NOT_FOUND', 'Customer not found');
      const customer = svc().updateCustomer(existing.id, request.body as any);
      return sendOk(reply, { customer });
    } catch (err) { throw toHttpError(err); }
  });

  // GET /me/:id — get customer by ID (admin / internal)
  fastify.get('/me/:id', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const customer = svc().getCustomerById(id);
      if (!customer) return sendError(reply, 404, 'NOT_FOUND', 'Customer not found');
      return sendOk(reply, { customer });
    } catch (err) { throw toHttpError(err); }
  });

  // ══════════════════════════════════════════════════════════════
  // ORGANIZATIONS
  // ══════════════════════════════════════════════════════════════

  fastify.post('/orgs', async (request, reply) => {
    try {
      const body = request.body as any;
      if (!body.name) return sendError(reply, 400, 'BAD_REQUEST', 'name required');
      const org = svc().createOrg(body);
      return sendOk(reply, { org }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/orgs/:id', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const org = svc().getOrg(id);
      if (!org) return sendError(reply, 404, 'NOT_FOUND', 'Organization not found');
      return sendOk(reply, { org });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/orgs/:id/members', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const members = svc().getOrgMembers(id);
      return sendOk(reply, { members });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/orgs/:id/members', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const body = request.body as any;
      if (!body.customer_id) return sendError(reply, 400, 'BAD_REQUEST', 'customer_id required');
      svc().addOrgMember(id, body.customer_id, body.role ?? 'member');
      return sendOk(reply, { success: true }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  // ══════════════════════════════════════════════════════════════
  // ASSET LIBRARY
  // ══════════════════════════════════════════════════════════════

  fastify.get('/assets', async (request, reply) => {
    try {
      const query = request.query as any;
      if (!query.customer_id) return sendError(reply, 400, 'BAD_REQUEST', 'customer_id required');
      const result = svc().listAssets(query.customer_id, {
        org_id: query.org_id,
        archived: query.archived === 'true',
        limit: query.limit ? parseInt(query.limit) : undefined,
        offset: query.offset ? parseInt(query.offset) : undefined,
      });
      return sendOk(reply, result);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/assets/:id', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const asset = svc().getAsset(id);
      if (!asset) return sendError(reply, 404, 'NOT_FOUND', 'Asset not found');
      return sendOk(reply, { asset });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/assets', async (request, reply) => {
    try {
      const body = request.body as any;
      if (!body.customer_id || !body.filename || !body.storage_path) {
        return sendError(reply, 400, 'BAD_REQUEST', 'customer_id, filename, storage_path required');
      }
      const asset = svc().createAsset(body);
      return sendOk(reply, { asset }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  // POST /assets/upload — multipart file upload with sharp preflight analysis
  fastify.post('/assets/upload', { config: { rawBody: false } }, async (request, reply) => {
    try {
      const parts = request.parts();
      let fileBuffer: Buffer | null = null;
      let originalFilename = 'upload';
      let mimeType = 'application/octet-stream';
      let customerId: string | null = null;
      const chunks: Buffer[] = [];

      for await (const part of parts) {
        if (part.type === 'file') {
          originalFilename = part.filename || 'upload';
          mimeType = part.mimetype || 'application/octet-stream';
          for await (const chunk of part.file) {
            chunks.push(chunk as Buffer);
          }
          fileBuffer = Buffer.concat(chunks);
        } else {
          if (part.fieldname === 'customer_id') {
            customerId = (part as any).value as string;
          }
        }
      }

      if (!fileBuffer || fileBuffer.length === 0) {
        return sendError(reply, 400, 'BAD_REQUEST', 'No file received');
      }
      if (!customerId) {
        return sendError(reply, 400, 'BAD_REQUEST', 'customer_id field required');
      }

      // ── Sharp metadata extraction ──────────────────────────────
      let width_px = 0, height_px = 0, dpi = 72, bit_depth = 8;
      let color_space = 'unknown', has_embedded_profile = false;
      try {
        const sharp = (await import('sharp')).default;
        sharp.cache(false);
        const meta = await sharp(fileBuffer).metadata();
        width_px = meta.width ?? 0;
        height_px = meta.height ?? 0;
        dpi = meta.density ?? 72;
        bit_depth = meta.depth ? parseInt(String(meta.depth)) || 8 : 8;
        has_embedded_profile = !!meta.icc;

        // Extract ICC profile description for accurate color space identification.
        // Sharp's meta.space only reports the generic libvips space (e.g. "rgb")
        // which can't distinguish sRGB from AdobeRGB. The ICC 'desc' tag has the
        // actual profile name like "Adobe RGB (1998)".
        if (meta.icc && meta.icc.length > 132) {
          try {
            const iccBuf = meta.icc;
            const tagCount = iccBuf.readUInt32BE(128);
            let descText = '';
            for (let i = 0; i < tagCount && !descText; i++) {
              const tagOffset = 132 + i * 12;
              if (tagOffset + 12 > iccBuf.length) break;
              const sig = iccBuf.toString('ascii', tagOffset, tagOffset + 4);
              if (sig === 'desc') {
                const dataOffset = iccBuf.readUInt32BE(tagOffset + 4);
                const dataSize = iccBuf.readUInt32BE(tagOffset + 8);
                if (dataOffset + dataSize <= iccBuf.length) {
                  const typeSig = iccBuf.toString('ascii', dataOffset, dataOffset + 4);
                  if (typeSig === 'desc' && dataOffset + 12 < iccBuf.length) {
                    const strLen = iccBuf.readUInt32BE(dataOffset + 8);
                    const strStart = dataOffset + 12;
                    if (strStart + strLen <= iccBuf.length) {
                      descText = iccBuf.toString('ascii', strStart, strStart + strLen).replace(/\0+$/, '').trim();
                    }
                  } else if (typeSig === 'mluc' && dataOffset + 20 < iccBuf.length) {
                    // Multi-localized Unicode (ICC v4)
                    const recCount = iccBuf.readUInt32BE(dataOffset + 8);
                    if (recCount > 0 && dataOffset + 28 <= iccBuf.length) {
                      const strLength = iccBuf.readUInt32BE(dataOffset + 20);
                      const strOffset = iccBuf.readUInt32BE(dataOffset + 24);
                      const absOff = dataOffset + strOffset;
                      if (absOff + strLength <= iccBuf.length) {
                        const raw = iccBuf.subarray(absOff, absOff + strLength);
                        const chars: string[] = [];
                        for (let j = 0; j + 1 < raw.length; j += 2) chars.push(String.fromCharCode(raw.readUInt16BE(j)));
                        descText = chars.join('').replace(/\0+$/, '').trim();
                      }
                    }
                  }
                }
              }
            }
            if (descText) color_space = descText;
          } catch {
            // ICC parse failed — fall through to generic space map
          }
        }

        // Fallback: use generic sharp space if ICC desc wasn't extracted
        if (color_space === 'unknown' && meta.space) {
          const spaceMap: Record<string, string> = {
            srgb: 'sRGB', rgb: 'RGB', cmyk: 'CMYK',
            lab: 'Lab', grey: 'Grayscale', b_w: 'Grayscale',
          };
          color_space = spaceMap[meta.space] ?? meta.space.toUpperCase();
        }
      } catch {
        // sharp failed — proceed with defaults, mark as warning
      }

      // ── Preflight checks ───────────────────────────────────────
      const checks: Array<{ check: string; passed: boolean; severity: string; message: string }> = [];

      const dpiCheck = dpi >= 300;
      checks.push({
        check: 'dpi_check',
        passed: dpiCheck,
        severity: dpiCheck ? 'info' : (dpi >= 200 ? 'warning' : 'error'),
        message: dpiCheck
          ? `${dpi} DPI — excellent resolution`
          : `${dpi} DPI — minimum 300 DPI recommended for fine-art printing`,
      });

      const sizeCheck = width_px > 0 && height_px > 0;
      checks.push({
        check: 'dimension_check',
        passed: sizeCheck,
        severity: sizeCheck ? 'info' : 'error',
        message: sizeCheck
          ? `${width_px} × ${height_px} px`
          : 'Could not read image dimensions',
      });

      const bitDepthCheck = bit_depth >= 16;
      checks.push({
        check: 'bit_depth_check',
        passed: bitDepthCheck,
        severity: bitDepthCheck ? 'info' : 'warning',
        message: bitDepthCheck
          ? `${bit_depth}-bit — full tonal range`
          : `${bit_depth}-bit — 16-bit preferred for fine-art output`,
      });

      const colorSpaceCheck = ['AdobeRGB', 'ProPhoto', 'RGB', 'sRGB'].some(
        (cs) => color_space.toLowerCase().includes(cs.toLowerCase()),
      );
      checks.push({
        check: 'color_space_check',
        passed: colorSpaceCheck,
        severity: colorSpaceCheck ? 'info' : 'warning',
        message: colorSpaceCheck
          ? `${color_space} color space detected`
          : `${color_space} — AdobeRGB or ProPhoto RGB recommended`,
      });

      const hasErrors = checks.some((c) => !c.passed && c.severity === 'error');
      const hasWarnings = checks.some((c) => !c.passed && c.severity === 'warning');
      const preflight_status: string = hasErrors ? 'failed' : hasWarnings ? 'warnings' : 'passed';

      // ── SHA-256 ───────────────────────────────────────────────
      const sha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');

      // ── Write file to local storage ───────────────────────────
      const safeFilename = originalFilename.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = path.join('uploads', 'eagle', customerId, `${Date.now()}_${safeFilename}`);
      const absPath = path.join(os.tmpdir(), storagePath);
      await fs.mkdir(path.dirname(absPath), { recursive: true });
      await fs.writeFile(absPath, fileBuffer);

      // ── Generate JPEG preview thumbnail ──────────────────────
      const assetId = crypto.randomUUID();
      const previewDir = path.join(os.tmpdir(), 'uploads', 'eagle', 'previews');
      const previewFilename = `${assetId}.jpg`;
      try {
        const sharp = (await import('sharp')).default;
        const previewBuf = await sharp(fileBuffer)
          .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 80 })
          .toBuffer();
        await fs.mkdir(previewDir, { recursive: true });
        await fs.writeFile(path.join(previewDir, previewFilename), previewBuf);
      } catch {
        // Preview generation failed — non-critical
      }

      // ── Persist asset to DB ───────────────────────────────────
      let asset: any;
      try {
        asset = svc().createAsset({
          customer_id: customerId,
          filename: safeFilename,
          original_filename: originalFilename,
          file_size_bytes: fileBuffer.length,
          mime_type: mimeType,
          storage_path: storagePath,
          sha256,
          width_px,
          height_px,
          dpi,
          bit_depth,
          color_space,
          has_embedded_profile,
        });
        // Rename preview file to match DB-generated asset ID
        if (asset.id && asset.id !== assetId) {
          const oldPreview = path.join(previewDir, `${assetId}.jpg`);
          const newPreview = path.join(previewDir, `${asset.id}.jpg`);
          try { await fs.rename(oldPreview, newPreview); } catch { /* preview may not exist */ }
        }
      } catch {
        // DB insert failed (e.g. customer FK) — return ephemeral asset
        asset = {
          id: assetId,
          customer_id: customerId,
          filename: originalFilename,
          storage_path: storagePath,
          file_size_bytes: fileBuffer.length,
          mime_type: mimeType,
          sha256,
          width_px,
          height_px,
          dpi,
          bit_depth,
          color_space,
          has_embedded_profile,
        };
      }

      // Attach preflight info
      asset.preflight_status = preflight_status;
      asset.preflight_checks = checks;

      return sendOk(reply, {
        asset,
        preflight: {
          status: preflight_status,
          checks,
        },
      }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  // GET /assets/:id/preview — serve JPEG preview thumbnail
  fastify.get('/assets/:id/preview', async (request, reply) => {
    const { id } = request.params as { id: string };
    const previewPath = path.join(os.tmpdir(), 'uploads', 'eagle', 'previews', `${id}.jpg`);
    try {
      const buf = await fs.readFile(previewPath);
      return reply
        .header('Content-Type', 'image/jpeg')
        .header('Cache-Control', 'public, max-age=3600')
        .header('Cross-Origin-Resource-Policy', 'cross-origin')
        .send(buf);
    } catch {
      return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Preview not available' });
    }
  });

  // ══════════════════════════════════════════════════════════════
  // PRODUCT SPECS (Catalog)
  // ══════════════════════════════════════════════════════════════

  fastify.get('/specs', async (request, reply) => {
    try {
      const specs = svc().listProductSpecs({ active_only: true });
      return sendOk(reply, { specs });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/specs/:id', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const spec = svc().getProductSpec(id);
      if (!spec) return sendError(reply, 404, 'NOT_FOUND', 'Spec not found');
      return sendOk(reply, { spec });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/specs', async (request, reply) => {
    try {
      const spec = svc().createProductSpec(request.body as any);
      return sendOk(reply, { spec }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  // ══════════════════════════════════════════════════════════════
  // ORDERS (Lane A: Individual POD + converted quote orders)
  // ══════════════════════════════════════════════════════════════

  fastify.get('/orders', async (request, reply) => {
    try {
      const query = request.query as any;
      if (!query.customer_id) return sendError(reply, 400, 'BAD_REQUEST', 'customer_id required');
      const result = svc().listOrders(query.customer_id, {
        lane: query.lane,
        status: query.status,
        org_id: query.org_id,
        limit: query.limit ? parseInt(query.limit) : undefined,
        offset: query.offset ? parseInt(query.offset) : undefined,
      });
      return sendOk(reply, result);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/orders', async (request, reply) => {
    try {
      const body = request.body as any;
      if (!body.customer_id) return sendError(reply, 400, 'BAD_REQUEST', 'customer_id required');
      const order = svc().createOrder(body);
      return sendOk(reply, { order }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/orders/:id', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const order = svc().getOrder(id);
      if (!order) return sendError(reply, 404, 'NOT_FOUND', 'Order not found');
      const items = svc().getOrderItems(id);
      const events = svc().getOrderEvents(id);
      const shipments = svc().listShipments(id);
      return sendOk(reply, { order, items, events, shipments });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/orders/:id/items', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const body = request.body as any;
      if (!body.asset_id || !body.spec_id) return sendError(reply, 400, 'BAD_REQUEST', 'asset_id and spec_id required');
      const item = svc().addOrderItem({ order_id: id, ...body });
      return sendOk(reply, { item }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.delete('/orders/:orderId/items/:itemId', async (request, reply) => {
    try {
      const { itemId } = request.params as any;
      svc().removeOrderItem(itemId);
      return sendOk(reply, { success: true });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/orders/:id/transition', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const body = request.body as any;
      if (!body.status) return sendError(reply, 400, 'BAD_REQUEST', 'status required');
      const order = svc().transitionOrderStatus(id, body.status, body.actor_type, body.actor_id, body.reason);
      return sendOk(reply, { order });
    } catch (err) { throw toHttpError(err); }
  });

  // POST /orders/:id/checkout — finalise shipping + payment method, transition to payment_pending
  fastify.post('/orders/:id/checkout', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const body = request.body as any;
      const { shipping_address, shipping_method, payment_method, po_number } = body as any;
      if (!shipping_address || !shipping_method || !payment_method) {
        return sendError(reply, 400, 'BAD_REQUEST', 'shipping_address, shipping_method, payment_method required');
      }
      // Patch shipping / payment fields then transition to payment_pending
      const updated = svc().updateOrder(id, {
        shipping_method,
        payment_method,
        ...(po_number ? { po_number } : {}),
        shipping_address_json: shipping_address,
      });
      if (!updated) return sendError(reply, 404, 'NOT_FOUND', 'Order not found');

      if (payment_method === 'po') {
        // Commercial PO — skip Stripe, go straight to paid
        const order = svc().transitionOrderStatus(id, 'paid', 'customer', body.customer_id ?? 'unknown');
        return sendOk(reply, { order, payment_method: 'po' });
      }
      // Card — caller will handle Stripe client-side, just mark payment_pending
      const order = svc().transitionOrderStatus(id, 'payment_pending', 'customer', body.customer_id ?? 'unknown');
      return sendOk(reply, { order, payment_method: 'card' });
    } catch (err) { throw toHttpError(err); }
  });

  // POST /orders/:id/confirm-payment — record successful Stripe payment
  fastify.post('/orders/:id/confirm-payment', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const body = request.body as any;
      const updated = svc().updateOrder(id, {
        payment_intent_id: body.payment_intent_id,
      });
      if (!updated) return sendError(reply, 404, 'NOT_FOUND', 'Order not found');
      const order = svc().transitionOrderStatus(id, 'paid', 'customer', body.customer_id ?? 'unknown');
      return sendOk(reply, { order });
    } catch (err) { throw toHttpError(err); }
  });

  // ══════════════════════════════════════════════════════════════
  // QUOTES (Lane B: Commercial / Institutional)
  // ══════════════════════════════════════════════════════════════

  fastify.get('/quotes', async (request, reply) => {
    try {
      const query = request.query as any;
      if (!query.customer_id) return sendError(reply, 400, 'BAD_REQUEST', 'customer_id required');
      const result = svc().listQuotes(query.customer_id, {
        org_id: query.org_id,
        status: query.status,
        limit: query.limit ? parseInt(query.limit) : undefined,
        offset: query.offset ? parseInt(query.offset) : undefined,
      });
      return sendOk(reply, result);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/quotes', async (request, reply) => {
    try {
      const body = request.body as any;
      if (!body.customer_id || !body.project_name) return sendError(reply, 400, 'BAD_REQUEST', 'customer_id and project_name required');
      const quote = svc().createQuote(body);
      return sendOk(reply, { quote }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/quotes/:id', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const quote = svc().getQuote(id);
      if (!quote) return sendError(reply, 404, 'NOT_FOUND', 'Quote not found');
      const items = svc().getQuoteItems(id);
      const messages = svc().getQuoteMessages(id);
      return sendOk(reply, { quote, items, messages });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/quotes/:id/items', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const body = request.body as any;
      if (!body.description) return sendError(reply, 400, 'BAD_REQUEST', 'description required');
      const item = svc().addQuoteItem({ quote_id: id, ...body });
      return sendOk(reply, { item }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/quotes/:id/transition', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const body = request.body as any;
      if (!body.status) return sendError(reply, 400, 'BAD_REQUEST', 'status required');
      const quote = svc().transitionQuoteStatus(id, body.status, body.actor_id);
      return sendOk(reply, { quote });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/quotes/:id/messages', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const body = request.body as any;
      if (!body.content || !body.sender_type) return sendError(reply, 400, 'BAD_REQUEST', 'content and sender_type required');
      const message = svc().addQuoteMessage(id, body.sender_type, body.sender_id, body.sender_name, body.content, body.attachment_url);
      return sendOk(reply, { message }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/quotes/:id/messages', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const messages = svc().getQuoteMessages(id);
      return sendOk(reply, { messages });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/quotes/:id/convert', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const order = svc().convertQuoteToOrder(id);
      return sendOk(reply, { order }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  // ══════════════════════════════════════════════════════════════
  // PROOFS
  // ══════════════════════════════════════════════════════════════

  fastify.post('/proofs', async (request, reply) => {
    try {
      const body = request.body as any;
      if (!body.asset_id) return sendError(reply, 400, 'BAD_REQUEST', 'asset_id required');
      const proof = svc().createProof(body);
      return sendOk(reply, { proof }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/proofs/:id', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const proof = svc().getProof(id);
      if (!proof) return sendError(reply, 404, 'NOT_FOUND', 'Proof not found');
      return sendOk(reply, { proof });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/proofs/:id/approve', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const body = request.body as any;
      const proof = svc().approveProof(id, body.actor_id, body.actor_name);
      return sendOk(reply, { proof });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/proofs/:id/reject', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const body = request.body as any;
      if (!body.reason) return sendError(reply, 400, 'BAD_REQUEST', 'reason required');
      const proof = svc().rejectProof(id, body.actor_id, body.reason, body.actor_name);
      return sendOk(reply, { proof });
    } catch (err) { throw toHttpError(err); }
  });

  // ══════════════════════════════════════════════════════════════
  // SHIPMENTS
  // ══════════════════════════════════════════════════════════════

  fastify.get('/orders/:id/shipments', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const shipments = svc().listShipments(id);
      return sendOk(reply, { shipments });
    } catch (err) { throw toHttpError(err); }
  });

  // ══════════════════════════════════════════════════════════════
  // INVOICES
  // ══════════════════════════════════════════════════════════════

  fastify.get('/invoices', async (request, reply) => {
    try {
      const query = request.query as any;
      if (!query.customer_id) return sendError(reply, 400, 'BAD_REQUEST', 'customer_id required');
      const result = svc().listInvoices(query.customer_id, {
        org_id: query.org_id,
        status: query.status,
        limit: query.limit ? parseInt(query.limit) : undefined,
        offset: query.offset ? parseInt(query.offset) : undefined,
      });
      return sendOk(reply, result);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/invoices/:id', async (request, reply) => {
    try {
      const { id } = request.params as any;
      const invoice = svc().getInvoice(id);
      if (!invoice) return sendError(reply, 404, 'NOT_FOUND', 'Invoice not found');
      return sendOk(reply, { invoice });
    } catch (err) { throw toHttpError(err); }
  });

  // ══════════════════════════════════════════════════════════════
  // REORDER TEMPLATES
  // ══════════════════════════════════════════════════════════════

  fastify.get('/reorder-templates', async (request, reply) => {
    try {
      const query = request.query as any;
      if (!query.customer_id) return sendError(reply, 400, 'BAD_REQUEST', 'customer_id required');
      const templates = svc().listReorderTemplates(query.customer_id, query.org_id);
      return sendOk(reply, { templates });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/reorder-templates', async (request, reply) => {
    try {
      const body = request.body as any;
      if (!body.customer_id || !body.name || !body.items_json) {
        return sendError(reply, 400, 'BAD_REQUEST', 'customer_id, name, items_json required');
      }
      const template = svc().createReorderTemplate(body);
      return sendOk(reply, { template }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  // ══════════════════════════════════════════════════════════════
  // DASHBOARD
  // ══════════════════════════════════════════════════════════════

  fastify.get('/dashboard', async (request, reply) => {
    try {
      const query = request.query as any;
      if (!query.customer_id) return sendError(reply, 400, 'BAD_REQUEST', 'customer_id required');
      const dashboard = svc().getCustomerDashboard(query.customer_id);
      return sendOk(reply, dashboard);
    } catch (err) { throw toHttpError(err); }
  });
};

export default eagleCustomerRoutes;
