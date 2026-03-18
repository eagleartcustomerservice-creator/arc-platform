let expect;
let ethers;

describe('CertificateRegistry', function () {
  // Shared test state
  let registry, owner, issuer, revoker, other, ISSUER_ROLE, REVOKER_ROLE;

  before(async function () {
    this.timeout(60000); // Increase timeout for imports
    const chai = await import('chai');
    expect = chai.expect;

    const { network } = await import('hardhat');
    const connection = await network.connect();
    ethers = connection.ethers;
  });

  beforeEach(async function () {
    [owner, issuer, revoker, other] = await ethers.getSigners();

    const CertificateRegistry = await ethers.getContractFactory('CertificateRegistry');
    registry = await CertificateRegistry.deploy();

    // Grant roles
    ISSUER_ROLE = await registry.ISSUER_ROLE();
    REVOKER_ROLE = await registry.REVOKER_ROLE();

    await registry.grantRole(ISSUER_ROLE, issuer.address);
    await registry.grantRole(REVOKER_ROLE, revoker.address);
  });

  // Helper function to create certificate hash
  function createCertificateHash(data) {
    return ethers.keccak256(ethers.toUtf8Bytes(data));
  }

  describe('Deployment', function () {
    it('should grant DEFAULT_ADMIN_ROLE to deployer', async function () {
      // Using shared beforeEach state: registry, owner
      const DEFAULT_ADMIN_ROLE = await registry.DEFAULT_ADMIN_ROLE();
      expect(await registry.hasRole(DEFAULT_ADMIN_ROLE, owner.address)).to.be.true;
    });

    it('should initialize with zero certificates', async function () {
      // Using shared beforeEach state: registry
      expect(await registry.totalCertificatesIssued()).to.equal(0);
      expect(await registry.totalCertificatesRevoked()).to.equal(0);
    });
  });

  describe('Certificate Anchoring', function () {
    it('should allow ISSUER_ROLE to anchor a certificate', async function () {
      // Using shared beforeEach state: registry, issuer

      const certHash = createCertificateHash('certificate-001');
      const masterAssetDigest = createCertificateHash('master-asset-001');
      const precisionLevel = 5; // Museum

      await expect(
        registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, precisionLevel),
      )
        .to.emit(registry, 'CertificateAnchored');

      expect(await registry.totalCertificatesIssued()).to.equal(1);
    });

    it('should store certificate details correctly', async function () {
      // Using shared beforeEach state: registry, issuer

      const certHash = createCertificateHash('certificate-002');
      const masterAssetDigest = createCertificateHash('master-asset-002');
      const precisionLevel = 4; // Gallery

      await registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, precisionLevel);

      const cert = await registry.getCertificate(certHash);

      expect(cert.certificateHash).to.equal(certHash);
      expect(cert.masterAssetDigest).to.equal(masterAssetDigest);
      expect(cert.precisionLevel).to.equal(precisionLevel);
      expect(cert.issuedBy).to.equal(issuer.address);
      expect(cert.revoked).to.be.false;
      expect(cert.revokedAt).to.equal(0);
    });

    it('should update latest certificate for master asset', async function () {
      // Using shared beforeEach state: registry, issuer

      const masterAssetDigest = createCertificateHash('master-asset-003');
      const certHash1 = createCertificateHash('certificate-003a');
      const certHash2 = createCertificateHash('certificate-003b');

      // Anchor first certificate
      await registry.connect(issuer).anchorCertificate(certHash1, masterAssetDigest, 3);
      expect(await registry.latestCertificate(masterAssetDigest)).to.equal(certHash1);

      // Anchor second certificate (should update latest)
      await registry.connect(issuer).anchorCertificate(certHash2, masterAssetDigest, 4);
      expect(await registry.latestCertificate(masterAssetDigest)).to.equal(certHash2);
    });

    it('should reject anchoring without ISSUER_ROLE', async function () {
      // Using shared beforeEach state: registry, other

      const certHash = createCertificateHash('certificate-004');
      const masterAssetDigest = createCertificateHash('master-asset-004');

      await expect(
        registry.connect(other).anchorCertificate(certHash, masterAssetDigest, 3),
      ).to.be.revert(ethers);
    });

    it('should reject invalid precision levels', async function () {
      // Using shared beforeEach state: registry, issuer

      const certHash = createCertificateHash('certificate-005');
      const masterAssetDigest = createCertificateHash('master-asset-005');

      await expect(
        registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, 0),
      ).to.be.revertedWith('CertificateRegistry: invalid precision level');

      await expect(
        registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, 6),
      ).to.be.revertedWith('CertificateRegistry: invalid precision level');
    });

    it('should reject zero hashes', async function () {
      // Using shared beforeEach state: registry, issuer

      const certHash = createCertificateHash('certificate-006');
      const masterAssetDigest = createCertificateHash('master-asset-006');
      const zeroHash = ethers.ZeroHash;

      await expect(
        registry.connect(issuer).anchorCertificate(zeroHash, masterAssetDigest, 3),
      ).to.be.revertedWith('CertificateRegistry: invalid certificate hash');

      await expect(
        registry.connect(issuer).anchorCertificate(certHash, zeroHash, 3),
      ).to.be.revertedWith('CertificateRegistry: invalid master asset digest');
    });
  });

  describe('Certificate Verification', function () {
    it('should return valid for issued certificate', async function () {
      // Using shared beforeEach state: registry, issuer

      const certHash = createCertificateHash('certificate-007');
      const masterAssetDigest = createCertificateHash('master-asset-007');

      await registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, 5);

      const [isValid, cert] = await registry.verifyCertificate(certHash);

      expect(isValid).to.be.true;
      expect(cert.certificateHash).to.equal(certHash);
      expect(cert.revoked).to.be.false;
    });

    it('should return invalid for non-existent certificate', async function () {
      // Using shared beforeEach state: registry

      const nonExistentHash = createCertificateHash('non-existent');
      const [isValid] = await registry.verifyCertificate(nonExistentHash);

      expect(isValid).to.be.false;
    });

    it('should return invalid for revoked certificate', async function () {
      // Using shared beforeEach state: registry, issuer, revoker

      const certHash = createCertificateHash('certificate-008');
      const masterAssetDigest = createCertificateHash('master-asset-008');

      // Anchor and revoke
      await registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, 3);
      await registry.connect(revoker).revokeCertificate(certHash, 'Quality issue detected');

      const [isValid, cert] = await registry.verifyCertificate(certHash);

      expect(isValid).to.be.false;
      expect(cert.revoked).to.be.true;
    });

    it('should allow public verification (no auth required)', async function () {
      // Using shared beforeEach state: registry, issuer, other

      const certHash = createCertificateHash('certificate-009');
      const masterAssetDigest = createCertificateHash('master-asset-009');

      await registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, 4);

      // Verify from non-privileged account
      const [isValid] = await registry.connect(other).verifyCertificate(certHash);
      expect(isValid).to.be.true;
    });
  });

  describe('Certificate Revocation', function () {
    it('should allow REVOKER_ROLE to revoke a certificate', async function () {
      // Using shared beforeEach state: registry, issuer, revoker

      const certHash = createCertificateHash('certificate-010');
      const masterAssetDigest = createCertificateHash('master-asset-010');
      const reason = 'Master asset destroyed';

      await registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, 3);

      await expect(registry.connect(revoker).revokeCertificate(certHash, reason))
        .to.emit(registry, 'CertificateRevoked');

      expect(await registry.totalCertificatesRevoked()).to.equal(1);
    });

    it('should store revocation details correctly', async function () {
      // Using shared beforeEach state: registry, issuer, revoker

      const certHash = createCertificateHash('certificate-011');
      const masterAssetDigest = createCertificateHash('master-asset-011');
      const reason = 'Authentication failed';

      await registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, 2);
      await registry.connect(revoker).revokeCertificate(certHash, reason);

      const cert = await registry.getCertificate(certHash);

      expect(cert.revoked).to.be.true;
      expect(cert.revokedBy).to.equal(revoker.address);
      expect(cert.revocationReason).to.equal(reason);
      expect(cert.revokedAt).to.be.gt(0);
    });

    it('should reject revocation without REVOKER_ROLE', async function () {
      // Using shared beforeEach state: registry, issuer, other

      const certHash = createCertificateHash('certificate-012');
      const masterAssetDigest = createCertificateHash('master-asset-012');

      await registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, 3);

      await expect(
        registry.connect(other).revokeCertificate(certHash, 'Unauthorized revocation'),
      ).to.be.revert(ethers);
    });

    it('should reject revocation of non-existent certificate', async function () {
      // Using shared beforeEach state: registry, revoker

      const nonExistentHash = createCertificateHash('non-existent-cert');

      await expect(
        registry.connect(revoker).revokeCertificate(nonExistentHash, 'Invalid'),
      ).to.be.revertedWith('CertificateRegistry: certificate not found');
    });

    it('should reject double revocation', async function () {
      // Using shared beforeEach state: registry, issuer, revoker

      const certHash = createCertificateHash('certificate-013');
      const masterAssetDigest = createCertificateHash('master-asset-013');

      await registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, 3);
      await registry.connect(revoker).revokeCertificate(certHash, 'First revocation');

      await expect(
        registry.connect(revoker).revokeCertificate(certHash, 'Second revocation'),
      ).to.be.revertedWith('CertificateRegistry: certificate already revoked');
    });

    it('should reject empty revocation reason', async function () {
      // Using shared beforeEach state: registry, issuer, revoker

      const certHash = createCertificateHash('certificate-014');
      const masterAssetDigest = createCertificateHash('master-asset-014');

      await registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, 3);

      await expect(
        registry.connect(revoker).revokeCertificate(certHash, ''),
      ).to.be.revertedWith('CertificateRegistry: revocation reason required');
    });
  });

  describe('Latest Certificate Queries', function () {
    it('should return latest certificate for master asset', async function () {
      // Using shared beforeEach state: registry, issuer

      const masterAssetDigest = createCertificateHash('master-asset-015');
      const certHash = createCertificateHash('certificate-015');

      await registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, 4);

      const [latestHash, cert] = await registry.getLatestCertificate(masterAssetDigest);

      expect(latestHash).to.equal(certHash);
      expect(cert.certificateHash).to.equal(certHash);
      expect(cert.precisionLevel).to.equal(4);
    });
  });

  describe('Statistics', function () {
    it('should track total certificates issued and revoked', async function () {
      // Using shared beforeEach state: registry, issuer, revoker

      // Issue 3 certificates
      for (let i = 0; i < 3; i++) {
        const certHash = createCertificateHash(`certificate-stat-${i}`);
        const masterAssetDigest = createCertificateHash(`master-asset-stat-${i}`);
        await registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, 3);
      }

      expect(await registry.totalCertificatesIssued()).to.equal(3);

      // Revoke 1 certificate
      const certHash = createCertificateHash('certificate-stat-0');
      await registry.connect(revoker).revokeCertificate(certHash, 'Test revocation');

      expect(await registry.totalCertificatesRevoked()).to.equal(1);

      // Check stats
      const [totalIssued, totalRevoked, totalValid] = await registry.getStats();
      expect(totalIssued).to.equal(3);
      expect(totalRevoked).to.equal(1);
      expect(totalValid).to.equal(2);
    });
  });

  describe('Pause Functionality', function () {
    it('should allow admin to pause and unpause', async function () {
      // Using shared beforeEach state: registry, owner

      await registry.connect(owner).pause();
      expect(await registry.paused()).to.be.true;

      await registry.connect(owner).unpause();
      expect(await registry.paused()).to.be.false;
    });

    it('should prevent anchoring when paused', async function () {
      // Using shared beforeEach state: registry, owner, issuer

      await registry.connect(owner).pause();

      const certHash = createCertificateHash('certificate-paused');
      const masterAssetDigest = createCertificateHash('master-asset-paused');

      await expect(
        registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, 3),
      ).to.be.revertedWithCustomError(registry, 'EnforcedPause');
    });

    it('should prevent revocation when paused', async function () {
      // Using shared beforeEach state: registry, owner, issuer, revoker

      const certHash = createCertificateHash('certificate-pause-revoke');
      const masterAssetDigest = createCertificateHash('master-asset-pause-revoke');

      // Anchor while unpaused
      await registry.connect(issuer).anchorCertificate(certHash, masterAssetDigest, 3);

      // Pause
      await registry.connect(owner).pause();

      // Try to revoke (should fail)
      await expect(
        registry.connect(revoker).revokeCertificate(certHash, 'Paused revocation'),
      ).to.be.revertedWithCustomError(registry, 'EnforcedPause');
    });
  });
});
