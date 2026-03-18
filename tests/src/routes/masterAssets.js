import { randomUUID, createHash } from 'crypto';
import { executeMutation, getMutationContext } from '../services/mutationGate.js';
import { createMasterAssetSchema, certifyMasterAssetSchema } from '../schemas/index.js';
const masterAssetsRoutes = async (fastify) => {
    // POST /ops/master-assets - Create a new master asset
    fastify.post('/ops/master-assets', async (request, reply) => {
        const ctx = getMutationContext(request, reply);
        const body = request.body;
        return executeMutation(ctx, {
            requiredScopes: ['asset:create', 'admin'],
            schema: createMasterAssetSchema,
            objectType: 'master_asset'
        }, async (validatedData) => {
            const db = ctx.db;
            const now = new Date().toISOString();
            // Set defaults
            const masterData = {
                master_id: validatedData.master_id,
                asset_id: validatedData.asset_id || null,
                title: validatedData.title,
                creator_person_id: validatedData.creator_person_id,
                era_id: validatedData.era_id,
                asset_kind: validatedData.asset_kind,
                resolution: validatedData.resolution || null,
                capture_date: validatedData.capture_date || now,
                state: validatedData.state || 'captured',
                lifecycle_phase: validatedData.lifecycle_phase || 'active_circulation',
                fingerprint_hash: createHash('sha256').update(JSON.stringify({
                    title: validatedData.title,
                    creator_person_id: validatedData.creator_person_id,
                    asset_kind: validatedData.asset_kind || 'unknown',
                    created_at: now,
                })).digest('hex'),
                asset_digest: null,
                certification_id: null,
                color_managed: 0,
                is_certified: 0,
                optical_precision_level: null,
                created_at: now,
                updated_at: now
            };
            // Verify creator exists
            const creator = db.prepare('SELECT person_id FROM people WHERE person_id = ?')
                .get(masterData.creator_person_id);
            if (!creator) {
                throw new Error(`Creator person_id '${masterData.creator_person_id}' does not exist`);
            }
            // Verify era exists and is active
            const era = db.prepare('SELECT era_id, status FROM eras WHERE era_id = ?')
                .get(masterData.era_id);
            if (!era) {
                throw new Error(`Era '${masterData.era_id}' does not exist`);
            }
            if (era.status !== 'active') {
                throw new Error(`Era '${masterData.era_id}' is not active (status: ${era.status})`);
            }
            // Insert master asset
            const stmt = db.prepare(`
          INSERT INTO master_assets (
            master_id, asset_id, title, creator_person_id, era_id, asset_kind,
            resolution, capture_date, state, lifecycle_phase, fingerprint_hash,
            asset_digest, certification_id, color_managed, is_certified, 
            optical_precision_level, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
            stmt.run(masterData.master_id, masterData.asset_id, masterData.title, masterData.creator_person_id, masterData.era_id, masterData.asset_kind, masterData.resolution, masterData.capture_date, masterData.state, masterData.lifecycle_phase, masterData.fingerprint_hash, masterData.asset_digest, masterData.certification_id, masterData.color_managed, masterData.is_certified, masterData.optical_precision_level, masterData.created_at, masterData.updated_at);
            ctx.logger.info({
                master_id: masterData.master_id,
                creator: masterData.creator_person_id,
                asset_kind: masterData.asset_kind
            }, 'Master asset created');
            return {
                objectId: masterData.master_id,
                action: 'create',
                afterSnapshot: masterData
            };
        });
    });
    // PATCH /ops/master-assets/:master_id/certify - Certify a master asset
    fastify.patch('/ops/master-assets/:master_id/certify', async (request, reply) => {
        const ctx = getMutationContext(request, reply);
        const { master_id } = request.params;
        return executeMutation(ctx, {
            requiredScopes: ['asset:certify', 'admin'],
            schema: certifyMasterAssetSchema,
            objectType: 'master_asset'
        }, async (validatedData) => {
            const db = ctx.db;
            const now = new Date().toISOString();
            // Get current state
            const current = db.prepare(`
          SELECT * FROM master_assets WHERE master_id = ?
        `).get(master_id);
            if (!current) {
                throw new Error(`Master asset '${master_id}' not found`);
            }
            if (current.is_certified) {
                throw new Error(`Master asset '${master_id}' is already certified`);
            }
            // Update certification fields
            const updateStmt = db.prepare(`
          UPDATE master_assets
          SET 
            certification_id = ?,
            asset_digest = ?,
            color_managed = ?,
            optical_precision_level = ?,
            is_certified = 1,
            state = ?,
            fingerprint_hash = ?,
            updated_at = ?
          WHERE master_id = ?
        `);
            updateStmt.run(validatedData.certification_id, validatedData.asset_digest, validatedData.color_managed ? 1 : 0, validatedData.optical_precision_level || 3, // Default to level 3
            validatedData.state || 'mastered', validatedData.asset_digest, // Use content hash as fingerprint
            now, master_id);
            // Get updated state
            const updated = db.prepare(`
          SELECT * FROM master_assets WHERE master_id = ?
        `).get(master_id);
            ctx.logger.info({
                master_id,
                certification_id: validatedData.certification_id,
                optical_precision_level: validatedData.optical_precision_level
            }, 'Master asset certified');
            return {
                objectId: master_id,
                action: 'update',
                beforeSnapshot: current,
                afterSnapshot: updated
            };
        });
    });
    // GET /ops/master-assets/:master_id - Get a single master asset
    fastify.get('/ops/master-assets/:master_id', async (request, reply) => {
        const { master_id } = request.params;
        const db = fastify.db;
        const asset = db.prepare(`
      SELECT 
        ma.*,
        p.full_name as creator_name,
        p.identity_type as creator_type
      FROM master_assets ma
      LEFT JOIN people p ON ma.creator_person_id = p.person_id
      WHERE ma.master_id = ?
    `).get(master_id);
        if (!asset) {
            return reply.code(404).send({
                ok: false,
                error: 'NOT_FOUND',
                reason: `Master asset '${master_id}' not found`
            });
        }
        // Get token count for this asset
        const tokenCount = db.prepare(`
      SELECT COUNT(*) as count FROM tokens WHERE master_id = ?
    `).get(master_id);
        return reply.send({
            ok: true,
            data: {
                ...asset,
                token_count: tokenCount.count
            }
        });
    });
    // GET /ops/master-assets - List master assets with pagination and filters
    fastify.get('/ops/master-assets', async (request, reply) => {
        const query = request.query;
        const db = fastify.db;
        const limit = Math.min(parseInt(query.limit) || 50, 100);
        const offset = parseInt(query.offset) || 0;
        const creator = query.creator_person_id;
        const state = query.state;
        const certified = query.certified;
        const search = query.search;
        let sql = `
      SELECT 
        ma.*,
        p.full_name as creator_name,
        p.identity_type as creator_type,
        (SELECT COUNT(*) FROM tokens t WHERE t.master_id = ma.master_id) as token_count
      FROM master_assets ma
      LEFT JOIN people p ON ma.creator_person_id = p.person_id
      WHERE 1=1
    `;
        const params = [];
        if (creator) {
            sql += ' AND ma.creator_person_id = ?';
            params.push(creator);
        }
        if (state) {
            sql += ' AND ma.state = ?';
            params.push(state);
        }
        if (certified !== undefined) {
            sql += ' AND ma.is_certified = ?';
            params.push(certified === 'true' ? 1 : 0);
        }
        if (search) {
            sql += ' AND (ma.title LIKE ? OR ma.master_id LIKE ?)';
            params.push(`%${search}%`, `%${search}%`);
        }
        // Get total count
        const countSql = sql.replace(/SELECT .+ FROM/, 'SELECT COUNT(*) as total FROM');
        const countResult = db.prepare(countSql).get(...params);
        const total = countResult.total;
        // Add pagination
        sql += ' ORDER BY ma.created_at DESC LIMIT ? OFFSET ?';
        params.push(limit, offset);
        const assets = db.prepare(sql).all(...params);
        return reply.send({
            ok: true,
            data: assets,
            pagination: {
                total,
                limit,
                offset,
                has_more: offset + assets.length < total
            }
        });
    });
};
export default masterAssetsRoutes;
