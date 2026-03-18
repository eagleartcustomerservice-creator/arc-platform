// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * EFA-ARC NFT Contract
 *
 * Minimal ERC-721 implementation for digital art editions
 * - Each token has unique metadata URI (IPFS)
 * - Only owner (platform wallet) can mint
 * - EIP-2981 royalty support
 */
contract EFANFT is ERC721, ERC721URIStorage, Ownable {
    uint256 private _nextTokenId;

    // Royalty info (EIP-2981)
    uint256 public royaltyBasisPoints = 1000; // 10%
    address public royaltyRecipient;

    event NFTMinted(uint256 indexed tokenId, address indexed recipient, string tokenURI);
    event RoyaltyUpdated(address indexed recipient, uint256 basisPoints);

    constructor(address initialOwner, address _royaltyRecipient)
        ERC721("EFA-ARC Digital Edition", "EFA-DE")
        Ownable(initialOwner)
    {
        royaltyRecipient = _royaltyRecipient;
    }

    /**
     * Mint NFT to recipient with metadata URI
     * Only callable by platform wallet (owner)
     */
    function mintNFT(address to, string memory uri)
        public
        onlyOwner
        returns (uint256)
    {
        require(to != address(0), "Cannot mint to zero address");
        require(bytes(uri).length > 0, "URI cannot be empty");

        uint256 tokenId = _nextTokenId++;
        _safeMint(to, tokenId);
        _setTokenURI(tokenId, uri);

        emit NFTMinted(tokenId, to, uri);

        return tokenId;
    }

    /**
     * EIP-2981 royalty info
     */
    function royaltyInfo(uint256, uint256 salePrice)
        external
        view
        returns (address receiver, uint256 royaltyAmount)
    {
        return (royaltyRecipient, (salePrice * royaltyBasisPoints) / 10000);
    }

    /**
     * Update royalty recipient (admin only)
     */
    function setRoyaltyRecipient(address _royaltyRecipient) external onlyOwner {
        require(_royaltyRecipient != address(0), "Invalid recipient address");
        royaltyRecipient = _royaltyRecipient;
        emit RoyaltyUpdated(_royaltyRecipient, royaltyBasisPoints);
    }

    /**
     * Update royalty percentage (admin only)
     */
    function setRoyaltyBasisPoints(uint256 _basisPoints) external onlyOwner {
        require(_basisPoints <= 5000, "Royalty too high (max 50%)");
        royaltyBasisPoints = _basisPoints;
        emit RoyaltyUpdated(royaltyRecipient, _basisPoints);
    }

    /**
     * Get total supply of minted tokens
     */
    function totalSupply() public view returns (uint256) {
        return _nextTokenId;
    }

    // Required overrides
    function tokenURI(uint256 tokenId)
        public
        view
        override(ERC721, ERC721URIStorage)
        returns (string memory)
    {
        return super.tokenURI(tokenId);
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721, ERC721URIStorage)
        returns (bool)
    {
        // EIP-2981 interface ID is 0x2a55205a
        return interfaceId == 0x2a55205a || super.supportsInterface(interfaceId);
    }

    function _update(address to, uint256 tokenId, address auth)
        internal
        override(ERC721)
        returns (address)
    {
        return super._update(to, tokenId, auth);
    }
}
