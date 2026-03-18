import type { WebhookDispatcher } from './webhookDispatcher.js';

export class WebhookEventEmitter {
  private dispatcher: WebhookDispatcher;
  private logger: any;

  constructor(dispatcher: WebhookDispatcher, logger?: any) {
    this.dispatcher = dispatcher;
    this.logger = logger || console;
  }

  async emit(eventType: string, payload: Record<string, unknown>): Promise<void> {
    try {
      const results = await this.dispatcher.dispatch(eventType, {
        ...payload,
        event: eventType,
        timestamp: new Date().toISOString(),
      });
      this.logger.info?.({ event: eventType, deliveries: results.length }, 'Webhook event emitted');
    } catch (err: any) {
      this.logger.error?.({ event: eventType, error: err.message }, 'Webhook emission failed');
    }
  }

  async emitArtworkCreated(artworkId: string, artistId: string, title: string): Promise<void> {
    await this.emit('artwork.created', { artwork_id: artworkId, artist_id: artistId, title });
  }

  async emitArtworkUpdated(artworkId: string, changes: Record<string, unknown>): Promise<void> {
    await this.emit('artwork.updated', { artwork_id: artworkId, changes });
  }

  async emitOrderCompleted(orderId: string, buyerId: string, amountCents: number): Promise<void> {
    await this.emit('order.completed', { order_id: orderId, buyer_id: buyerId, amount_cents: amountCents });
  }

  async emitOrderCreated(orderId: string, buyerId: string): Promise<void> {
    await this.emit('order.created', { order_id: orderId, buyer_id: buyerId });
  }

  async emitLicenseCreated(licenseId: string, orgId: string, dealId?: string): Promise<void> {
    await this.emit('license.created', { license_id: licenseId, org_id: orgId, deal_id: dealId });
  }

  async emitLicenseExpired(licenseId: string, orgId: string): Promise<void> {
    await this.emit('license.expired', { license_id: licenseId, org_id: orgId });
  }

  async emitNftMinted(tokenId: string, artworkId: string, ownerAddress: string): Promise<void> {
    await this.emit('nft.minted', { token_id: tokenId, artwork_id: artworkId, owner_address: ownerAddress });
  }
}
