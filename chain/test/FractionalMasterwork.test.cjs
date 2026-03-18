/**
 * FractionalMasterwork — Hardhat Tests
 *
 * Tests the ERC-1155 multi-token contract for fractional art ownership with DAO governance.
 * Covers:
 * - Fractional listing creation
 * - Share purchase and distribution
 * - Artist masterwork NFT claiming
 * - DAO governance (proposals & voting)
 * - Royalty distribution and withdrawal
 * - Access control and emergency pause
 */

let expect;
let ethers;
let loadFixture;
let time;

before(async function () {
  this.timeout(60000);
  const chai = await import('chai');
  expect = chai.expect;
  const { network } = await import('hardhat');
  const connection = await network.connect();
  ethers = connection.ethers;
  loadFixture = connection.networkHelpers.loadFixture.bind(connection.networkHelpers);
  time = connection.networkHelpers.time;
  // Populate ethers-dependent constants
  MASTERWORK_HASH = ethers.keccak256(ethers.toUtf8Bytes('masterwork-metadata-hash'));
  PRICE_PER_SHARE = ethers.parseEther('0.01');
});

// ── Fixture ──────────────────────────────────────────────────────

async function deployFixture() {
  const [owner, admin, minter, operator, artist, buyer1, buyer2, buyer3] = await ethers.getSigners();

  const FractionalMasterwork = await ethers.getContractFactory('FractionalMasterwork');
  const fractionalMasterwork = await FractionalMasterwork.deploy('ipfs://base-uri/');

  // Grant roles
  const ADMIN_ROLE = await fractionalMasterwork.ADMIN_ROLE();
  const MINTER_ROLE = await fractionalMasterwork.MINTER_ROLE();
  const OPERATOR_ROLE = await fractionalMasterwork.OPERATOR_ROLE();

  await fractionalMasterwork.grantRole(ADMIN_ROLE, admin.address);
  await fractionalMasterwork.grantRole(MINTER_ROLE, minter.address);
  await fractionalMasterwork.grantRole(OPERATOR_ROLE, operator.address);

  return { fractionalMasterwork, owner, admin, minter, operator, artist, buyer1, buyer2, buyer3 };
}

// ── Test Data ──────────────────────────────────────────────────────

let MASTERWORK_HASH;
const TOTAL_SHARES = 10000;
let PRICE_PER_SHARE; // ethers.parseEther('0.01') — set in before()
const ARTIST_ROYALTY_BPS = 1000; // 10%
const PLATFORM_FEE_BPS = 250; // 2.5%
const METADATA_URI = 'ipfs://QmTest123/metadata.json';

// ── Tests ──────────────────────────────────────────────────────────

describe('FractionalMasterwork', function () {
  describe('Fractional Listing Creation', function () {
    it('should create a fractional listing with correct parameters', async function () {
      const { fractionalMasterwork, operator, artist } = await loadFixture(deployFixture);

      const tx = await fractionalMasterwork.connect(operator).createFractionalListing(
        MASTERWORK_HASH,
        TOTAL_SHARES,
        PRICE_PER_SHARE,
        artist.address,
        ARTIST_ROYALTY_BPS,
        PLATFORM_FEE_BPS,
        METADATA_URI,
      );

      const receipt = await tx.wait();
      const event = receipt.logs.find((log) => {
        try {
          return fractionalMasterwork.interface.parseLog(log).name === 'FractionalListingCreated';
        } catch {
          return false;
        }
      });

      expect(event).to.not.be.undefined;

      const parsedEvent = fractionalMasterwork.interface.parseLog(event);
      expect(parsedEvent.args.shareTokenId).to.equal(1);
      expect(parsedEvent.args.masterworkTokenId).to.equal(1000000);

      // Verify listing data
      const listing = await fractionalMasterwork.fractionalListings(1);
      expect(listing.masterworkHash).to.equal(MASTERWORK_HASH);
      expect(listing.totalShares).to.equal(TOTAL_SHARES);
      expect(listing.fullyFunded).to.equal(false);
    });

    it('should reject listing creation by non-operator', async function () {
      const { fractionalMasterwork, buyer1, artist } = await loadFixture(deployFixture);

      await expect(
        fractionalMasterwork.connect(buyer1).createFractionalListing(
          MASTERWORK_HASH,
          TOTAL_SHARES,
          PRICE_PER_SHARE,
          artist.address,
          ARTIST_ROYALTY_BPS,
          PLATFORM_FEE_BPS,
          METADATA_URI,
        ),
      ).to.be.revert(ethers);
    });

    it('should reject invalid total shares', async function () {
      const { fractionalMasterwork, operator, artist } = await loadFixture(deployFixture);

      await expect(
        fractionalMasterwork.connect(operator).createFractionalListing(
          MASTERWORK_HASH,
          0,
          PRICE_PER_SHARE,
          artist.address,
          ARTIST_ROYALTY_BPS,
          PLATFORM_FEE_BPS,
          METADATA_URI,
        ),
      ).to.be.revertedWith('Invalid total shares');
    });
  });

  describe('Share Purchase', function () {
    it('should allow purchasing shares with correct payment', async function () {
      const { fractionalMasterwork, operator, artist, buyer1 } = await loadFixture(deployFixture);

      await fractionalMasterwork.connect(operator).createFractionalListing(
        MASTERWORK_HASH,
        TOTAL_SHARES,
        PRICE_PER_SHARE,
        artist.address,
        ARTIST_ROYALTY_BPS,
        PLATFORM_FEE_BPS,
        METADATA_URI,
      );

      const sharesToBuy = 100;
      const totalCost = PRICE_PER_SHARE * BigInt(sharesToBuy);

      await expect(fractionalMasterwork.connect(buyer1).purchaseShares(1, sharesToBuy, { value: totalCost }))
        .to.emit(fractionalMasterwork, 'SharesPurchased')
        .withArgs(1, buyer1.address, sharesToBuy, totalCost);

      const balance = await fractionalMasterwork.balanceOf(buyer1.address, 1);
      expect(balance).to.equal(sharesToBuy);
    });

    it('should reject insufficient payment', async function () {
      const { fractionalMasterwork, operator, artist, buyer1 } = await loadFixture(deployFixture);

      await fractionalMasterwork.connect(operator).createFractionalListing(
        MASTERWORK_HASH,
        TOTAL_SHARES,
        PRICE_PER_SHARE,
        artist.address,
        ARTIST_ROYALTY_BPS,
        PLATFORM_FEE_BPS,
        METADATA_URI,
      );

      const sharesToBuy = 100;
      const totalCost = PRICE_PER_SHARE * BigInt(sharesToBuy);
      const insufficientPayment = totalCost - ethers.parseEther('0.001');

      await expect(
        fractionalMasterwork.connect(buyer1).purchaseShares(1, sharesToBuy, { value: insufficientPayment }),
      ).to.be.revertedWith('Insufficient payment');
    });

    it('should mark listing as fully funded when all shares sold', async function () {
      const { fractionalMasterwork, operator, artist, buyer1 } = await loadFixture(deployFixture);

      await fractionalMasterwork.connect(operator).createFractionalListing(
        MASTERWORK_HASH,
        TOTAL_SHARES,
        PRICE_PER_SHARE,
        artist.address,
        ARTIST_ROYALTY_BPS,
        PLATFORM_FEE_BPS,
        METADATA_URI,
      );

      const totalCost = PRICE_PER_SHARE * BigInt(TOTAL_SHARES);

      await expect(fractionalMasterwork.connect(buyer1).purchaseShares(1, TOTAL_SHARES, { value: totalCost }))
        .to.emit(fractionalMasterwork, 'ListingFullyFunded')
        .withArgs(1, totalCost);

      const listing = await fractionalMasterwork.fractionalListings(1);
      expect(listing.fullyFunded).to.equal(true);
    });
  });

  describe('Artist Claims Masterwork NFT', function () {
    it('should allow artist to claim masterwork NFT after fully funded', async function () {
      const { fractionalMasterwork, operator, artist, buyer1 } = await loadFixture(deployFixture);

      await fractionalMasterwork.connect(operator).createFractionalListing(
        MASTERWORK_HASH,
        TOTAL_SHARES,
        PRICE_PER_SHARE,
        artist.address,
        ARTIST_ROYALTY_BPS,
        PLATFORM_FEE_BPS,
        METADATA_URI,
      );

      const totalCost = PRICE_PER_SHARE * BigInt(TOTAL_SHARES);
      await fractionalMasterwork.connect(buyer1).purchaseShares(1, TOTAL_SHARES, { value: totalCost });

      await expect(fractionalMasterwork.connect(artist).claimMasterwork(1))
        .to.emit(fractionalMasterwork, 'MasterworkClaimed')
        .withArgs(1000000, artist.address);

      const balance = await fractionalMasterwork.balanceOf(artist.address, 1000000);
      expect(balance).to.equal(1);
    });

    it('should reject claim before fully funded', async function () {
      const { fractionalMasterwork, operator, artist } = await loadFixture(deployFixture);

      await fractionalMasterwork.connect(operator).createFractionalListing(
        MASTERWORK_HASH,
        TOTAL_SHARES,
        PRICE_PER_SHARE,
        artist.address,
        ARTIST_ROYALTY_BPS,
        PLATFORM_FEE_BPS,
        METADATA_URI,
      );

      await expect(fractionalMasterwork.connect(artist).claimMasterwork(1)).to.be.revertedWith(
        'Listing not fully funded',
      );
    });

    it('should reject claim by non-artist', async function () {
      const { fractionalMasterwork, operator, artist, buyer1 } = await loadFixture(deployFixture);

      await fractionalMasterwork.connect(operator).createFractionalListing(
        MASTERWORK_HASH,
        TOTAL_SHARES,
        PRICE_PER_SHARE,
        artist.address,
        ARTIST_ROYALTY_BPS,
        PLATFORM_FEE_BPS,
        METADATA_URI,
      );

      const totalCost = PRICE_PER_SHARE * BigInt(TOTAL_SHARES);
      await fractionalMasterwork.connect(buyer1).purchaseShares(1, TOTAL_SHARES, { value: totalCost });

      await expect(fractionalMasterwork.connect(buyer1).claimMasterwork(1)).to.be.revertedWith('Not the artist');
    });
  });

  describe('DAO Governance: Proposals & Voting', function () {
    it('should create a proposal', async function () {
      const { fractionalMasterwork, operator, artist, buyer1, buyer2 } = await loadFixture(deployFixture);

      // Create and fully fund listing
      await fractionalMasterwork.connect(operator).createFractionalListing(
        MASTERWORK_HASH,
        TOTAL_SHARES,
        PRICE_PER_SHARE,
        artist.address,
        ARTIST_ROYALTY_BPS,
        PLATFORM_FEE_BPS,
        METADATA_URI,
      );

      const totalCost = PRICE_PER_SHARE * BigInt(TOTAL_SHARES);
      await fractionalMasterwork.connect(buyer1).purchaseShares(1, 5000, { value: PRICE_PER_SHARE * BigInt(5000) });
      await fractionalMasterwork.connect(buyer2).purchaseShares(1, 5000, { value: PRICE_PER_SHARE * BigInt(5000) });

      const proposalData = ethers.AbiCoder.defaultAbiCoder().encode(['string', 'uint256'], ['MOMA', ethers.parseEther('50000')]);
      const votingPeriod = 7 * 24 * 60 * 60; // 7 days

      await expect(
        fractionalMasterwork
          .connect(operator)
          .createProposal(1, 0, 'Loan artwork to MOMA for 6 months', proposalData, votingPeriod),
      ).to.emit(fractionalMasterwork, 'ProposalCreated');

      const proposal = await fractionalMasterwork.proposals(1);
      expect(proposal.shareTokenId).to.equal(1);
      expect(proposal.executed).to.equal(false);
    });

    it('should allow shareholders to cast votes', async function () {
      const { fractionalMasterwork, operator, artist, buyer1, buyer2 } = await loadFixture(deployFixture);

      // Setup
      await fractionalMasterwork.connect(operator).createFractionalListing(
        MASTERWORK_HASH,
        TOTAL_SHARES,
        PRICE_PER_SHARE,
        artist.address,
        ARTIST_ROYALTY_BPS,
        PLATFORM_FEE_BPS,
        METADATA_URI,
      );

      await fractionalMasterwork.connect(buyer1).purchaseShares(1, 6000, { value: PRICE_PER_SHARE * BigInt(6000) });
      await fractionalMasterwork.connect(buyer2).purchaseShares(1, 4000, { value: PRICE_PER_SHARE * BigInt(4000) });

      const proposalData = ethers.AbiCoder.defaultAbiCoder().encode(['string'], ['Test']);
      await fractionalMasterwork
        .connect(operator)
        .createProposal(1, 0, 'Test proposal', proposalData, 7 * 24 * 60 * 60);

      await expect(fractionalMasterwork.connect(buyer1).castVote(1, true))
        .to.emit(fractionalMasterwork, 'VoteCast')
        .withArgs(1, buyer1.address, 6000, true);

      const proposal = await fractionalMasterwork.proposals(1);
      expect(proposal.votesFor).to.equal(6000);
    });

    it('should reject double voting', async function () {
      const { fractionalMasterwork, operator, artist, buyer1, buyer2 } = await loadFixture(deployFixture);

      // Setup
      await fractionalMasterwork.connect(operator).createFractionalListing(
        MASTERWORK_HASH,
        TOTAL_SHARES,
        PRICE_PER_SHARE,
        artist.address,
        ARTIST_ROYALTY_BPS,
        PLATFORM_FEE_BPS,
        METADATA_URI,
      );

      await fractionalMasterwork.connect(buyer1).purchaseShares(1, TOTAL_SHARES, {
        value: PRICE_PER_SHARE * BigInt(TOTAL_SHARES),
      });

      const proposalData = ethers.AbiCoder.defaultAbiCoder().encode(['string'], ['Test']);
      await fractionalMasterwork
        .connect(operator)
        .createProposal(1, 0, 'Test proposal', proposalData, 7 * 24 * 60 * 60);

      await fractionalMasterwork.connect(buyer1).castVote(1, true);

      await expect(fractionalMasterwork.connect(buyer1).castVote(1, false)).to.be.revertedWith('Already voted');
    });

    it('should execute proposal after voting period', async function () {
      const { fractionalMasterwork, operator, artist, buyer1, buyer2 } = await loadFixture(deployFixture);

      // Setup
      await fractionalMasterwork.connect(operator).createFractionalListing(
        MASTERWORK_HASH,
        TOTAL_SHARES,
        PRICE_PER_SHARE,
        artist.address,
        ARTIST_ROYALTY_BPS,
        PLATFORM_FEE_BPS,
        METADATA_URI,
      );

      await fractionalMasterwork.connect(buyer1).purchaseShares(1, 6000, { value: PRICE_PER_SHARE * BigInt(6000) });
      await fractionalMasterwork.connect(buyer2).purchaseShares(1, 4000, { value: PRICE_PER_SHARE * BigInt(4000) });

      const proposalData = ethers.AbiCoder.defaultAbiCoder().encode(['string'], ['Test']);
      await fractionalMasterwork
        .connect(operator)
        .createProposal(1, 0, 'Test proposal', proposalData, 7 * 24 * 60 * 60);

      await fractionalMasterwork.connect(buyer1).castVote(1, true);

      // Fast forward time
      await time.increase(7 * 24 * 60 * 60 + 1);

      await expect(fractionalMasterwork.connect(operator).executeProposal(1))
        .to.emit(fractionalMasterwork, 'ProposalExecuted')
        .withArgs(1, true);
    });
  });

  describe('Royalty Distribution & Withdrawal', function () {
    it('should allow operator to distribute additional royalties', async function () {
      const { fractionalMasterwork, operator, artist, buyer1 } = await loadFixture(deployFixture);

      await fractionalMasterwork.connect(operator).createFractionalListing(
        MASTERWORK_HASH,
        TOTAL_SHARES,
        PRICE_PER_SHARE,
        artist.address,
        ARTIST_ROYALTY_BPS,
        PLATFORM_FEE_BPS,
        METADATA_URI,
      );

      await fractionalMasterwork.connect(buyer1).purchaseShares(1, TOTAL_SHARES, {
        value: PRICE_PER_SHARE * BigInt(TOTAL_SHARES),
      });

      const royaltyAmount = ethers.parseEther('10');

      await expect(fractionalMasterwork.connect(operator).distributeRoyalties(1, { value: royaltyAmount }))
        .to.emit(fractionalMasterwork, 'RoyaltiesDistributed')
        .withArgs(1, royaltyAmount);
    });

    it('should allow shareholders to withdraw proportional royalties', async function () {
      const { fractionalMasterwork, operator, artist, buyer1 } = await loadFixture(deployFixture);

      await fractionalMasterwork.connect(operator).createFractionalListing(
        MASTERWORK_HASH,
        TOTAL_SHARES,
        PRICE_PER_SHARE,
        artist.address,
        ARTIST_ROYALTY_BPS,
        PLATFORM_FEE_BPS,
        METADATA_URI,
      );

      await fractionalMasterwork.connect(buyer1).purchaseShares(1, TOTAL_SHARES, {
        value: PRICE_PER_SHARE * BigInt(TOTAL_SHARES),
      });

      const royaltyAmount = ethers.parseEther('10');
      await fractionalMasterwork.connect(operator).distributeRoyalties(1, { value: royaltyAmount });

      await expect(fractionalMasterwork.connect(buyer1).withdrawRoyalties(1))
        .to.emit(fractionalMasterwork, 'RoyaltiesWithdrawn')
        .withArgs(1, buyer1.address, await fractionalMasterwork.getWithdrawableRoyalties(1, buyer1.address));
    });
  });

  describe('Pause & Emergency Functions', function () {
    it('should allow admin to pause contract', async function () {
      const { fractionalMasterwork, admin, operator, artist, buyer1 } = await loadFixture(deployFixture);

      await fractionalMasterwork.connect(operator).createFractionalListing(
        MASTERWORK_HASH,
        TOTAL_SHARES,
        PRICE_PER_SHARE,
        artist.address,
        ARTIST_ROYALTY_BPS,
        PLATFORM_FEE_BPS,
        METADATA_URI,
      );

      await fractionalMasterwork.connect(admin).pause();

      await expect(
        fractionalMasterwork.connect(buyer1).purchaseShares(1, 100, { value: PRICE_PER_SHARE * BigInt(100) }),
      ).to.be.revert(ethers);
    });

    it('should allow admin to unpause contract', async function () {
      const { fractionalMasterwork, admin, operator, artist, buyer1 } = await loadFixture(deployFixture);

      await fractionalMasterwork.connect(operator).createFractionalListing(
        MASTERWORK_HASH,
        TOTAL_SHARES,
        PRICE_PER_SHARE,
        artist.address,
        ARTIST_ROYALTY_BPS,
        PLATFORM_FEE_BPS,
        METADATA_URI,
      );

      await fractionalMasterwork.connect(admin).pause();
      await fractionalMasterwork.connect(admin).unpause();

      await expect(
        fractionalMasterwork.connect(buyer1).purchaseShares(1, 100, { value: PRICE_PER_SHARE * BigInt(100) }),
      ).to.not.be.revert(ethers);
    });
  });
});
