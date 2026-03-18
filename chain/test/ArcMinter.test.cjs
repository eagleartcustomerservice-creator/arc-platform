/**
 * ArcMinter — Hardhat Tests
 *
 * Tests the controlled minting gateway for ArcMasterworks.
 * Covers:
 * - Deployment and role configuration
 * - Operator-controlled minting
 * - Audit trail events
 * - Access control enforcement
 * - Role rotation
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
  const [admin, operator, user1, user2, royaltyReceiver] = await ethers.getSigners();

  // Deploy ArcMasterworks
  const ArcMasterworks = await ethers.getContractFactory("ArcMasterworks");
  const masterworks = await ArcMasterworks.deploy(
    "EFA-ARC Masterworks",
    "ARCMW",
    admin.address,
    royaltyReceiver.address,
    1000
  );

  // Deploy ArcMinter
  const ArcMinter = await ethers.getContractFactory("ArcMinter");
  const minter = await ArcMinter.deploy(admin.address, await masterworks.getAddress());

  // Grant MINTER_ROLE to ArcMinter contract (so it can call mintMasterwork)
  const MINTER_ROLE = await masterworks.MINTER_ROLE();
  await masterworks.grantRole(MINTER_ROLE, await minter.getAddress());

  // Grant OPERATOR_ROLE to operator (simulates backend service)
  const OPERATOR_ROLE = await minter.OPERATOR_ROLE();
  await minter.connect(admin).grantRole(OPERATOR_ROLE, operator.address);

  const masterworkHash = ethers.keccak256(ethers.toUtf8Bytes("minter-test-payload"));
  const proofPolicyHash = ethers.keccak256(ethers.toUtf8Bytes("proof-policy-v1"));

  return {
    masterworks,
    minter,
    admin,
    operator,
    user1,
    user2,
    royaltyReceiver,
    MINTER_ROLE,
    OPERATOR_ROLE,
    masterworkHash,
    proofPolicyHash,
  };
}

// ── Deployment Tests ─────────────────────────────────────────────

describe("ArcMinter — Deployment", function () {
  it("stores immutable reference to ArcMasterworks", async function () {
    const { minter, masterworks } = await loadFixture(deployFixture);
    expect(await minter.masterworks()).to.equal(await masterworks.getAddress());
  });

  it("admin has OPERATOR_ROLE initially", async function () {
    const { minter, admin, OPERATOR_ROLE } = await loadFixture(deployFixture);
    expect(await minter.hasRole(OPERATOR_ROLE, admin.address)).to.be.true;
  });
});

// ── Minting via ArcMinter ────────────────────────────────────────

describe("ArcMinter — Minting", function () {
  it("operator can mint via ArcMinter", async function () {
    const { masterworks, minter, operator, user1, masterworkHash, proofPolicyHash } =
      await loadFixture(deployFixture);

    const tx = await minter.connect(operator).mint(
      user1.address,
      masterworkHash,
      proofPolicyHash,
      "ipfs://QmMinterTest",
      0,
      0,
      ethers.ZeroAddress,
      0
    );

    await tx.wait();

    // Token minted on ArcMasterworks
    expect(await masterworks.ownerOf(1)).to.equal(user1.address);
    expect(await masterworks.tokenURI(1)).to.equal("ipfs://QmMinterTest");
  });

  it("emits MintRequested event", async function () {
    const { minter, operator, user1, masterworkHash, proofPolicyHash } =
      await loadFixture(deployFixture);

    await expect(
      minter.connect(operator).mint(
        user1.address,
        masterworkHash,
        proofPolicyHash,
        "ipfs://QmMinterEvent",
        0,
        0,
        ethers.ZeroAddress,
        0
      )
    )
      .to.emit(minter, "MintRequested")
      .withArgs(operator.address, user1.address, masterworkHash, proofPolicyHash, "ipfs://QmMinterEvent");
  });

  it("returns tokenId from mint", async function () {
    const { minter, operator, user1, masterworkHash, proofPolicyHash } =
      await loadFixture(deployFixture);

    // Static call to get return value
    const tokenId = await minter.connect(operator).mint.staticCall(
      user1.address,
      masterworkHash,
      proofPolicyHash,
      "ipfs://QmReturn",
      0,
      0,
      ethers.ZeroAddress,
      0
    );

    expect(tokenId).to.equal(1n);
  });

  it("propagates provenance data through to ArcMasterworks", async function () {
    const { masterworks, minter, operator, user1, masterworkHash, proofPolicyHash } =
      await loadFixture(deployFixture);

    await minter.connect(operator).mint(
      user1.address,
      masterworkHash,
      proofPolicyHash,
      "ipfs://QmProv",
      99,   // editionId
      3,    // editionNo
      ethers.ZeroAddress,
      0
    );

    const prov = await masterworks.provenanceByToken(1);
    expect(prov.masterworkHash).to.equal(masterworkHash);
    expect(prov.proofPolicyHash).to.equal(proofPolicyHash);
    expect(prov.editionId).to.equal(99n);
    expect(prov.editionNo).to.equal(3);
  });
});

// ── Access Control ───────────────────────────────────────────────

describe("ArcMinter — Access Control", function () {
  it("rejects minting from non-operator", async function () {
    const { minter, user1, masterworkHash, proofPolicyHash } =
      await loadFixture(deployFixture);

    await expect(
      minter.connect(user1).mint(
        user1.address,
        masterworkHash,
        proofPolicyHash,
        "ipfs://QmUnauthorized",
        0,
        0,
        ethers.ZeroAddress,
        0
      )
    ).to.revert(ethers);
  });

  it("admin can add new operator", async function () {
    const { minter, admin, user2, OPERATOR_ROLE, masterworkHash, proofPolicyHash } =
      await loadFixture(deployFixture);

    // Grant operator role to user2
    await minter.connect(admin).grantRole(OPERATOR_ROLE, user2.address);

    // user2 can now mint
    await expect(
      minter.connect(user2).mint(
        user2.address,
        masterworkHash,
        proofPolicyHash,
        "ipfs://QmNewOp",
        0,
        0,
        ethers.ZeroAddress,
        0
      )
    ).to.not.revert(ethers);
  });

  it("admin can revoke operator role", async function () {
    const { minter, admin, operator, OPERATOR_ROLE, masterworkHash, proofPolicyHash } =
      await loadFixture(deployFixture);

    // Revoke operator role
    await minter.connect(admin).revokeRole(OPERATOR_ROLE, operator.address);

    // operator can no longer mint
    await expect(
      minter.connect(operator).mint(
        operator.address,
        masterworkHash,
        proofPolicyHash,
        "ipfs://QmRevoked",
        0,
        0,
        ethers.ZeroAddress,
        0
      )
    ).to.revert(ethers);
  });
});
