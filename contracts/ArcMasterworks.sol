// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/token/common/ERC2981.sol";

/**
 * @title ArcMasterworks
 * @notice ERC721 + ERC2981 NFT contract for EFA-ARC certified masterworks and editions
 * @dev Implements on-chain provenance anchoring and metadata freeze mechanism
 *
 * Key Features:
 * - One token = one masterwork OR one certified edition instance
 * - Stores masterwork hash (SHA-256 of canonical payload)
 * - Stores proof policy hash (ties to ARC proof policy version)
 * - Metadata freeze prevents URI changes after certification
 * - Edition support (limited runs with edition tracking)
 * - ERC2981 royalties for marketplace interoperability
 * - Role-based access control (ADMIN, MINTER)
 *
 * Security:
 * - Masterwork hash uniqueness enforced (prevents duplicate mints)
 * - Metadata freeze is permanent (cannot be reversed)
 * - Only MINTER_ROLE can mint tokens
 * - Only ADMIN_ROLE can modify royalties
 */
contract ArcMasterworks is ERC721URIStorage, ERC2981, AccessControl {
    bytes32 public constant ADMIN_ROLE  = keccak256("ADMIN_ROLE");
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");

    /**
     * @notice Provenance data stored per token
     * @param masterworkHash SHA-256 hash of canonical ARC-META payload
     * @param proofPolicyHash Hash of ARC proof policy version
     * @param metadataFrozen If true, tokenURI cannot be changed
     * @param editionId Edition definition ID (0 = not an edition token)
     * @param editionNo Edition number within edition (0 = not an edition token)
     */
    struct Provenance {
        bytes32 masterworkHash;     // sha256(canonical payload)
        bytes32 proofPolicyHash;    // ties to ARC proof policy version
        bool    metadataFrozen;     // prevents URI change
        uint256 editionId;          // 0 = not an edition token
        uint32  editionNo;          // 0 = not an edition token
    }

    uint256 private _nextTokenId = 1;

    mapping(uint256 => Provenance) public provenanceByToken;
    mapping(bytes32 => bool) public masterworkHashMinted; // uniqueness guard
    mapping(bytes32 => bool) public editionMinted;        // keccak256(editionId, editionNo) uniqueness guard

    /**
     * @notice Emitted when a masterwork token is minted
     */
    event MasterworkMinted(
        uint256 indexed tokenId,
        address indexed to,
        bytes32 indexed masterworkHash,
        bytes32 proofPolicyHash,
        uint256 editionId,
        uint32 editionNo,
        string tokenURI
    );

    /**
     * @notice Emitted when token metadata is frozen
     */
    event TokenURIFrozen(uint256 indexed tokenId);

    /**
     * @notice Contract constructor
     * @param name_ Token name
     * @param symbol_ Token symbol
     * @param admin_ Admin address (receives ADMIN and DEFAULT_ADMIN roles)
     * @param defaultRoyaltyReceiver_ Default royalty recipient
     * @param defaultRoyaltyBps Default royalty in basis points (e.g., 1000 = 10%)
     */
    constructor(
        string memory name_,
        string memory symbol_,
        address admin_,
        address defaultRoyaltyReceiver_,
        uint96 defaultRoyaltyBps
    ) ERC721(name_, symbol_) {
        _grantRole(DEFAULT_ADMIN_ROLE, admin_);
        _grantRole(ADMIN_ROLE, admin_);

        // default royalty in basis points (e.g. 1000 = 10.00%)
        _setDefaultRoyalty(defaultRoyaltyReceiver_, defaultRoyaltyBps);
    }

    /**
     * @notice Mint a new masterwork token
     * @dev Only callable by MINTER_ROLE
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
    function mintMasterwork(
        address to,
        bytes32 masterworkHash,
        bytes32 proofPolicyHash,
        string calldata uri,
        uint256 editionId,
        uint32 editionNo,
        address royaltyReceiver,
        uint96 royaltyBps
    ) external onlyRole(MINTER_ROLE) returns (uint256 tokenId) {

        // If not an edition mint, enforce strict uniqueness
        if (editionId == 0) {
            require(!masterworkHashMinted[masterworkHash], "MASTERWORK_ALREADY_MINTED");
            masterworkHashMinted[masterworkHash] = true;
        } else {
            // Edition mint — enforce (editionId, editionNo) uniqueness
            bytes32 editionKey = keccak256(abi.encodePacked(editionId, editionNo));
            require(!editionMinted[editionKey], "EDITION_ALREADY_MINTED");
            editionMinted[editionKey] = true;
        }

        tokenId = _nextTokenId++;
        _safeMint(to, tokenId);
        _setTokenURI(tokenId, uri);

        provenanceByToken[tokenId] = Provenance({
            masterworkHash: masterworkHash,
            proofPolicyHash: proofPolicyHash,
            metadataFrozen: false,
            editionId: editionId,
            editionNo: editionNo
        });

        // token-level royalty override (optional)
        if (royaltyReceiver != address(0) && royaltyBps > 0) {
            _setTokenRoyalty(tokenId, royaltyReceiver, royaltyBps);
        }

        emit MasterworkMinted(tokenId, to, masterworkHash, proofPolicyHash, editionId, editionNo, uri);
    }

    /**
     * @notice Freeze token metadata permanently
     * @dev Can be called by token owner or ADMIN_ROLE
     * @param tokenId Token to freeze
     */
    function freezeTokenURI(uint256 tokenId) external {
        address owner = _requireOwned(tokenId);
        require(_isAuthorized(owner, msg.sender, tokenId) || hasRole(ADMIN_ROLE, msg.sender), "NOT_AUTHORIZED");
        Provenance storage p = provenanceByToken[tokenId];
        require(!p.metadataFrozen, "ALREADY_FROZEN");
        p.metadataFrozen = true;
        emit TokenURIFrozen(tokenId);
    }

    /**
     * @notice Override to block URI changes after freeze
     * @dev Internal function called by _setTokenURI
     */
    function _setTokenURI(uint256 tokenId, string memory uri) internal override {
        Provenance storage p = provenanceByToken[tokenId];
        require(!p.metadataFrozen, "METADATA_FROZEN");
        super._setTokenURI(tokenId, uri);
    }

    /**
     * @notice Update default royalty settings
     * @dev Only callable by ADMIN_ROLE
     * @param receiver New default royalty receiver
     * @param feeNumerator New royalty in basis points
     */
    function setDefaultRoyalty(address receiver, uint96 feeNumerator) external onlyRole(ADMIN_ROLE) {
        _setDefaultRoyalty(receiver, feeNumerator);
    }

    /**
     * @notice Delete default royalty
     * @dev Only callable by ADMIN_ROLE
     */
    function deleteDefaultRoyalty() external onlyRole(ADMIN_ROLE) {
        _deleteDefaultRoyalty();
    }

    /**
     * @notice Check if contract supports an interface
     * @dev Required override for ERC721, ERC2981, AccessControl
     */
    function supportsInterface(bytes4 interfaceId)
        public view override(ERC721URIStorage, ERC2981, AccessControl)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}
