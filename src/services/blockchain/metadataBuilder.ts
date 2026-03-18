import type { NFTMetadata } from './types.js';

/**
 * MetadataBuilder
 *
 * Builds OpenSea-compatible NFT metadata JSON from token data
 */

export class MetadataBuilder {
  private db: any;

  constructor(db: any) {
    this.db = db;
  }

  /**
   * Build NFT metadata for a token
   * Returns null if token not found
   */
  buildMetadata(tokenId: string): NFTMetadata | null {
    // Get token with master asset and creator info
    const token: any = this.db
      .prepare(
        `
      SELECT
        t.*,
        ma.title,
        ma.description,
        ma.is_certified,
        ma.certification_id,
        ma.creator_person_id,
        p.full_name as creator_name
      FROM tokens t
      JOIN master_assets ma ON t.master_id = ma.master_id
      LEFT JOIN people p ON ma.creator_person_id = p.person_id
      WHERE t.token_id = ?
    `,
      )
      .get(tokenId);

    if (!token) {
      return null;
    }

    // Get certification details if available
    let certificationLevel = null;
    if (token.is_certified && token.certification_id) {
      const cert: any = this.db
        .prepare(
          `
        SELECT precision_level, fidelity_score
        FROM optical_certifications
        WHERE certificate_number = ?
      `,
        )
        .get(token.certification_id);

      if (cert) {
        certificationLevel = cert.precision_level;
      }
    }

    // Build edition name
    const editionName = this.buildEditionName(token);

    // Build description
    const description = this.buildDescription(token);

    // Build attributes
    const attributes = this.buildAttributes(token, certificationLevel);

    // Build metadata
    const metadata: NFTMetadata = {
      name: editionName,
      description,
      image: this.buildImageUri(token),
      external_url: `https://efa-arc.com/tokens/${token.token_id}`,
      attributes,
      properties: {
        master_id: token.master_id,
        token_id: token.token_id,
        certification_id: token.certification_id || undefined,
      },
    };

    return metadata;
  }

  private buildEditionName(token: any): string {
    const title = token.title || 'Untitled';
    const tier = token.tier || 'Digital Edition';

    if (token.edition_type === 'open') {
      return `${title} - ${tier}`;
    } else if (token.edition_type === 'limited' && token.edition_number && token.edition_size) {
      return `${title} - ${tier} #${token.edition_number}/${token.edition_size}`;
    } else if (token.edition_type === 'master') {
      return `${title} - ${tier} Master Edition`;
    }

    return `${title} - ${tier}`;
  }

  private buildDescription(token: any): string {
    const creator = token.creator_name || 'Unknown Artist';
    const title = token.title || 'Untitled';
    const desc = token.description ? `\n\n${token.description}` : '';
    const certified = token.is_certified ? `\n\nEFA Certified optical precision.` : '';

    return `High-resolution digital edition of ${title} by ${creator}.${certified}${desc}`;
  }

  private buildAttributes(
    token: any,
    certificationLevel: number | null,
  ): Array<{ trait_type: string; value: string | number }> {
    const attributes = [];

    // Artist
    if (token.creator_name) {
      attributes.push({
        trait_type: 'Artist',
        value: token.creator_name,
      });
    }

    // Edition Type
    const editionTypeMap: Record<string, string> = {
      open: 'Open Edition Digital',
      limited: 'Limited Edition Digital',
      master: 'Master Edition Digital',
    };

    attributes.push({
      trait_type: 'Edition Type',
      value: editionTypeMap[token.edition_type] || token.edition_type,
    });

    // Tier
    if (token.tier) {
      attributes.push({
        trait_type: 'Tier',
        value: token.tier,
      });
    }

    // Edition Size (for limited editions)
    if (token.edition_type === 'limited' && token.edition_size) {
      attributes.push({
        trait_type: 'Edition Size',
        value: token.edition_size,
      });

      if (token.edition_number) {
        attributes.push({
          trait_type: 'Edition Number',
          value: token.edition_number,
        });
      }
    }

    // Certification
    if (token.is_certified) {
      attributes.push({
        trait_type: 'EFA Certified',
        value: 'Yes',
      });

      if (certificationLevel) {
        const levelNames = ['', 'Basic', 'Standard', 'Professional', 'Gallery', 'Museum'];
        attributes.push({
          trait_type: 'Certification Level',
          value: `${certificationLevel} - ${levelNames[certificationLevel] || 'Unknown'}`,
        });
      }
    }

    // Rights Tier
    if (token.rights_tier) {
      attributes.push({
        trait_type: 'Rights',
        value: token.rights_tier,
      });
    }

    return attributes;
  }

  private buildImageUri(token: any): string {
    // Priority 1: IPFS CID from media_objects (pinned master image)
    const mediaRecord: any = this.db
      .prepare(
        `
      SELECT ipfs_cid, cdn_url, storage_path
      FROM media_objects
      WHERE master_id = ?
        AND media_type = 'image'
        AND role IN ('master', 'primary', 'archive')
      ORDER BY
        CASE WHEN ipfs_cid IS NOT NULL THEN 0 ELSE 1 END,
        created_at DESC
      LIMIT 1
    `,
      )
      .get(token.master_id);

    if (mediaRecord?.ipfs_cid) {
      // Use IPFS gateway — immutable, verifiable on-chain
      const gateway = process.env.IPFS_GATEWAY_URL || 'https://ipfs.io/ipfs';
      return `${gateway}/${mediaRecord.ipfs_cid}`;
    }

    if (mediaRecord?.cdn_url) {
      // Fallback: CDN-hosted URL (mutable but fast)
      return mediaRecord.cdn_url;
    }

    // Final fallback: platform URL (should be replaced before mainnet mint)
    const baseUrl = process.env.ARC_PUBLIC_URL || 'https://efa-arc.com';
    return `${baseUrl}/api/media/${token.master_id}/image`;
  }
}

export default MetadataBuilder;
