import { executeMutation, getMutationContext } from '../services/mutationGate.js';
import { createTokenSchema, reserveTokenSchema } from '../schemas/index.js';
const tokensRoutes = async (fastify) => {
    // POST /ops/tokens - Mint a new token
    fastify.post('/ops/tokens', async (request, reply) => {
        const ctx = getMutationContext(request, reply);
        return executeMutation(ctx, {
            requiredScopes: ['token:create', 'admin'],
            schema: createTokenSchema,
            objectType: 'token'
        }, async (validatedData) => {
            const db = ctx.db;
            const now = new Date().toISOString();
            // Verify master asset exists and is certified
            const masterAsset = db.prepare(`
          SELECT * FROM master_assets WHERE master_id = ?
        `).get(validatedData.master_id);
            if (!masterAsset) {
                throw new Error(`Master asset '${validatedData.master_id}' not found`);
            }
            if (!masterAsset.is_certified) {
                throw new Error(`Master asset '${validatedData.master_id}' must be certified before tokenization`);
            }
            // Validate edition logic
            if (validatedData.edition_type === 'limited' || validatedData.edition_type === 'master') {
                if (!validatedData.edition_size) {
                    throw new Error(`edition_size is required for ${validatedData.edition_type} editions`);
                }
                if (validatedData.edition_number && validatedData.edition_number > validatedData.edition_size) {
                    throw new Error(`edition_number (${validatedData.edition_number}) cannot exceed edition_size (${validatedData.edition_size})`);
                }
            }
            // Check if edition number already exists for this master
            if (validatedData.edition_number) {
                const existing = db.prepare(`
            SELECT token_id FROM tokens 
            WHERE master_id = ? AND edition_number = ? AND edition_type = ?
          `).get(validatedData.master_id, validatedData.edition_number, validatedData.edition_type);
                if (existing) {
                    throw new Error(`Edition ${validatedData.edition_number} already exists for this asset`);
                }
            }
            // Calculate scarcity multiplier based on edition type
            let scarcityMultiplier = validatedData.scarcity_multiplier || 1.0;
            if (validatedData.edition_type === 'master') {
                scarcityMultiplier = Math.max(scarcityMultiplier, 10.0); // Master editions minimum 10x
            }
            else if (validatedData.edition_type === 'limited') {
                // Smaller editions get higher multipliers
                const sizeMultiplier = validatedData.edition_size ? Math.max(1, 100 / validatedData.edition_size) : 1;
                scarcityMultiplier = Math.max(scarcityMultiplier, sizeMultiplier);
            }
            const tokenData = {
                token_id: validatedData.token_id,
                master_id: validatedData.master_id,
                edition_type: validatedData.edition_type,
                edition_size: validatedData.edition_size || null,
                edition_number: validatedData.edition_number || null,
                scarcity_multiplier: scarcityMultiplier,
                rights_tier: validatedData.rights_tier || 'personal',
                status: 'minted',
                price_usd: validatedData.price_usd || null,
                royalty_percentage: validatedData.royalty_percentage || 10.0,
                owner_person_id: validatedData.owner_person_id || masterAsset.creator_person_id,
                created_at: now,
                updated_at: now
            };
            // Insert token
            const stmt = db.prepare(`
          INSERT INTO tokens (
            token_id, master_id, edition_type, edition_size, edition_number,
            scarcity_multiplier, rights_tier, status, price_usd, royalty_percentage,
            owner_person_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
            stmt.run(tokenData.token_id, tokenData.master_id, tokenData.edition_type, tokenData.edition_size, tokenData.edition_number, tokenData.scarcity_multiplier, tokenData.rights_tier, tokenData.status, tokenData.price_usd, tokenData.royalty_percentage, tokenData.owner_person_id, tokenData.created_at, tokenData.updated_at);
            ctx.logger.info({
                token_id: tokenData.token_id,
                master_id: tokenData.master_id,
                edition_type: tokenData.edition_type,
                edition_number: tokenData.edition_number
            }, 'Token minted');
            return {
                objectId: tokenData.token_id,
                action: 'create',
                afterSnapshot: tokenData
            };
        });
    });
    // PATCH /ops/tokens/:token_id/reserve - Update token status (reserve, sell, burn, etc.)
    fastify.patch('/ops/tokens/:token_id/reserve', async (request, reply) => {
        const ctx = getMutationContext(request, reply);
        const { token_id } = request.params;
        return executeMutation(ctx, {
            requiredScopes: ['token:update', 'admin'],
            schema: reserveTokenSchema,
            objectType: 'token'
        }, async (validatedData) => {
            const db = ctx.db;
            const now = new Date().toISOString();
            // Get current state
            const current = db.prepare(`
          SELECT * FROM tokens WHERE token_id = ?
        `).get(token_id);
            if (!current) {
                throw new Error(`Token '${token_id}' not found`);
            }
            // Validate state transitions
            if (current.status === 'burned') {
                throw new Error('Cannot modify a burned token');
            }
            if (current.status === 'locked' && validatedData.status !== 'minted') {
                throw new Error('Locked tokens can only be unlocked to minted status');
            }
            // Update token
            const updateStmt = db.prepare(`
          UPDATE tokens
          SET status = ?, owner_person_id = ?, updated_at = ?
          WHERE token_id = ?
        `);
            updateStmt.run(validatedData.status, validatedData.owner_person_id || current.owner_person_id, now, token_id);
            // Get updated state
            const updated = db.prepare(`
          SELECT * FROM tokens WHERE token_id = ?
        `).get(token_id);
            ctx.logger.info({
                token_id,
                old_status: current.status,
                new_status: validatedData.status,
                new_owner: validatedData.owner_person_id
            }, 'Token status updated');
            return {
                objectId: token_id,
                action: 'update',
                beforeSnapshot: current,
                afterSnapshot: updated
            };
        });
    });
    // GET /ops/tokens/:token_id - Get a single token
    fastify.get('/ops/tokens/:token_id', async (request, reply) => {
        const { token_id } = request.params;
        const db = fastify.db;
        const token = db.prepare(`
      SELECT 
        t.*,
        ma.title as asset_title,
        ma.state as asset_state,
        ma.is_certified as asset_certified,
        owner.full_name as owner_name,
        creator.full_name as creator_name
      FROM tokens t
      LEFT JOIN master_assets ma ON t.master_id = ma.master_id
      LEFT JOIN people owner ON t.owner_person_id = owner.person_id
      LEFT JOIN people creator ON ma.creator_person_id = creator.person_id
      WHERE t.token_id = ?
    `).get(token_id);
        if (!token) {
            return reply.code(404).send({
                ok: false,
                error: 'NOT_FOUND',
                reason: `Token '${token_id}' not found`
            });
        }
        return reply.send({
            ok: true,
            data: token
        });
    });
    // GET /ops/tokens - List tokens with pagination and filters
    fastify.get('/ops/tokens', async (request, reply) => {
        const query = request.query;
        const db = fastify.db;
        const limit = Math.min(parseInt(query.limit) || 50, 100);
        const offset = parseInt(query.offset) || 0;
        const master_id = query.master_id;
        const owner_person_id = query.owner_person_id;
        const edition_type = query.edition_type;
        const status = query.status;
        let sql = `
      SELECT 
        t.*,
        ma.title as asset_title,
        owner.full_name as owner_name
      FROM tokens t
      LEFT JOIN master_assets ma ON t.master_id = ma.master_id
      LEFT JOIN people owner ON t.owner_person_id = owner.person_id
      WHERE 1=1
    `;
        const params = [];
        if (master_id) {
            sql += ' AND t.master_id = ?';
            params.push(master_id);
        }
        if (owner_person_id) {
            sql += ' AND t.owner_person_id = ?';
            params.push(owner_person_id);
        }
        if (edition_type) {
            sql += ' AND t.edition_type = ?';
            params.push(edition_type);
        }
        if (status) {
            sql += ' AND t.status = ?';
            params.push(status);
        }
        // Get total count
        const countSql = sql.replace(/SELECT .+ FROM/, 'SELECT COUNT(*) as total FROM');
        const countResult = db.prepare(countSql).get(...params);
        const total = countResult.total;
        // Add pagination
        sql += ' ORDER BY t.created_at DESC LIMIT ? OFFSET ?';
        params.push(limit, offset);
        const tokens = db.prepare(sql).all(...params);
        return reply.send({
            ok: true,
            data: tokens,
            pagination: {
                total,
                limit,
                offset,
                has_more: offset + tokens.length < total
            }
        });
    });
};
export default tokensRoutes;
