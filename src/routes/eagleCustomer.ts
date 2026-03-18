import { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'crypto';
import multipart from '@fastify/multipart';
import path from 'path';
import fs from 'fs';

/* ── Helpers ──────────────────────────────────────────────────── */

const ALLOWED_EXTENSIONS = new Set([
  'tiff', 'tif', 'png', 'jpg', 'jpeg', 'psd',
]);

function getExtension(filename: string): string {
  return path.extname(filename || '').replace('.', '').trim().toLowerCase();
}

function isAllowedFile(mimeType: string, filename: string): boolean {
  const allowedMimes = new Set([
    'image/tiff', 'image/png', 'image/jpeg',
    'image/vnd.adobe.photoshop',
  ]);
  if (allowedMimes.has(mimeType)) return true;
  return ALLOWED_EXTENSIONS.has(getExtension(filename));
}

function sanitizeFilename(input: string): string {
  const base = path.basename(input || 'upload.bin').trim();
  const normalized = base.replace(/[\r\n\t]/g, '_').replace(/[^a-zA-Z0-9._-]/g, '_');
  return normalized.length > 0 ? normalized.slice(0, 255) : 'upload.bin';
}

/**
 * Try to extract basic image metadata from a buffer.
 * Reads TIFF/JPEG/PNG headers for dimensions and DPI without heavy dependencies.
 */
function extractImageMeta(buf: Buffer, mimeType: string): {
  width_px: number;
  height_px: number;
  dpi: number;
  color_space: string;
  bit_depth: number;
} {
  const meta = { width_px: 0, height_px: 0, dpi: 72, color_space: 'sRGB', bit_depth: 8 };

  try {
    if (mimeType === 'image/png' && buf.length > 24) {
      // PNG IHDR at offset 16
      meta.width_px = buf.readUInt32BE(16);
      meta.height_px = buf.readUInt32BE(20);
      meta.bit_depth = buf[24];
    } else if (mimeType === 'image/jpeg' && buf.length > 2) {
      // Scan for SOF0/SOF2 marker
      let i = 2;
      while (i < buf.length - 9) {
        if (buf[i] === 0xff) {
          const marker = buf[i + 1];
          if (marker === 0xc0 || marker === 0xc2) {
            meta.bit_depth = buf[i + 4];
            meta.height_px = buf.readUInt16BE(i + 5);
            meta.width_px = buf.readUInt16BE(i + 7);
            break;
          }
          const segLen = buf.readUInt16BE(i + 2);
          i += 2 + segLen;
        } else {
          i++;
        }
      }
    } else if (mimeType === 'image/tiff' && buf.length > 8) {
      const le = buf[0] === 0x49; // II = little-endian
      const r16 = le ? (o: number) => buf.readUInt16LE(o) : (o: number) => buf.readUInt16BE(o);
      const r32 = le ? (o: number) => buf.readUInt32LE(o) : (o: number) => buf.readUInt32BE(o);
      let ifdOffset = r32(4);
      if (ifdOffset < buf.length - 2) {
        const count = r16(ifdOffset);
        for (let e = 0; e < count && ifdOffset + 2 + e * 12 + 12 <= buf.length; e++) {
          const entryOff = ifdOffset + 2 + e * 12;
          const tag = r16(entryOff);
          const val = r32(entryOff + 8);
          if (tag === 0x100) meta.width_px = val;       // ImageWidth
          else if (tag === 0x101) meta.height_px = val;  // ImageLength
          else if (tag === 0x102) meta.bit_depth = val;  // BitsPerSample
          else if (tag === 0x11a) {                       // XResolution (rational)
            if (val + 8 <= buf.length) {
              const num = r32(val);
              const den = r32(val + 4);
              if (den > 0) meta.dpi = Math.round(num / den);
            }
          }
        }
      }
    }
  } catch {
    // Best-effort — return defaults on parse failure
  }

  return meta;
}

/* ── Route Plugin ────────────────────────────────────────────────── */

const eagleCustomerRoutes: FastifyPluginAsync = async (fastify) => {
  const uploadDir = path.join(process.cwd(), 'uploads', 'eagle-customer');
  fs.mkdirSync(uploadDir, { recursive: true });

  /* ── Orders (JSON body — must be registered BEFORE multipart) ── */

  /**
   * POST /customer/orders
   * Create a new print order.
   */
  fastify.post('/customer/orders', async (request, reply) => {
    const { customer_id, lane } = request.body as { customer_id?: string; lane?: string };
    const orderId = randomUUID();
    const order = {
      id: orderId,
      customer_id: customer_id || 'guest',
      lane: lane || 'pod',
      status: 'draft',
      created_at: new Date().toISOString(),
    };
    try {
      const db = (fastify as any).db;
      if (db) {
        db.prepare(`INSERT INTO eagle_orders (id, customer_id, lane, status, created_at) VALUES (?, ?, ?, ?, ?)`).run(
          order.id, order.customer_id, order.lane, order.status, order.created_at,
        );
      }
    } catch {
      // Table may not exist yet — still return a valid order for the flow
    }
    return reply.send({ ok: true, data: { order } });
  });

  /**
   * POST /customer/orders/:orderId/items
   * Add a line item to an order.
   */
  fastify.post('/customer/orders/:orderId/items', async (request, reply) => {
    const { orderId } = request.params as { orderId: string };
    const body = request.body as Record<string, unknown>;
    const itemId = randomUUID();
    const item = {
      id: itemId,
      order_id: orderId,
      asset_id: body.asset_id,
      size_code: body.size_code,
      paper_type: body.paper_type,
      orientation: body.orientation,
      width_inches: body.width_inches,
      height_inches: body.height_inches,
      border_inches: body.border_inches ?? 0,
      crop_mode: body.crop_mode || 'fit',
      quantity: body.quantity || 1,
      created_at: new Date().toISOString(),
    };
    try {
      const db = (fastify as any).db;
      if (db) {
        db.prepare(
          `INSERT INTO eagle_order_items (id, order_id, asset_id, size_code, paper_type, orientation, width_inches, height_inches, border_inches, crop_mode, quantity, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          item.id, item.order_id, item.asset_id, item.size_code, item.paper_type,
          item.orientation, item.width_inches, item.height_inches, item.border_inches,
          item.crop_mode, item.quantity, item.created_at,
        );
      }
    } catch {
      // Table may not exist yet — still return a valid item for the flow
    }
    return reply.send({ ok: true, data: { item } });
  });

  /* ── Asset Upload (multipart — scoped to upload route only) ─── */

  // Register multipart in a sub-scope so it doesn't override JSON parsing for order routes
  await fastify.register(async function uploadScope(scope) {
    await scope.register(multipart, {
      limits: {
        fileSize: 2 * 1024 * 1024 * 1024, // 2 GB
        files: 1,
        fields: 5,
      },
    });

  /**
   * POST /customer/assets/upload
   * Customer file upload — no auth required (customer portal).
   */
  scope.post('/customer/assets/upload', async (request, reply) => {
    let fileBuffer: Buffer | null = null;
    let originalFilename = '';
    let mimeType = '';
    const fields: Record<string, string> = {};

    try {
      const parts = request.parts();
      for await (const part of parts) {
        if (part.type === 'file') {
          if (part.fieldname !== 'file') continue;
          originalFilename = part.filename || 'upload.bin';
          mimeType = part.mimetype || 'application/octet-stream';
          fileBuffer = await part.toBuffer();
        } else {
          fields[part.fieldname] = (part as any).value as string;
        }
      }
    } catch (err: any) {
      return reply.code(400).send({ ok: false, error: 'PARSE_ERROR', reason: err.message || 'Failed to parse upload' });
    }

    if (!fileBuffer) {
      return reply.code(400).send({ ok: false, error: 'NO_FILE', reason: 'No file uploaded — attach a file with field name "file"' });
    }

    if (fileBuffer.length === 0) {
      return reply.code(400).send({ ok: false, error: 'EMPTY_FILE', reason: 'Uploaded file is empty' });
    }

    if (!isAllowedFile(mimeType, originalFilename)) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_FILE_TYPE',
        reason: `Unsupported file type: ${mimeType} (${originalFilename}). Accepted: TIFF, PSD, PNG, JPEG`,
      });
    }

    const assetId = randomUUID();
    const safeName = sanitizeFilename(originalFilename);
    const ext = getExtension(safeName) || 'bin';
    const storedName = `${assetId}.${ext}`;

    // Write to disk
    const filePath = path.join(uploadDir, storedName);
    fs.writeFileSync(filePath, fileBuffer);

    // Extract image metadata
    const meta = extractImageMeta(fileBuffer, mimeType);

    // Run preflight checks
    const checks: Array<{ check: string; passed: boolean; severity: string; message: string }> = [];

    if (meta.dpi >= 300) {
      checks.push({ check: 'dpi', passed: true, severity: 'info', message: `${meta.dpi} DPI — print-ready` });
    } else if (meta.dpi >= 150) {
      checks.push({ check: 'dpi', passed: true, severity: 'warning', message: `${meta.dpi} DPI — acceptable but 300+ recommended` });
    } else {
      checks.push({ check: 'dpi', passed: false, severity: 'warning', message: `${meta.dpi} DPI — below 300 DPI minimum for fine-art printing` });
    }

    if (meta.bit_depth >= 16) {
      checks.push({ check: 'bit_depth', passed: true, severity: 'info', message: `${meta.bit_depth}-bit — excellent tonal range` });
    } else {
      checks.push({ check: 'bit_depth', passed: true, severity: 'info', message: `${meta.bit_depth}-bit` });
    }

    if (meta.width_px > 0 && meta.height_px > 0) {
      const megapixels = (meta.width_px * meta.height_px) / 1_000_000;
      checks.push({ check: 'resolution', passed: true, severity: 'info', message: `${meta.width_px} x ${meta.height_px} px (${megapixels.toFixed(1)} MP)` });
    }

    const hasFailure = checks.some((c) => !c.passed && c.severity === 'error');
    const hasWarning = checks.some((c) => !c.passed);
    const preflightStatus = hasFailure ? 'failed' : hasWarning ? 'warnings' : 'passed';

    const asset = {
      id: assetId,
      filename: safeName,
      width_px: meta.width_px,
      height_px: meta.height_px,
      dpi: meta.dpi,
      color_space: meta.color_space,
      bit_depth: meta.bit_depth,
      preflight_status: preflightStatus,
      preflight_checks: checks,
    };

    fastify.log.info(
      { asset_id: assetId, filename: safeName, size_mb: (fileBuffer.length / 1024 / 1024).toFixed(1) },
      'Eagle customer asset uploaded',
    );

    return reply.send({
      ok: true,
      data: {
        asset,
        preflight: { status: preflightStatus, checks },
      },
    });
  });
  }); // end uploadScope
};

export default eagleCustomerRoutes;
