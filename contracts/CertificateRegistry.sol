// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";

/**
 * @title CertificateRegistry
 * @dev On-chain registry for ARC Optical Precision Certificates
 *
 * Features:
 * - Immutable certificate anchoring with SHA-256 hash
 * - On-chain revocation with reason tracking
 * - Role-based access control (ISSUER_ROLE, REVOKER_ROLE)
 * - Public verification endpoint
 * - Event emission for off-chain indexing
 *
 * Certificate Lifecycle:
 * 1. Issue: ISSUER anchors certificate hash on-chain
 * 2. Verify: Anyone can verify certificate validity
 * 3. Revoke: REVOKER can revoke with reason (immutable)
 */
contract CertificateRegistry is AccessControl, Pausable {
    bytes32 public constant ISSUER_ROLE = keccak256("ISSUER_ROLE");
    bytes32 public constant REVOKER_ROLE = keccak256("REVOKER_ROLE");

    struct CertificateRecord {
        bytes32 certificateHash;        // SHA-256 hash of certificate PDF
        bytes32 masterAssetDigest;      // Digest of master asset fingerprint
        uint8 precisionLevel;           // 1=Basic, 2=Standard, 3=Professional, 4=Gallery, 5=Museum
        uint256 issuedAt;               // Block timestamp of issuance
        address issuedBy;               // Address that issued the certificate
        bool revoked;                   // Revocation status
        uint256 revokedAt;              // Block timestamp of revocation (0 if not revoked)
        address revokedBy;              // Address that revoked (address(0) if not revoked)
        string revocationReason;        // Human-readable revocation reason
    }

    // Mapping: certificate hash => certificate record
    mapping(bytes32 => CertificateRecord) private certificates;

    // Mapping: master asset digest => latest certificate hash
    mapping(bytes32 => bytes32) public latestCertificate;

    // Total certificates issued
    uint256 public totalCertificatesIssued;

    // Total certificates revoked
    uint256 public totalCertificatesRevoked;

    // Events
    event CertificateAnchored(
        bytes32 indexed certificateHash,
        bytes32 indexed masterAssetDigest,
        uint8 precisionLevel,
        uint256 issuedAt,
        address indexed issuedBy
    );

    event CertificateRevoked(
        bytes32 indexed certificateHash,
        uint256 revokedAt,
        address indexed revokedBy,
        string reason
    );

    /**
     * @dev Constructor - grants DEFAULT_ADMIN_ROLE to deployer
     */
    constructor() {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ISSUER_ROLE, msg.sender);
        _grantRole(REVOKER_ROLE, msg.sender);
    }

    /**
     * @dev Anchor a certificate on-chain
     * @param _certificateHash SHA-256 hash of the certificate PDF
     * @param _masterAssetDigest Digest of the master asset fingerprint
     * @param _precisionLevel Optical precision level (1-5)
     */
    function anchorCertificate(
        bytes32 _certificateHash,
        bytes32 _masterAssetDigest,
        uint8 _precisionLevel
    ) external onlyRole(ISSUER_ROLE) whenNotPaused {
        require(_certificateHash != bytes32(0), "CertificateRegistry: invalid certificate hash");
        require(_masterAssetDigest != bytes32(0), "CertificateRegistry: invalid master asset digest");
        require(_precisionLevel >= 1 && _precisionLevel <= 5, "CertificateRegistry: invalid precision level");
        require(certificates[_certificateHash].issuedAt == 0, "CertificateRegistry: certificate already anchored");

        CertificateRecord storage cert = certificates[_certificateHash];
        cert.certificateHash = _certificateHash;
        cert.masterAssetDigest = _masterAssetDigest;
        cert.precisionLevel = _precisionLevel;
        cert.issuedAt = block.timestamp;
        cert.issuedBy = msg.sender;
        cert.revoked = false;
        cert.revokedAt = 0;
        cert.revokedBy = address(0);
        cert.revocationReason = "";

        // Update latest certificate for this master asset
        latestCertificate[_masterAssetDigest] = _certificateHash;

        totalCertificatesIssued++;

        emit CertificateAnchored(
            _certificateHash,
            _masterAssetDigest,
            _precisionLevel,
            block.timestamp,
            msg.sender
        );
    }

    /**
     * @dev Revoke a certificate
     * @param _certificateHash Certificate hash to revoke
     * @param _reason Human-readable revocation reason
     */
    function revokeCertificate(
        bytes32 _certificateHash,
        string calldata _reason
    ) external onlyRole(REVOKER_ROLE) whenNotPaused {
        CertificateRecord storage cert = certificates[_certificateHash];

        require(cert.issuedAt != 0, "CertificateRegistry: certificate not found");
        require(!cert.revoked, "CertificateRegistry: certificate already revoked");
        require(bytes(_reason).length > 0, "CertificateRegistry: revocation reason required");

        cert.revoked = true;
        cert.revokedAt = block.timestamp;
        cert.revokedBy = msg.sender;
        cert.revocationReason = _reason;

        totalCertificatesRevoked++;

        emit CertificateRevoked(
            _certificateHash,
            block.timestamp,
            msg.sender,
            _reason
        );
    }

    /**
     * @dev Verify a certificate's validity
     * @param _certificateHash Certificate hash to verify
     * @return isValid Whether the certificate is valid (issued and not revoked)
     * @return cert The full certificate record
     */
    function verifyCertificate(bytes32 _certificateHash)
        external
        view
        returns (bool isValid, CertificateRecord memory cert)
    {
        cert = certificates[_certificateHash];

        // Certificate is valid if it was issued and has not been revoked
        isValid = (cert.issuedAt != 0) && (!cert.revoked);

        return (isValid, cert);
    }

    /**
     * @dev Get certificate record by hash
     * @param _certificateHash Certificate hash to query
     * @return Certificate record
     */
    function getCertificate(bytes32 _certificateHash)
        external
        view
        returns (CertificateRecord memory)
    {
        return certificates[_certificateHash];
    }

    /**
     * @dev Get latest certificate for a master asset
     * @param _masterAssetDigest Master asset digest to query
     * @return certificateHash The certificate hash
     * @return cert The certificate record
     */
    function getLatestCertificate(bytes32 _masterAssetDigest)
        external
        view
        returns (bytes32 certificateHash, CertificateRecord memory cert)
    {
        certificateHash = latestCertificate[_masterAssetDigest];
        cert = certificates[certificateHash];
        return (certificateHash, cert);
    }

    /**
     * @dev Check if a certificate exists
     * @param _certificateHash Certificate hash to check
     * @return exists Whether the certificate exists
     */
    function certificateExists(bytes32 _certificateHash)
        external
        view
        returns (bool exists)
    {
        return certificates[_certificateHash].issuedAt != 0;
    }

    /**
     * @dev Check if a certificate is revoked
     * @param _certificateHash Certificate hash to check
     * @return revoked Whether the certificate is revoked
     */
    function isRevoked(bytes32 _certificateHash)
        external
        view
        returns (bool revoked)
    {
        return certificates[_certificateHash].revoked;
    }

    /**
     * @dev Pause the contract (emergency stop)
     */
    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    /**
     * @dev Unpause the contract
     */
    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    /**
     * @dev Get contract statistics
     * @return totalIssued Total certificates issued
     * @return totalRevoked Total certificates revoked
     * @return totalValid Total valid (not revoked) certificates
     */
    function getStats()
        external
        view
        returns (uint256 totalIssued, uint256 totalRevoked, uint256 totalValid)
    {
        totalIssued = totalCertificatesIssued;
        totalRevoked = totalCertificatesRevoked;
        totalValid = totalIssued - totalRevoked;
        return (totalIssued, totalRevoked, totalValid);
    }
}
