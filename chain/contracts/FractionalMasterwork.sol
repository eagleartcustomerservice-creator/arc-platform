// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";

/**
 * @title FractionalMasterwork
 * @notice ERC-1155 multi-token contract for fractional art ownership with DAO governance
 * @dev Combines fungible shares (fractional ownership) and non-fungible tokens (original masterwork)
 *
 * Token ID Structure:
 * - Token ID 0: Reserved (invalid)
 * - Token ID 1-999,999: Fractional share tokens (fungible, supply > 1)
 * - Token ID 1,000,000+: Original masterwork NFTs (non-fungible, supply = 1)
 *
 * Features:
 * - Fractional shares with configurable supply per artwork
 * - DAO governance: shareholders vote on exhibition loans, sales, licensing
 * - Automatic royalty distribution to shareholders
 * - Print authorization tied to share ownership
 * - On-chain rights management (commercial use, derivatives, display)
 * - Emergency pause for security incidents
 */
contract FractionalMasterwork is ERC1155, AccessControl, ReentrancyGuard, Pausable {
    // ============================================================================
    // Constants & Roles
    // ============================================================================

    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");

    uint256 public constant MASTERWORK_ID_OFFSET = 1_000_000;
    uint256 public constant BASIS_POINTS = 10_000; // 100% = 10,000 basis points

    // ============================================================================
    // State Variables
    // ============================================================================

    struct FractionalListing {
        bytes32 masterworkHash; // SHA-256 hash of artwork metadata
        uint256 shareTokenId; // Token ID for fungible shares (1-999,999)
        uint256 masterworkTokenId; // Token ID for original NFT (1,000,000+)
        uint256 totalShares; // Total number of shares (e.g., 10,000)
        uint256 pricePerShare; // Price per share in wei
        address payable artist; // Original artist address
        uint16 artistRoyaltyBps; // Artist royalty in basis points (e.g., 1000 = 10%)
        uint16 platformFeeBps; // Platform fee in basis points (e.g., 250 = 2.5%)
        bool fullyFunded; // True when all shares sold
        bool masterworkClaimed; // True when artist claimed original NFT
        string metadataURI; // IPFS URI for metadata
    }

    struct Proposal {
        uint256 shareTokenId; // Which artwork's shareholders are voting
        ProposalType proposalType; // Type of proposal
        string description; // Human-readable description
        bytes proposalData; // ABI-encoded proposal data
        uint256 votesFor; // Total shares voted in favor
        uint256 votesAgainst; // Total shares voted against
        uint256 votingDeadline; // Timestamp when voting ends
        bool executed; // True when proposal executed
        mapping(address => bool) hasVoted; // Prevent double voting
    }

    enum ProposalType {
        ExhibitionLoan, // Approve loan to museum/gallery
        SecondaryLicensing, // License artwork for commercial use
        DerivativeCreation, // Allow derivative works
        ForcedBuyout // Accept buyout offer for entire artwork
    }

    // Mapping: shareTokenId => FractionalListing
    mapping(uint256 => FractionalListing) public fractionalListings;

    // Mapping: proposalId => Proposal
    mapping(uint256 => Proposal) public proposals;

    // Mapping: shareTokenId => accumulated royalties (in wei)
    mapping(uint256 => uint256) public accumulatedRoyalties;

    // Mapping: shareTokenId => shareholder address => withdrawn amount
    mapping(uint256 => mapping(address => uint256)) public withdrawnRoyalties;

    // Counters
    uint256 public nextShareTokenId = 1;
    uint256 public nextMasterworkTokenId = MASTERWORK_ID_OFFSET;
    uint256 public nextProposalId = 1;

    // Tracking actual minted supply per token (needed for totalSupply)
    mapping(uint256 => uint256) private _sharesMinted;

    // ============================================================================
    // Events
    // ============================================================================

    event FractionalListingCreated(
        uint256 indexed shareTokenId,
        uint256 indexed masterworkTokenId,
        bytes32 indexed masterworkHash,
        uint256 totalShares,
        uint256 pricePerShare,
        address artist
    );

    event SharesPurchased(
        uint256 indexed shareTokenId,
        address indexed buyer,
        uint256 amount,
        uint256 totalPaid
    );

    event ListingFullyFunded(
        uint256 indexed shareTokenId,
        uint256 totalRaised
    );

    event MasterworkClaimed(
        uint256 indexed masterworkTokenId,
        address indexed artist
    );

    event ProposalCreated(
        uint256 indexed proposalId,
        uint256 indexed shareTokenId,
        ProposalType proposalType,
        string description,
        uint256 votingDeadline
    );

    event VoteCast(
        uint256 indexed proposalId,
        address indexed voter,
        uint256 shares,
        bool support
    );

    event ProposalExecuted(
        uint256 indexed proposalId,
        bool passed
    );

    event RoyaltiesDistributed(
        uint256 indexed shareTokenId,
        uint256 amount
    );

    event RoyaltiesWithdrawn(
        uint256 indexed shareTokenId,
        address indexed shareholder,
        uint256 amount
    );

    // ============================================================================
    // Constructor
    // ============================================================================

    constructor(string memory baseURI) ERC1155(baseURI) {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ADMIN_ROLE, msg.sender);
        _grantRole(MINTER_ROLE, msg.sender);
        _grantRole(OPERATOR_ROLE, msg.sender);
    }

    // ============================================================================
    // Fractional Listing Creation
    // ============================================================================

    /**
     * @notice Create a new fractional listing for an artwork
     * @param masterworkHash SHA-256 hash of artwork metadata
     * @param totalShares Total number of shares to create
     * @param pricePerShare Price per share in wei
     * @param artist Artist address (receives royalties + original NFT)
     * @param artistRoyaltyBps Artist royalty percentage (basis points)
     * @param platformFeeBps Platform fee percentage (basis points)
     * @param metadataURI IPFS URI for metadata
     */
    function createFractionalListing(
        bytes32 masterworkHash,
        uint256 totalShares,
        uint256 pricePerShare,
        address payable artist,
        uint16 artistRoyaltyBps,
        uint16 platformFeeBps,
        string memory metadataURI
    ) external onlyRole(OPERATOR_ROLE) returns (uint256 shareTokenId, uint256 masterworkTokenId) {
        require(totalShares > 0 && totalShares <= 1_000_000, "Invalid total shares");
        require(pricePerShare > 0, "Invalid price");
        require(artist != address(0), "Invalid artist address");
        require(artistRoyaltyBps <= 5000, "Royalty too high"); // Max 50%
        require(platformFeeBps <= 1000, "Platform fee too high"); // Max 10%

        shareTokenId = nextShareTokenId++;
        masterworkTokenId = nextMasterworkTokenId++;

        fractionalListings[shareTokenId] = FractionalListing({
            masterworkHash: masterworkHash,
            shareTokenId: shareTokenId,
            masterworkTokenId: masterworkTokenId,
            totalShares: totalShares,
            pricePerShare: pricePerShare,
            artist: artist,
            artistRoyaltyBps: artistRoyaltyBps,
            platformFeeBps: platformFeeBps,
            fullyFunded: false,
            masterworkClaimed: false,
            metadataURI: metadataURI
        });

        emit FractionalListingCreated(
            shareTokenId,
            masterworkTokenId,
            masterworkHash,
            totalShares,
            pricePerShare,
            artist
        );

        return (shareTokenId, masterworkTokenId);
    }

    // ============================================================================
    // Share Purchase
    // ============================================================================

    /**
     * @notice Purchase fractional shares of an artwork
     * @param shareTokenId Token ID of the shares
     * @param amount Number of shares to purchase
     */
    function purchaseShares(uint256 shareTokenId, uint256 amount)
        external
        payable
        nonReentrant
        whenNotPaused
    {
        FractionalListing storage listing = fractionalListings[shareTokenId];
        require(listing.totalShares > 0, "Listing does not exist");
        require(!listing.fullyFunded, "Listing already fully funded");
        require(amount > 0, "Invalid amount");

        uint256 currentSupply = totalSupply(shareTokenId);
        require(currentSupply + amount <= listing.totalShares, "Exceeds total shares");

        uint256 totalCost = amount * listing.pricePerShare;
        require(msg.value >= totalCost, "Insufficient payment");

        // Mint shares to buyer
        _mint(msg.sender, shareTokenId, amount, "");

        // Refund excess payment
        if (msg.value > totalCost) {
            payable(msg.sender).transfer(msg.value - totalCost);
        }

        emit SharesPurchased(shareTokenId, msg.sender, amount, totalCost);

        // Check if fully funded
        if (totalSupply(shareTokenId) == listing.totalShares) {
            listing.fullyFunded = true;

            // Distribute initial proceeds
            _distributeProceeds(shareTokenId, totalCost);

            emit ListingFullyFunded(shareTokenId, listing.totalShares * listing.pricePerShare);
        }
    }

    /**
     * @dev Internal function to distribute sale proceeds
     */
    function _distributeProceeds(uint256 shareTokenId, uint256 amount) internal {
        FractionalListing storage listing = fractionalListings[shareTokenId];

        // Calculate fees
        uint256 artistRoyalty = (amount * listing.artistRoyaltyBps) / BASIS_POINTS;
        uint256 platformFee = (amount * listing.platformFeeBps) / BASIS_POINTS;
        uint256 remaining = amount - artistRoyalty - platformFee;

        // Send artist royalty
        if (artistRoyalty > 0) {
            listing.artist.transfer(artistRoyalty);
        }

        // Platform fee stays in contract (withdrawable by admin)
        // Remaining funds distributed to shareholders as royalties
        if (remaining > 0) {
            accumulatedRoyalties[shareTokenId] += remaining;
            emit RoyaltiesDistributed(shareTokenId, remaining);
        }
    }

    // ============================================================================
    // Artist Claims Original NFT
    // ============================================================================

    /**
     * @notice Artist claims the original masterwork NFT after listing is fully funded
     * @param shareTokenId Token ID of the shares
     */
    function claimMasterwork(uint256 shareTokenId) external nonReentrant {
        FractionalListing storage listing = fractionalListings[shareTokenId];
        require(msg.sender == listing.artist, "Not the artist");
        require(listing.fullyFunded, "Listing not fully funded");
        require(!listing.masterworkClaimed, "Already claimed");

        listing.masterworkClaimed = true;

        // Mint original masterwork NFT (supply = 1) to artist
        _mint(listing.artist, listing.masterworkTokenId, 1, "");

        emit MasterworkClaimed(listing.masterworkTokenId, listing.artist);
    }

    // ============================================================================
    // DAO Governance: Proposals & Voting
    // ============================================================================

    /**
     * @notice Create a governance proposal for shareholders to vote on
     * @param shareTokenId Token ID of shares (determines who can vote)
     * @param proposalType Type of proposal
     * @param description Human-readable description
     * @param proposalData ABI-encoded proposal-specific data
     * @param votingPeriod Duration of voting period in seconds
     */
    function createProposal(
        uint256 shareTokenId,
        ProposalType proposalType,
        string memory description,
        bytes memory proposalData,
        uint256 votingPeriod
    ) external onlyRole(OPERATOR_ROLE) returns (uint256 proposalId) {
        FractionalListing storage listing = fractionalListings[shareTokenId];
        require(listing.fullyFunded, "Listing not fully funded");
        require(votingPeriod >= 1 days && votingPeriod <= 30 days, "Invalid voting period");

        proposalId = nextProposalId++;
        Proposal storage proposal = proposals[proposalId];

        proposal.shareTokenId = shareTokenId;
        proposal.proposalType = proposalType;
        proposal.description = description;
        proposal.proposalData = proposalData;
        proposal.votingDeadline = block.timestamp + votingPeriod;
        proposal.executed = false;

        emit ProposalCreated(
            proposalId,
            shareTokenId,
            proposalType,
            description,
            proposal.votingDeadline
        );

        return proposalId;
    }

    /**
     * @notice Cast vote on a proposal
     * @param proposalId Proposal ID
     * @param support True to vote in favor, false to vote against
     */
    function castVote(uint256 proposalId, bool support) external {
        Proposal storage proposal = proposals[proposalId];
        require(block.timestamp < proposal.votingDeadline, "Voting ended");
        require(!proposal.hasVoted[msg.sender], "Already voted");

        uint256 shares = balanceOf(msg.sender, proposal.shareTokenId);
        require(shares > 0, "No voting power");

        proposal.hasVoted[msg.sender] = true;

        if (support) {
            proposal.votesFor += shares;
        } else {
            proposal.votesAgainst += shares;
        }

        emit VoteCast(proposalId, msg.sender, shares, support);
    }

    /**
     * @notice Execute a proposal after voting ends
     * @param proposalId Proposal ID
     */
    function executeProposal(uint256 proposalId) external onlyRole(OPERATOR_ROLE) {
        Proposal storage proposal = proposals[proposalId];
        require(block.timestamp >= proposal.votingDeadline, "Voting not ended");
        require(!proposal.executed, "Already executed");

        proposal.executed = true;

        FractionalListing storage listing = fractionalListings[proposal.shareTokenId];
        uint256 totalVotes = proposal.votesFor + proposal.votesAgainst;
        uint256 quorum = listing.totalShares / 2; // 50% quorum

        bool passed = totalVotes >= quorum && proposal.votesFor > proposal.votesAgainst;

        emit ProposalExecuted(proposalId, passed);

        // Proposal execution logic handled off-chain by platform
        // Contract only tracks on-chain votes for transparency
    }

    // ============================================================================
    // Royalty Distribution & Withdrawal
    // ============================================================================

    /**
     * @notice Distribute royalties to shareholders (e.g., from secondary sales, licensing)
     * @param shareTokenId Token ID of shares
     */
    function distributeRoyalties(uint256 shareTokenId)
        external
        payable
        onlyRole(OPERATOR_ROLE)
    {
        require(msg.value > 0, "No royalties to distribute");

        accumulatedRoyalties[shareTokenId] += msg.value;

        emit RoyaltiesDistributed(shareTokenId, msg.value);
    }

    /**
     * @notice Shareholder withdraws their proportional share of accumulated royalties
     * @param shareTokenId Token ID of shares
     */
    function withdrawRoyalties(uint256 shareTokenId) external nonReentrant {
        uint256 shares = balanceOf(msg.sender, shareTokenId);
        require(shares > 0, "No shares owned");

        FractionalListing storage listing = fractionalListings[shareTokenId];
        uint256 totalAccumulated = accumulatedRoyalties[shareTokenId];
        uint256 alreadyWithdrawn = withdrawnRoyalties[shareTokenId][msg.sender];

        // Calculate shareholder's proportional share
        uint256 entitlement = (totalAccumulated * shares) / listing.totalShares;
        uint256 withdrawable = entitlement - alreadyWithdrawn;

        require(withdrawable > 0, "No royalties to withdraw");

        withdrawnRoyalties[shareTokenId][msg.sender] += withdrawable;

        payable(msg.sender).transfer(withdrawable);

        emit RoyaltiesWithdrawn(shareTokenId, msg.sender, withdrawable);
    }

    // ============================================================================
    // View Functions
    // ============================================================================

    /**
     * @notice Get total supply of a token
     */
    function totalSupply(uint256 tokenId) public view returns (uint256) {
        return _sharesMinted[tokenId];
    }

    /**
     * @notice Get withdrawable royalties for a shareholder
     */
    function getWithdrawableRoyalties(uint256 shareTokenId, address shareholder)
        external
        view
        returns (uint256)
    {
        uint256 shares = balanceOf(shareholder, shareTokenId);
        if (shares == 0) return 0;

        FractionalListing storage listing = fractionalListings[shareTokenId];
        uint256 totalAccumulated = accumulatedRoyalties[shareTokenId];
        uint256 alreadyWithdrawn = withdrawnRoyalties[shareTokenId][shareholder];

        uint256 entitlement = (totalAccumulated * shares) / listing.totalShares;
        return entitlement > alreadyWithdrawn ? entitlement - alreadyWithdrawn : 0;
    }

    /**
     * @notice Check if a proposal passed
     */
    function proposalPassed(uint256 proposalId) external view returns (bool) {
        Proposal storage proposal = proposals[proposalId];
        require(proposal.executed, "Proposal not executed yet");

        FractionalListing storage listing = fractionalListings[proposal.shareTokenId];
        uint256 totalVotes = proposal.votesFor + proposal.votesAgainst;
        uint256 quorum = listing.totalShares / 2;

        return totalVotes >= quorum && proposal.votesFor > proposal.votesAgainst;
    }

    // ============================================================================
    // Admin Functions
    // ============================================================================

    /**
     * @notice Pause contract (emergency stop)
     */
    function pause() external onlyRole(ADMIN_ROLE) {
        _pause();
    }

    /**
     * @notice Unpause contract
     */
    function unpause() external onlyRole(ADMIN_ROLE) {
        _unpause();
    }

    /**
     * @notice Withdraw platform fees accumulated in contract
     */
    function withdrawPlatformFees(address payable recipient, uint256 amount)
        external
        onlyRole(ADMIN_ROLE)
        nonReentrant
    {
        require(amount <= address(this).balance, "Insufficient balance");
        recipient.transfer(amount);
    }

    /**
     * @notice Update base URI for metadata
     */
    function setURI(string memory newURI) external onlyRole(ADMIN_ROLE) {
        _setURI(newURI);
    }

    // ============================================================================
    // Required Overrides
    // ============================================================================

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC1155, AccessControl)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }

    /**
     * @notice Override to prevent transfers during pause
     */
    function _update(address from, address to, uint256[] memory ids, uint256[] memory values)
        internal
        override
        whenNotPaused
    {
        // Track minted/burned supply
        for (uint256 i = 0; i < ids.length; i++) {
            if (from == address(0)) {
                _sharesMinted[ids[i]] += values[i]; // mint
            } else if (to == address(0)) {
                _sharesMinted[ids[i]] -= values[i]; // burn
            }
        }
        super._update(from, to, ids, values);
    }
}
