/**
 * ArcMasterworks — Hardhat Tests
 *
 * Tests the core ERC-721 NFT contract for EFA-ARC certified masterworks.
 * Covers:
 * - Deployment and role configuration
 * - Minting with provenance anchoring
 * - Masterwork hash uniqueness enforcement
 * - Edition support (multiple tokens from same hash)
 * - Metadata freeze mechanism
 * - ERC-2981 royalty support
 * - Access control (MINTER_ROLE, ADMIN_ROLE)
 * - ERC-165 interface support
 */

let expect;
let ethers;
let loadFixture;

before(async function () {
  this.timeout(60000);
  const chai = await import('chai');
  expect = chai.expect;
  const { network } = await import("hardhat");
  const connection = await network.connect();
  ethers = connection.ethers;
  loadFixture = connection.networkHelpers.loadFixture.bind(connection.networkHelpers);
});

// ── Fixture ──────────────────────────────────────────────────────

async function deployFixture() {
  const [admin, minter, user1, user2, royaltyReceiver] = await ethers.getSigners();

  const ArcMasterworks = await ethers.getContractFactory("ArcMasterworks");
  const masterworks = await ArcMasterworks.deploy(
    "EFA-ARC Masterworks",
    "ARCMW",
    admin.address,
    royaltyReceiver.address,
    1000 // 10% default royalty
  );

  // Grant MINTER_ROLE to minter
  const MINTER_ROLE = await masterworks.MINTER_ROLE();
  await masterworks.grantRole(MINTER_ROLE, minter.address);

  // Test data
  const masterworkHash = ethers.keccak256(ethers.toUtf8Bytes("canonical-payload-1"));
  const proofPolicyHash = ethers.keccak256(ethers.toUtf8Bytes("proof-policy-v1"));
  const tokenURI = "ipfs://QmTest1234567890";

  return {
    masterworks,
    admin,
    minter,
    user1,
    user2,
    royaltyReceiver,
    MINTER_ROLE,
    masterworkHash,
    proofPolicyHash,
    tokenURI,
  };
}

// ── Deployment Tests ─────────────────────────────────────────────

describe("ArcMasterworks — Deployment", function () {
  it("deploys with correct name and symbol", async function () {
    const { masterworks } = await loadFixture(deployFixture);
    expect(await masterworks.name()).to.equal("EFA-ARC Masterworks");
    expect(await masterworks.symbol()).to.equal("ARCMW");
  });

  it("grants DEFAULT_ADMIN_ROLE and ADMIN_ROLE to admin", async function () {
    const { masterworks, admin } = await loadFixture(deployFixture);
    const DEFAULT_ADMIN_ROLE = await masterworks.DEFAULT_ADMIN_ROLE();
    const ADMIN_ROLE = await masterworks.ADMIN_ROLE();

    expect(await masterworks.hasRole(DEFAULT_ADMIN_ROLE, admin.address)).to.be.true;
    expect(await masterworks.hasRole(ADMIN_ROLE, admin.address)).to.be.true;
  });

  it("sets default royalty correctly", async function () {
    const { masterworks, royaltyReceiver } = await loadFixture(deployFixture);
    // ERC-2981: royaltyInfo(tokenId, salePrice) → (receiver, royaltyAmount)
    // For a non-existent token, default royalty applies
    const salePrice = ethers.parseEther("1.0");
    const [receiver, royalty] = await masterworks.royaltyInfo(999, salePrice);
    expect(receiver).to.equal(royaltyReceiver.address);
    expect(royalty).to.equal(salePrice / 10n); // 10%
  });
});

// ── Minting Tests ────────────────────────────────────────────────

describe("ArcMasterworks — Minting", function () {
  it("mints a masterwork token with provenance data", async function () {
    const { masterworks, minter, user1, masterworkHash, proofPolicyHash, tokenURI } =
      await loadFixture(deployFixture);

    const tx = await masterworks.connect(minter).mintMasterwork(
      user1.address,
      masterworkHash,
      proofPolicyHash,
      tokenURI,
      0, // not an edition
      0,
      ethers.ZeroAddress,
      0
    );

    const receipt = await tx.wait();
    expect(receipt).to.not.be.null;

    // Token 1 should exist and belong to user1
    expect(await masterworks.ownerOf(1)).to.equal(user1.address);
    expect(await masterworks.tokenURI(1)).to.equal(tokenURI);
  });

  it("stores provenance data correctly", async function () {
    const { masterworks, minter, user1, masterworkHash, proofPolicyHash, tokenURI } =
      await loadFixture(deployFixture);

    await masterworks.connect(minter).mintMasterwork(
      user1.address,
      masterworkHash,
      proofPolicyHash,
      tokenURI,
      0,
      0,
      ethers.ZeroAddress,
      0
    );

    const prov = await masterworks.provenanceByToken(1);
    expect(prov.masterworkHash).to.equal(masterworkHash);
    expect(prov.proofPolicyHash).to.equal(proofPolicyHash);
    expect(prov.metadataFrozen).to.be.false;
    expect(prov.editionId).to.equal(0n);
    expect(prov.editionNo).to.equal(0);
  });

  it("emits MasterworkMinted event", async function () {
    const { masterworks, minter, user1, masterworkHash, proofPolicyHash, tokenURI } =
      await loadFixture(deployFixture);

    await expect(
      masterworks.connect(minter).mintMasterwork(
        user1.address,
        masterworkHash,
        proofPolicyHash,
        tokenURI,
        0,
        0,
        ethers.ZeroAddress,
        0
      )
    )
      .to.emit(masterworks, "MasterworkMinted")
      .withArgs(1, user1.address, masterworkHash, proofPolicyHash, 0, 0, tokenURI);
  });

  it("increments token IDs sequentially", async function () {
    const { masterworks, minter, user1, proofPolicyHash, tokenURI } =
      await loadFixture(deployFixture);

    const hash1 = ethers.keccak256(ethers.toUtf8Bytes("payload-1"));
    const hash2 = ethers.keccak256(ethers.toUtf8Bytes("payload-2"));

    await masterworks.connect(minter).mintMasterwork(
      user1.address, hash1, proofPolicyHash, tokenURI, 0, 0, ethers.ZeroAddress, 0
    );
    await masterworks.connect(minter).mintMasterwork(
      user1.address, hash2, proofPolicyHash, "ipfs://QmTest2", 0, 0, ethers.ZeroAddress, 0
    );

    expect(await masterworks.ownerOf(1)).to.equal(user1.address);
    expect(await masterworks.ownerOf(2)).to.equal(user1.address);
  });

  it("rejects minting from non-MINTER_ROLE", async function () {
    const { masterworks, user1, masterworkHash, proofPolicyHash, tokenURI } =
      await loadFixture(deployFixture);

    await expect(
      masterworks.connect(user1).mintMasterwork(
        user1.address,
        masterworkHash,
        proofPolicyHash,
        tokenURI,
        0,
        0,
        ethers.ZeroAddress,
        0
      )
    ).to.revert(ethers);
  });
});

// ── Uniqueness Tests ─────────────────────────────────────────────

describe("ArcMasterworks — Masterwork Hash Uniqueness", function () {
  it("rejects duplicate masterwork hash (non-edition)", async function () {
    const { masterworks, minter, user1, masterworkHash, proofPolicyHash, tokenURI } =
      await loadFixture(deployFixture);

    // First mint succeeds
    await masterworks.connect(minter).mintMasterwork(
      user1.address, masterworkHash, proofPolicyHash, tokenURI, 0, 0, ethers.ZeroAddress, 0
    );

    // Second mint with same hash should fail
    await expect(
      masterworks.connect(minter).mintMasterwork(
        user1.address, masterworkHash, proofPolicyHash, "ipfs://QmDupe", 0, 0, ethers.ZeroAddress, 0
      )
    ).to.be.revertedWith("MASTERWORK_ALREADY_MINTED");
  });

  it("marks masterworkHashMinted after minting", async function () {
    const { masterworks, minter, user1, masterworkHash, proofPolicyHash, tokenURI } =
      await loadFixture(deployFixture);

    expect(await masterworks.masterworkHashMinted(masterworkHash)).to.be.false;

    await masterworks.connect(minter).mintMasterwork(
      user1.address, masterworkHash, proofPolicyHash, tokenURI, 0, 0, ethers.ZeroAddress, 0
    );

    expect(await masterworks.masterworkHashMinted(masterworkHash)).to.be.true;
  });
});

// ── Edition Tests ────────────────────────────────────────────────

describe("ArcMasterworks — Editions", function () {
  it("allows multiple tokens with same hash when editionId > 0", async function () {
    const { masterworks, minter, user1, masterworkHash, proofPolicyHash } =
      await loadFixture(deployFixture);

    const editionId = 42;

    // Edition mint 1/3
    await masterworks.connect(minter).mintMasterwork(
      user1.address, masterworkHash, proofPolicyHash, "ipfs://QmEd1", editionId, 1, ethers.ZeroAddress, 0
    );

    // Edition mint 2/3 — same hash, different editionNo
    await masterworks.connect(minter).mintMasterwork(
      user1.address, masterworkHash, proofPolicyHash, "ipfs://QmEd2", editionId, 2, ethers.ZeroAddress, 0
    );

    // Edition mint 3/3
    await masterworks.connect(minter).mintMasterwork(
      user1.address, masterworkHash, proofPolicyHash, "ipfs://QmEd3", editionId, 3, ethers.ZeroAddress, 0
    );

    // All three tokens exist
    expect(await masterworks.ownerOf(1)).to.equal(user1.address);
    expect(await masterworks.ownerOf(2)).to.equal(user1.address);
    expect(await masterworks.ownerOf(3)).to.equal(user1.address);
  });

  it("stores edition data correctly", async function () {
    const { masterworks, minter, user1, masterworkHash, proofPolicyHash } =
      await loadFixture(deployFixture);

    await masterworks.connect(minter).mintMasterwork(
      user1.address, masterworkHash, proofPolicyHash, "ipfs://QmEd1", 42, 7, ethers.ZeroAddress, 0
    );

    const prov = await masterworks.provenanceByToken(1);
    expect(prov.editionId).to.equal(42n);
    expect(prov.editionNo).to.equal(7);
  });

  it("rejects duplicate (editionId, editionNo) pair", async function () {
    const { masterworks, minter, user1, masterworkHash, proofPolicyHash } =
      await loadFixture(deployFixture);

    const editionId = 42;

    // First edition mint: edition 42, number 1
    await masterworks.connect(minter).mintMasterwork(
      user1.address, masterworkHash, proofPolicyHash, "ipfs://QmEd1", editionId, 1, ethers.ZeroAddress, 0
    );

    // Duplicate edition mint: same editionId + editionNo should fail
    await expect(
      masterworks.connect(minter).mintMasterwork(
        user1.address, masterworkHash, proofPolicyHash, "ipfs://QmEd1dup", editionId, 1, ethers.ZeroAddress, 0
      )
    ).to.be.revertedWith("EDITION_ALREADY_MINTED");
  });

  it("allows same editionNo with different editionId", async function () {
    const { masterworks, minter, user1, proofPolicyHash } =
      await loadFixture(deployFixture);

    const hash1 = ethers.keccak256(ethers.toUtf8Bytes("edition-payload-1"));
    const hash2 = ethers.keccak256(ethers.toUtf8Bytes("edition-payload-2"));

    // Edition 42, number 1
    await masterworks.connect(minter).mintMasterwork(
      user1.address, hash1, proofPolicyHash, "ipfs://QmA", 42, 1, ethers.ZeroAddress, 0
    );

    // Edition 99, number 1 — different editionId, same editionNo — should succeed
    await masterworks.connect(minter).mintMasterwork(
      user1.address, hash2, proofPolicyHash, "ipfs://QmB", 99, 1, ethers.ZeroAddress, 0
    );

    expect(await masterworks.ownerOf(1)).to.equal(user1.address);
    expect(await masterworks.ownerOf(2)).to.equal(user1.address);
  });

  it("exposes editionMinted mapping", async function () {
    const { masterworks, minter, user1, masterworkHash, proofPolicyHash } =
      await loadFixture(deployFixture);

    // Before mint
    const editionKey = ethers.keccak256(ethers.solidityPacked(["uint256", "uint32"], [42, 1]));
    expect(await masterworks.editionMinted(editionKey)).to.be.false;

    // After mint
    await masterworks.connect(minter).mintMasterwork(
      user1.address, masterworkHash, proofPolicyHash, "ipfs://QmEd1", 42, 1, ethers.ZeroAddress, 0
    );

    expect(await masterworks.editionMinted(editionKey)).to.be.true;
  });
});

// ── Metadata Freeze Tests ────────────────────────────────────────

describe("ArcMasterworks — Metadata Freeze", function () {
  it("token owner can freeze metadata", async function () {
    const { masterworks, minter, user1, masterworkHash, proofPolicyHash, tokenURI } =
      await loadFixture(deployFixture);

    await masterworks.connect(minter).mintMasterwork(
      user1.address, masterworkHash, proofPolicyHash, tokenURI, 0, 0, ethers.ZeroAddress, 0
    );

    await masterworks.connect(user1).freezeTokenURI(1);

    const prov = await masterworks.provenanceByToken(1);
    expect(prov.metadataFrozen).to.be.true;
  });

  it("admin can freeze metadata", async function () {
    const { masterworks, minter, admin, user1, masterworkHash, proofPolicyHash, tokenURI } =
      await loadFixture(deployFixture);

    await masterworks.connect(minter).mintMasterwork(
      user1.address, masterworkHash, proofPolicyHash, tokenURI, 0, 0, ethers.ZeroAddress, 0
    );

    await masterworks.connect(admin).freezeTokenURI(1);

    const prov = await masterworks.provenanceByToken(1);
    expect(prov.metadataFrozen).to.be.true;
  });

  it("emits TokenURIFrozen event", async function () {
    const { masterworks, minter, user1, masterworkHash, proofPolicyHash, tokenURI } =
      await loadFixture(deployFixture);

    await masterworks.connect(minter).mintMasterwork(
      user1.address, masterworkHash, proofPolicyHash, tokenURI, 0, 0, ethers.ZeroAddress, 0
    );

    await expect(masterworks.connect(user1).freezeTokenURI(1))
      .to.emit(masterworks, "TokenURIFrozen")
      .withArgs(1);
  });

  it("rejects freezing already frozen token", async function () {
    const { masterworks, minter, user1, masterworkHash, proofPolicyHash, tokenURI } =
      await loadFixture(deployFixture);

    await masterworks.connect(minter).mintMasterwork(
      user1.address, masterworkHash, proofPolicyHash, tokenURI, 0, 0, ethers.ZeroAddress, 0
    );

    await masterworks.connect(user1).freezeTokenURI(1);

    await expect(
      masterworks.connect(user1).freezeTokenURI(1)
    ).to.be.revertedWith("ALREADY_FROZEN");
  });

  it("unauthorized user cannot freeze", async function () {
    const { masterworks, minter, user1, user2, masterworkHash, proofPolicyHash, tokenURI } =
      await loadFixture(deployFixture);

    await masterworks.connect(minter).mintMasterwork(
      user1.address, masterworkHash, proofPolicyHash, tokenURI, 0, 0, ethers.ZeroAddress, 0
    );

    await expect(
      masterworks.connect(user2).freezeTokenURI(1)
    ).to.be.revertedWith("NOT_AUTHORIZED");
  });
});

// ── Royalty Tests ─────────────────────────────────────────────────

describe("ArcMasterworks — Royalties (ERC-2981)", function () {
  it("returns default royalty for tokens without override", async function () {
    const { masterworks, minter, user1, royaltyReceiver, masterworkHash, proofPolicyHash, tokenURI } =
      await loadFixture(deployFixture);

    await masterworks.connect(minter).mintMasterwork(
      user1.address, masterworkHash, proofPolicyHash, tokenURI, 0, 0, ethers.ZeroAddress, 0
    );

    const salePrice = ethers.parseEther("10.0");
    const [receiver, royalty] = await masterworks.royaltyInfo(1, salePrice);

    expect(receiver).to.equal(royaltyReceiver.address);
    expect(royalty).to.equal(salePrice / 10n); // 10%
  });

  it("applies per-token royalty override", async function () {
    const { masterworks, minter, user1, user2, masterworkHash, proofPolicyHash, tokenURI } =
      await loadFixture(deployFixture);

    // Mint with per-token royalty override: 5% to user2
    await masterworks.connect(minter).mintMasterwork(
      user1.address, masterworkHash, proofPolicyHash, tokenURI, 0, 0, user2.address, 500
    );

    const salePrice = ethers.parseEther("10.0");
    const [receiver, royalty] = await masterworks.royaltyInfo(1, salePrice);

    expect(receiver).to.equal(user2.address);
    expect(royalty).to.equal(salePrice / 20n); // 5%
  });

  it("admin can update default royalty", async function () {
    const { masterworks, admin, user1 } = await loadFixture(deployFixture);

    await masterworks.connect(admin).setDefaultRoyalty(user1.address, 500); // 5%

    const salePrice = ethers.parseEther("10.0");
    const [receiver, royalty] = await masterworks.royaltyInfo(999, salePrice);

    expect(receiver).to.equal(user1.address);
    expect(royalty).to.equal(salePrice / 20n); // 5%
  });

  it("admin can delete default royalty", async function () {
    const { masterworks, admin } = await loadFixture(deployFixture);

    await masterworks.connect(admin).deleteDefaultRoyalty();

    const salePrice = ethers.parseEther("10.0");
    const [receiver, royalty] = await masterworks.royaltyInfo(999, salePrice);

    expect(receiver).to.equal(ethers.ZeroAddress);
    expect(royalty).to.equal(0n);
  });
});

// ── Interface Support ────────────────────────────────────────────

describe("ArcMasterworks — Interface Support (ERC-165)", function () {
  it("supports ERC-721 interface", async function () {
    const { masterworks } = await loadFixture(deployFixture);
    expect(await masterworks.supportsInterface("0x80ac58cd")).to.be.true;
  });

  it("supports ERC-721 Metadata interface", async function () {
    const { masterworks } = await loadFixture(deployFixture);
    expect(await masterworks.supportsInterface("0x5b5e139f")).to.be.true;
  });

  it("supports ERC-2981 interface", async function () {
    const { masterworks } = await loadFixture(deployFixture);
    expect(await masterworks.supportsInterface("0x2a55205a")).to.be.true;
  });

  it("supports AccessControl interface", async function () {
    const { masterworks } = await loadFixture(deployFixture);
    // IAccessControl interface ID
    expect(await masterworks.supportsInterface("0x7965db0b")).to.be.true;
  });
});
