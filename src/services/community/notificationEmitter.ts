import type { NotificationService } from './notificationService.js';

export class NotificationEmitter {
  private notifications: NotificationService;

  constructor(notifications: NotificationService) {
    this.notifications = notifications;
  }

  onFollow(followerId: string, followingId: string, followerName?: string): void {
    this.notifications.create(
      followingId, 'follow',
      `${followerName || 'Someone'} started following you`,
      undefined, 'person', followerId, followerId,
    );
  }

  onReaction(actorId: string, targetOwnerId: string, targetType: string, targetId: string, reactionType: string, actorName?: string): void {
    if (actorId === targetOwnerId) return; // don't notify self
    this.notifications.create(
      targetOwnerId, 'reaction',
      `${actorName || 'Someone'} reacted ${reactionType} to your ${targetType}`,
      undefined, targetType, targetId, actorId,
    );
  }

  onMessage(senderId: string, recipientId: string, conversationId: string, senderName?: string): void {
    if (senderId === recipientId) return;
    this.notifications.create(
      recipientId, 'message',
      `${senderName || 'Someone'} sent you a message`,
      undefined, 'conversation', conversationId, senderId,
    );
  }

  onSale(sellerId: string, artworkTitle: string, buyerId: string, amount?: number): void {
    this.notifications.create(
      sellerId, 'sale',
      `Your artwork "${artworkTitle}" was sold${amount ? ` for $${(amount / 100).toFixed(2)}` : ''}`,
      undefined, 'person', buyerId, buyerId,
    );
  }

  onModeration(artistId: string, action: string, reason?: string): void {
    this.notifications.create(
      artistId, 'moderation',
      `Your upload was ${action}`,
      reason, undefined, undefined, undefined,
    );
  }

  onSystem(personId: string, title: string, body?: string): void {
    this.notifications.create(personId, 'system', title, body);
  }
}
