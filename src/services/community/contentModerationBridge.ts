/**
 * Bridges AVMS content moderation to community content.
 * Scans community uploads (gallery images, forum attachments) through
 * the same trust chain used for artwork uploads.
 */
export class ContentModerationBridge {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Check if content should be allowed based on AVMS scan results.
   * Returns the scan decision or 'approved' if no scan exists.
   */
  async checkContent(assetId: string): Promise<{ allowed: boolean; reason: string }> {
    const scan = this.db.prepare(
      `SELECT decision, decision_reason FROM avms_scan_results WHERE asset_id = ? ORDER BY created_at DESC LIMIT 1`,
    ).get(assetId) as any;

    if (!scan) return { allowed: true, reason: 'No scan on record — allowed by default' };
    if (scan.decision === 'approved') return { allowed: true, reason: 'Scan approved' };
    if (scan.decision === 'blocked') return { allowed: false, reason: scan.decision_reason || 'Content blocked by moderation' };
    if (scan.decision === 'pending_review') return { allowed: false, reason: 'Content pending moderator review' };

    return { allowed: true, reason: 'Unknown scan state — allowed' };
  }

  /**
   * Get trust badge data for a person (trust score + verification status).
   * Used to display trust indicators on marketplace listings and profiles.
   */
  getTrustBadges(personId: string): { trustScore: number; verified: boolean; badges: string[] } {
    // Check VGS trust
    const trust = this.db.prepare(
      `SELECT trust_score, status FROM vgs_artist_trust_scores WHERE artist_id = ? AND status != 'banned'`,
    ).get(personId) as any;

    // Check AVE verification
    const cert = this.db.prepare(
      `SELECT COUNT(*) as c FROM ave_authorship_certificates WHERE artist_id = ? AND status = 'active'`,
    ).get(personId) as any;

    // Check badges
    const badgeRows = this.db.prepare(`
      SELECT b.name FROM community_badge_awards ba
      JOIN community_badges b ON ba.badge_id = b.badge_id
      WHERE ba.person_id = ?
    `).all(personId) as any[];

    return {
      trustScore: trust?.trust_score ?? 100,
      verified: (cert?.c ?? 0) > 0,
      badges: badgeRows.map((r: any) => r.name),
    };
  }
}
