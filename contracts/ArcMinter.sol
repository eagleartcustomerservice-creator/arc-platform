// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./ArcMasterworks.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title ArcMinter
 * @notice Controlled minting gateway for ArcMasterworks tokens
 * @dev Provides audit trail and operator access control for minting
 *
 * Purpose:
 * - Separates minting logic from core NFT contract
 * - Allows backend service to mint without direct contract ownership
 * - Emits audit events for all mint requests
 * - Can be upgraded/replaced without touching ArcMasterworks
 *
 * Security:
 * - Only OPERATOR_ROLE can call mint
 * - All mints are logged with operator address
 * - Backend service holds OPERATOR_ROLE key (hot wallet)
 * - Admin can rotate operators without contract upgrade
 */
contract ArcMinter is AccessControl {
    bytes32 public constant ADMIN_ROLE  = keccak256("ADMIN_ROLE");
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");

    ArcMasterworks public immutable masterworks;

    /**
     * @notice Emitted when mint is requested
     * @dev Provides audit trail of all minting operations
     */
    event MintRequested(
        address indexed operator,
        address indexed to,
        bytes32 indexed masterworkHash,
        bytes32 proofPolicyHash,
        string uri
    );

    /**
     * @notice Constructor
     * @param admin_ Admin address (receives all roles initially)
     * @param masterworks_ ArcMasterworks contract address
     */
    constructor(address admin_, ArcMasterworks masterworks_) {
        masterworks = masterworks_;
        _grantRole(DEFAULT_ADMIN_ROLE, admin_);
        _grantRole(ADMIN_ROLE, admin_);
        _grantRole(OPERATOR_ROLE, admin_);
    }

    /**
     * @notice Mint a new masterwork token
     * @dev Only callable by OPERATOR_ROLE (backend service)
     * @param to Recipient address
     * @param masterworkHash SHA-256 hash of canonical payload
     * @param proofPolicyHash Hash of proof policy version
     * @param uri IPFS/Arweave URI for token metadata
     * @param editionId Edition definition ID (0 if not an edition)
     * @param editionNo Edition number (0 if not an edition)
     * @param royaltyReceiver Token-specific royalty receiver (address(0) for default)
     * @param royaltyBps Token-specific royalty basis points (0 for default)
     * @return tokenId The newly minted token ID
     */
    function mint(
        address to,
        bytes32 masterworkHash,
        bytes32 proofPolicyHash,
        string calldata uri,
        uint256 editionId,
        uint32 editionNo,
        address royaltyReceiver,
        uint96 royaltyBps
    ) external onlyRole(OPERATOR_ROLE) returns (uint256 tokenId) {

        emit MintRequested(msg.sender, to, masterworkHash, proofPolicyHash, uri);

        tokenId = masterworks.mintMasterwork(
            to,
            masterworkHash,
            proofPolicyHash,
            uri,
            editionId,
            editionNo,
            royaltyReceiver,
            royaltyBps
        );
    }
}
