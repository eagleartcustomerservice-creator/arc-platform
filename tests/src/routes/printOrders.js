import { executeMutation, getMutationContext } from '../services/mutationGate.js';
import { createPrintOrderSchema } from '../schemas/index.js';
const printOrdersRoutes = async (fastify) => {
    // POST /ops/print-orders - Create a new print order
    fastify.post('/ops/print-orders', async (request, reply) => {
        const ctx = getMutationContext(request, reply);
        return executeMutation(ctx, {
            requiredScopes: ['print:create', 'admin'],
            schema: createPrintOrderSchema,
            objectType: 'print_order'
        }, async (validatedData) => {
            const db = ctx.db;
            const now = new Date().toISOString();
            // Validate that either token_id or master_id is provided
            if (!validatedData.token_id && !validatedData.master_id) {
                throw new Error('Either token_id or master_id must be provided');
            }
            // Verify token or master asset exists
            if (validatedData.token_id) {
                const token = db.prepare('SELECT * FROM tokens WHERE token_id = ?')
                    .get(validatedData.token_id);
                if (!token) {
                    throw new Error(`Token '${validatedData.token_id}' not found`);
                }
                if (token.status !== 'sold' && token.status !== 'minted') {
                    throw new Error(`Token must be sold or minted to create print order (current status: ${token.status})`);
                }
            }
            if (validatedData.master_id) {
                const asset = db.prepare('SELECT * FROM master_assets WHERE master_id = ?')
                    .get(validatedData.master_id);
                if (!asset) {
                    throw new Error(`Master asset '${validatedData.master_id}' not found`);
                }
                if (!asset.is_certified) {
                    throw new Error('Master asset must be certified to create print order');
                }
            }
            // Verify requester exists
            const requester = db.prepare('SELECT * FROM people WHERE person_id = ?')
                .get(validatedData.requester_person_id);
            if (!requester) {
                throw new Error(`Person '${validatedData.requester_person_id}' not found`);
            }
            // Calculate simulated costs (foundation only - real pricing comes later)
            const cost = calculatePrintCost(validatedData.print_size, validatedData.paper_type, validatedData.quantity);
            const orderData = {
                order_id: validatedData.order_id,
                token_id: validatedData.token_id || null,
                master_id: validatedData.master_id || null,
                requester_person_id: validatedData.requester_person_id,
                quantity: validatedData.quantity || 1,
                print_size: validatedData.print_size,
                paper_type: validatedData.paper_type,
                finish: validatedData.finish || 'matte',
                status: 'pending',
                cost_usd: cost.total,
                margin_usd: cost.margin,
                fulfillment_node: 'STUB_FULFILLMENT_NODE', // Placeholder for future print network
                created_at: now,
                updated_at: now
            };
            // Insert print order
            const stmt = db.prepare(`
          INSERT INTO print_orders (
            order_id, token_id, master_id, requester_person_id, quantity,
            print_size, paper_type, finish, status, cost_usd, margin_usd,
            fulfillment_node, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
            stmt.run(orderData.order_id, orderData.token_id, orderData.master_id, orderData.requester_person_id, orderData.quantity, orderData.print_size, orderData.paper_type, orderData.finish, orderData.status, orderData.cost_usd, orderData.margin_usd, orderData.fulfillment_node, orderData.created_at, orderData.updated_at);
            ctx.logger.info({
                order_id: orderData.order_id,
                requester: orderData.requester_person_id,
                print_size: orderData.print_size,
                quantity: orderData.quantity
            }, 'Print order created');
            return {
                objectId: orderData.order_id,
                action: 'create',
                afterSnapshot: orderData
            };
        });
    });
    // GET /ops/print-orders/:order_id - Get a single print order
    fastify.get('/ops/print-orders/:order_id', async (request, reply) => {
        const { order_id } = request.params;
        const db = fastify.db;
        const order = db.prepare(`
      SELECT 
        po.*,
        req.full_name as requester_name,
        t.edition_type,
        t.edition_number,
        ma.title as asset_title
      FROM print_orders po
      LEFT JOIN people req ON po.requester_person_id = req.person_id
      LEFT JOIN tokens t ON po.token_id = t.token_id
      LEFT JOIN master_assets ma ON COALESCE(t.master_id, po.master_id) = ma.master_id
      WHERE po.order_id = ?
    `).get(order_id);
        if (!order) {
            return reply.code(404).send({
                ok: false,
                error: 'NOT_FOUND',
                reason: `Print order '${order_id}' not found`
            });
        }
        return reply.send({
            ok: true,
            data: order
        });
    });
    // GET /ops/print-orders - List print orders with pagination
    fastify.get('/ops/print-orders', async (request, reply) => {
        const query = request.query;
        const db = fastify.db;
        const limit = Math.min(parseInt(query.limit) || 50, 100);
        const offset = parseInt(query.offset) || 0;
        const requester_person_id = query.requester_person_id;
        const status = query.status;
        let sql = `
      SELECT 
        po.*,
        req.full_name as requester_name,
        ma.title as asset_title
      FROM print_orders po
      LEFT JOIN people req ON po.requester_person_id = req.person_id
      LEFT JOIN tokens t ON po.token_id = t.token_id
      LEFT JOIN master_assets ma ON COALESCE(t.master_id, po.master_id) = ma.master_id
      WHERE 1=1
    `;
        const params = [];
        if (requester_person_id) {
            sql += ' AND po.requester_person_id = ?';
            params.push(requester_person_id);
        }
        if (status) {
            sql += ' AND po.status = ?';
            params.push(status);
        }
        // Get total count
        const countSql = sql.replace(/SELECT .+ FROM/, 'SELECT COUNT(*) as total FROM');
        const countResult = db.prepare(countSql).get(...params);
        const total = countResult.total;
        // Add pagination
        sql += ' ORDER BY po.created_at DESC LIMIT ? OFFSET ?';
        params.push(limit, offset);
        const orders = db.prepare(sql).all(...params);
        return reply.send({
            ok: true,
            data: orders,
            pagination: {
                total,
                limit,
                offset,
                has_more: offset + orders.length < total
            }
        });
    });
};
/**
 * Calculate simulated print costs (foundation only)
 * Real pricing will integrate with the Global Print Fulfillment Network
 */
function calculatePrintCost(printSize, paperType, quantity) {
    // Parse size (e.g., "16x20" -> 16*20 = 320 square inches)
    const [width, height] = printSize.split('x').map(n => parseInt(n));
    const squareInches = width * height;
    // Base rates per square inch
    const paperRates = {
        'fine_art_matte': 0.15,
        'metallic': 0.20,
        'canvas': 0.25,
        'archival_glossy': 0.18,
        'baryta': 0.22
    };
    const baseRate = paperRates[paperType] || 0.15;
    const baseCost = squareInches * baseRate * quantity;
    // Add margin (30%)
    const margin = baseCost * 0.30;
    const total = baseCost + margin;
    return {
        total: Math.round(total * 100) / 100,
        margin: Math.round(margin * 100) / 100
    };
}
export default printOrdersRoutes;
