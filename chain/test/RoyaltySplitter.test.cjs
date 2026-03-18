/**
 * RoyaltySplitter — Hardhat Tests
 *
 * Tests the royalty payment splitter for ERC-2981 distributions.
 * Covers:
 * - Deployment and share configuration
 * - Payment reception
 * - Proportional fund release
 * - Edge cases (zero shares, duplicate payees)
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
  const [deployer, artist, platform, user1] = await ethers.getSigners();

  const RoyaltySplitter = await ethers.getContractFactory("RoyaltySplitter");
  const splitter = await RoyaltySplitter.deploy(
    [artist.address, platform.address],
    [70, 30] // 70% artist, 30% platform
  );

  return { splitter, deployer, artist, platform, user1 };
}

// ── Deployment Tests ─────────────────────────────────────────────

describe("RoyaltySplitter — Deployment", function () {
  it("records correct total shares", async function () {
    const { splitter } = await loadFixture(deployFixture);
    expect(await splitter.totalShares()).to.equal(100n);
  });

  it("records correct shares per payee", async function () {
    const { splitter, artist, platform } = await loadFixture(deployFixture);
    expect(await splitter.shares(artist.address)).to.equal(70n);
    expect(await splitter.shares(platform.address)).to.equal(30n);
  });

  it("stores payee addresses correctly", async function () {
    const { splitter, artist, platform } = await loadFixture(deployFixture);
    expect(await splitter.payee(0)).to.equal(artist.address);
    expect(await splitter.payee(1)).to.equal(platform.address);
    expect(await splitter.payeeCount()).to.equal(2n);
  });

  it("rejects empty payee list", async function () {
    const RoyaltySplitter = await ethers.getContractFactory("RoyaltySplitter");
    await expect(RoyaltySplitter.deploy([], [])).to.be.revertedWith("NO_PAYEES");
  });

  it("rejects mismatched payees/shares length", async function () {
    const [a, b] = await ethers.getSigners();
    const RoyaltySplitter = await ethers.getContractFactory("RoyaltySplitter");
    await expect(
      RoyaltySplitter.deploy([a.address, b.address], [50])
    ).to.be.revertedWith("PAYEES_SHARES_MISMATCH");
  });

  it("rejects zero address payee", async function () {
    const [a] = await ethers.getSigners();
    const RoyaltySplitter = await ethers.getContractFactory("RoyaltySplitter");
    await expect(
      RoyaltySplitter.deploy([ethers.ZeroAddress], [50])
    ).to.be.revertedWith("ZERO_ADDRESS");
  });

  it("rejects zero shares", async function () {
    const [a] = await ethers.getSigners();
    const RoyaltySplitter = await ethers.getContractFactory("RoyaltySplitter");
    await expect(
      RoyaltySplitter.deploy([a.address], [0])
    ).to.be.revertedWith("ZERO_SHARES");
  });

  it("rejects duplicate payees", async function () {
    const [a] = await ethers.getSigners();
    const RoyaltySplitter = await ethers.getContractFactory("RoyaltySplitter");
    await expect(
      RoyaltySplitter.deploy([a.address, a.address], [50, 50])
    ).to.be.revertedWith("DUPLICATE_PAYEE");
  });
});

// ── Payment Tests ────────────────────────────────────────────────

describe("RoyaltySplitter — Payments", function () {
  it("receives ETH and emits PaymentReceived", async function () {
    const { splitter, user1 } = await loadFixture(deployFixture);

    const amount = ethers.parseEther("1.0");
    await expect(
      user1.sendTransaction({ to: await splitter.getAddress(), value: amount })
    )
      .to.emit(splitter, "PaymentReceived")
      .withArgs(user1.address, amount);
  });

  it("splits funds 70/30 on release", async function () {
    const { splitter, artist, platform, user1 } = await loadFixture(deployFixture);

    // Send 1 ETH to splitter
    const amount = ethers.parseEther("1.0");
    await user1.sendTransaction({ to: await splitter.getAddress(), value: amount });

    // Release artist's share (70%)
    const artistBalanceBefore = await ethers.provider.getBalance(artist.address);
    const tx1 = await splitter.release(artist.address);
    const receipt1 = await tx1.wait();
    const artistBalanceAfter = await ethers.provider.getBalance(artist.address);

    const expectedArtistShare = ethers.parseEther("0.7");
    expect(artistBalanceAfter - artistBalanceBefore).to.equal(expectedArtistShare);

    // Release platform's share (30%)
    const platformBalanceBefore = await ethers.provider.getBalance(platform.address);
    await splitter.release(platform.address);
    const platformBalanceAfter = await ethers.provider.getBalance(platform.address);

    const expectedPlatformShare = ethers.parseEther("0.3");
    expect(platformBalanceAfter - platformBalanceBefore).to.equal(expectedPlatformShare);
  });

  it("emits PaymentReleased on release", async function () {
    const { splitter, artist, user1 } = await loadFixture(deployFixture);

    const amount = ethers.parseEther("1.0");
    await user1.sendTransaction({ to: await splitter.getAddress(), value: amount });

    await expect(splitter.release(artist.address))
      .to.emit(splitter, "PaymentReleased")
      .withArgs(artist.address, ethers.parseEther("0.7"));
  });

  it("reverts release for non-payee", async function () {
    const { splitter, user1 } = await loadFixture(deployFixture);

    const amount = ethers.parseEther("1.0");
    await user1.sendTransaction({ to: await splitter.getAddress(), value: amount });

    await expect(splitter.release(user1.address)).to.be.revertedWith("NOT_A_PAYEE");
  });

  it("reverts release when no payment due", async function () {
    const { splitter, artist } = await loadFixture(deployFixture);

    // No funds sent to splitter
    await expect(splitter.release(artist.address)).to.be.revertedWith("NO_PAYMENT_DUE");
  });

  it("handles multiple payment rounds", async function () {
    const { splitter, artist, platform, user1 } = await loadFixture(deployFixture);

    // First payment: 1 ETH
    await user1.sendTransaction({
      to: await splitter.getAddress(),
      value: ethers.parseEther("1.0"),
    });

    // Release artist share from first payment
    await splitter.release(artist.address);

    // Second payment: 2 ETH
    await user1.sendTransaction({
      to: await splitter.getAddress(),
      value: ethers.parseEther("2.0"),
    });

    // Release artist share from second payment
    const artistBalanceBefore = await ethers.provider.getBalance(artist.address);
    await splitter.release(artist.address);
    const artistBalanceAfter = await ethers.provider.getBalance(artist.address);

    // Second release should be 70% of 2 ETH = 1.4 ETH
    expect(artistBalanceAfter - artistBalanceBefore).to.equal(ethers.parseEther("1.4"));

    // Platform hasn't claimed yet — should get 30% of total 3 ETH = 0.9 ETH
    const platformBalanceBefore = await ethers.provider.getBalance(platform.address);
    await splitter.release(platform.address);
    const platformBalanceAfter = await ethers.provider.getBalance(platform.address);

    expect(platformBalanceAfter - platformBalanceBefore).to.equal(ethers.parseEther("0.9"));
  });

  it("tracks totalReleased correctly", async function () {
    const { splitter, artist, platform, user1 } = await loadFixture(deployFixture);

    await user1.sendTransaction({
      to: await splitter.getAddress(),
      value: ethers.parseEther("1.0"),
    });

    expect(await splitter.totalReleased()).to.equal(0n);

    await splitter.release(artist.address);
    expect(await splitter.totalReleased()).to.equal(ethers.parseEther("0.7"));

    await splitter.release(platform.address);
    expect(await splitter.totalReleased()).to.equal(ethers.parseEther("1.0"));
  });
});
