import type { ArtworkRegistry } from './artworkRegistry.js';
import type { AuthorshipService } from '../ave/authorshipService.js';
import type { ProvenanceLedger } from '../ave/provenanceLedger.js';

export interface VerificationResult {
  artworkId: string;
  status: 'verified' | 'unregistered' | 'certificate_invalid' | 'revoked';
  certificateValid: boolean;
  ownershipChainLength: number;
  registrationStatus: string | null;
}

export class RegistryVerification {
  private registry: ArtworkRegistry;
  private authorship: AuthorshipService;
  private ledger: ProvenanceLedger;
  private logger: any;

  constructor(registry: ArtworkRegistry, authorship: AuthorshipService, ledger: ProvenanceLedger, logger?: any) {
    this.registry = registry;
    this.authorship = authorship;
    this.ledger = ledger;
    this.logger = logger || console;
  }

  verifyArtwork(artworkId: string): VerificationResult {
    // 1. Check registry
    const entry = this.registry.lookupByArtworkId(artworkId);
    if (!entry) {
      return { artworkId, status: 'unregistered', certificateValid: false, ownershipChainLength: 0, registrationStatus: null };
    }

    if (entry.registration_status === 'revoked') {
      return { artworkId, status: 'revoked', certificateValid: false, ownershipChainLength: 0, registrationStatus: 'revoked' };
    }

    // 2. Check certificate
    let certValid = false;
    if (entry.certificate_id) {
      const verification = this.authorship.verifySignature(entry.certificate_id);
      certValid = verification.valid;
    }

    // 3. Check provenance chain
    const chain = this.ledger.getOwnershipChain(artworkId);

    // 4. Log verification event
    this.ledger.logEvent(artworkId, 'verification', undefined, undefined, { verified_by: 'system' });

    const status = certValid ? 'verified' : 'certificate_invalid';

    this.logger.info?.({ artwork_id: artworkId, status, cert_valid: certValid, chain_length: chain.length }, 'Artwork verification completed');

    return {
      artworkId,
      status,
      certificateValid: certValid,
      ownershipChainLength: chain.length,
      registrationStatus: entry.registration_status,
    };
  }

  verifyByFingerprint(fingerprintHash: string): VerificationResult {
    const entry = this.registry.lookupByFingerprint(fingerprintHash);
    if (!entry) {
      return { artworkId: '', status: 'unregistered', certificateValid: false, ownershipChainLength: 0, registrationStatus: null };
    }
    return this.verifyArtwork(entry.artwork_id);
  }
}
