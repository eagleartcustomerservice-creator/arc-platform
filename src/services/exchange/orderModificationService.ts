import { randomUUID } from 'crypto';

export class OrderModificationService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  modifyPrice(orderId: string, personId: string, newPrice: number): { success: boolean; reason: string; order: any | null } {
    const order = this.db.prepare('SELECT * FROM share_orders WHERE order_id = ? AND person_id = ?').get(orderId, personId) as any;
    if (!order) return { success: false, reason: 'Order not found or not owned by this person', order: null };
    if (order.order_status !== 'open' && order.order_status !== 'partially_filled') {
      return { success: false, reason: `Cannot modify order in ${order.order_status} status`, order: null };
    }
    if (newPrice <= 0) return { success: false, reason: 'Price must be positive', order: null };

    const now = new Date().toISOString();
    const oldPrice = order.price_per_share_usd;

    this.db.prepare('UPDATE share_orders SET price_per_share_usd = ?, updated_at = ? WHERE order_id = ?').run(newPrice, now, orderId);

    // Log modification
    this.db.prepare(`
      INSERT INTO exchange_order_modifications (modification_id, order_id, person_id, field_changed, old_value, new_value, created_at)
      VALUES (?, ?, ?, 'price', ?, ?, ?)
    `).run(randomUUID(), orderId, personId, String(oldPrice), String(newPrice), now);

    this.logger.info?.({ order_id: orderId, old_price: oldPrice, new_price: newPrice }, 'Order price modified');
    return { success: true, reason: 'Price updated', order: this.db.prepare('SELECT * FROM share_orders WHERE order_id = ?').get(orderId) };
  }

  modifyQuantity(orderId: string, personId: string, newQuantity: number): { success: boolean; reason: string; order: any | null } {
    const order = this.db.prepare('SELECT * FROM share_orders WHERE order_id = ? AND person_id = ?').get(orderId, personId) as any;
    if (!order) return { success: false, reason: 'Order not found', order: null };
    if (order.order_status !== 'open' && order.order_status !== 'partially_filled') {
      return { success: false, reason: `Cannot modify order in ${order.order_status} status`, order: null };
    }

    // Can only reduce, not increase
    if (newQuantity >= order.shares_quantity) {
      return { success: false, reason: 'Can only reduce quantity, not increase', order: null };
    }
    if (newQuantity <= order.shares_filled) {
      return { success: false, reason: 'New quantity must be greater than shares already filled', order: null };
    }

    const now = new Date().toISOString();
    const oldQty = order.shares_quantity;
    const newRemaining = newQuantity - order.shares_filled;

    this.db.prepare('UPDATE share_orders SET shares_quantity = ?, shares_remaining = ?, updated_at = ? WHERE order_id = ?')
      .run(newQuantity, newRemaining, now, orderId);

    this.db.prepare(`
      INSERT INTO exchange_order_modifications (modification_id, order_id, person_id, field_changed, old_value, new_value, created_at)
      VALUES (?, ?, ?, 'quantity', ?, ?, ?)
    `).run(randomUUID(), orderId, personId, String(oldQty), String(newQuantity), now);

    this.logger.info?.({ order_id: orderId, old_qty: oldQty, new_qty: newQuantity }, 'Order quantity modified');
    return { success: true, reason: 'Quantity reduced', order: this.db.prepare('SELECT * FROM share_orders WHERE order_id = ?').get(orderId) };
  }

  getModificationHistory(orderId: string): any[] {
    return this.db.prepare('SELECT * FROM exchange_order_modifications WHERE order_id = ? ORDER BY created_at').all(orderId);
  }
}
