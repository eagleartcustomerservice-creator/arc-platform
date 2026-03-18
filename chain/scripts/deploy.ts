/**
 * Deployment Script: ARC Smart Contracts
 *
 * Deploys the complete ARC tokenization stack:
 * 1. ArcMasterworks (ERC721 + ERC2981 + provenance)
 * 2. ArcMinter (controlled minting gateway)
 * 3. RoyaltySplitter (optional, for artist + platform split)
 * 4. CertificateRegistry (optical precision certificate anchoring)
 *
 * Usage:
 * npx hardhat run chain/scripts/deploy.ts --network amoy
 * npx hardhat run chain/scripts/deploy.ts --network polygon
 */

import { ethers } from "hardhat";
import * as fs from "fs";
import * as path from "path";

async function main() {
  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();

  console.log("\n" + "=".repeat(80));
  console.log("ARC SMART CONTRACT DEPLOYMENT");
  console.log("=".repeat(80));
  console.log(`\nDeploying to network: ${network.name} (chainId: ${network.chainId})`);
  console.log(`Deployer address: ${deployer.address}`);
  console.log(`Deployer balance: ${ethers.formatEther(await ethers.provider.getBalance(deployer.address))} ETH\n`);

  // ==========================================================================
  // CONFIGURATION
  // ==========================================================================

  // Enforce required env vars for non-local deployments
  const isLocalDeploy = ['localhost', 'hardhat'].includes(network.name);

  const PLATFORM_TREASURY = process.env.PLATFORM_TREASURY_ADDRESS;
  const ARTIST_ADDRESS = process.env.ARTIST_ADDRESS;

  if (!isLocalDeploy) {
    if (!PLATFORM_TREASURY) {
      throw new Error(
        'PLATFORM_TREASURY_ADDRESS env var is required for non-local deployments. ' +
        'Set this to the platform treasury wallet that receives royalty payments.'
      );
    }
    if (!ARTIST_ADDRESS) {
      throw new Error(
        'ARTIST_ADDRESS env var is required for non-local deployments. ' +
        'Set this to the artist wallet for the royalty splitter.'
      );
    }
  }

  const config = {
    // NFT contract config
    name: "EFA-ARC Masterworks",
    symbol: "ARCMW",

    // Default royalty: 10% (1000 basis points)
    defaultRoyaltyBps: 1000,

    // Admin (deployer initially, can be transferred later)
    admin: deployer.address,

    // Default royalty receiver (platform treasury or deployer for local)
    defaultRoyaltyReceiver: PLATFORM_TREASURY || deployer.address,

    // Artist/Platform split for royalty splitter
    artistAddress: ARTIST_ADDRESS || deployer.address,
    artistShare: 70, // 70%
    platformShare: 30, // 30%
  };

  console.log("Configuration:");
  console.log(`  Name: ${config.name}`);
  console.log(`  Symbol: ${config.symbol}`);
  console.log(`  Default Royalty: ${config.defaultRoyaltyBps / 100}%`);
  console.log(`  Admin: ${config.admin}`);
  console.log(`  Default Royalty Receiver: ${config.defaultRoyaltyReceiver}\n`);

  // ==========================================================================
  // DEPLOY ArcMasterworks
  // ==========================================================================

  console.log("Deploying ArcMasterworks...");
  const Masterworks = await ethers.getContractFactory("ArcMasterworks");
  const masterworks = await Masterworks.deploy(
    config.name,
    config.symbol,
    config.admin,
    config.defaultRoyaltyReceiver,
    config.defaultRoyaltyBps
  );

  await masterworks.waitForDeployment();
  const masterworksAddress = await masterworks.getAddress();

  console.log(`✅ ArcMasterworks deployed: ${masterworksAddress}\n`);

  // ==========================================================================
  // DEPLOY ArcMinter
  // ==========================================================================

  console.log("Deploying ArcMinter...");
  const Minter = await ethers.getContractFactory("ArcMinter");
  const minter = await Minter.deploy(config.admin, masterworks);

  await minter.waitForDeployment();
  const minterAddress = await minter.getAddress();

  console.log(`✅ ArcMinter deployed: ${minterAddress}\n`);

  // ==========================================================================
  // GRANT MINTER ROLE
  // ==========================================================================

  console.log("Granting MINTER_ROLE to ArcMinter...");
  const MINTER_ROLE = await masterworks.MINTER_ROLE();
  const grantTx = await masterworks.grantRole(MINTER_ROLE, minterAddress);
  await grantTx.wait();

  console.log(`✅ MINTER_ROLE granted\n`);

  // ==========================================================================
  // DEPLOY RoyaltySplitter (Optional)
  // ==========================================================================

  let splitterAddress: string | null = null;

  if (config.artistAddress !== deployer.address) {
    console.log("Deploying RoyaltySplitter...");
    const Splitter = await ethers.getContractFactory("RoyaltySplitter");
    const splitter = await Splitter.deploy(
      [config.artistAddress, deployer.address],
      [config.artistShare, config.platformShare]
    );

    await splitter.waitForDeployment();
    splitterAddress = await splitter.getAddress();

    console.log(`✅ RoyaltySplitter deployed: ${splitterAddress}`);
    console.log(`   Artist (${config.artistShare}%): ${config.artistAddress}`);
    console.log(`   Platform (${config.platformShare}%): ${deployer.address}\n`);
  } else {
    console.log("⚠️  Skipping RoyaltySplitter (same artist and deployer address)\n");
  }

  // ==========================================================================
  // DEPLOY CertificateRegistry
  // ==========================================================================

  console.log("Deploying CertificateRegistry...");
  const Registry = await ethers.getContractFactory("CertificateRegistry");
  const registry = await Registry.deploy();

  await registry.waitForDeployment();
  const registryAddress = await registry.getAddress();

  console.log(`✅ CertificateRegistry deployed: ${registryAddress}\n`);

  // Grant ISSUER_ROLE and REVOKER_ROLE to deployer
  console.log("Granting ISSUER_ROLE and REVOKER_ROLE to deployer...");
  const ISSUER_ROLE = await registry.ISSUER_ROLE();
  const REVOKER_ROLE = await registry.REVOKER_ROLE();

  const grantIssuerTx = await registry.grantRole(ISSUER_ROLE, deployer.address);
  await grantIssuerTx.wait();

  const grantRevokerTx = await registry.grantRole(REVOKER_ROLE, deployer.address);
  await grantRevokerTx.wait();

  console.log(`✅ Roles granted to deployer\n`);

  // ==========================================================================
  // SAVE DEPLOYMENT INFO
  // ==========================================================================

  const deployment = {
    network: network.name,
    chainId: Number(network.chainId),
    deployer: deployer.address,
    timestamp: new Date().toISOString(),
    contracts: {
      ArcMasterworks: {
        address: masterworksAddress,
        name: config.name,
        symbol: config.symbol,
        defaultRoyaltyBps: config.defaultRoyaltyBps,
        defaultRoyaltyReceiver: config.defaultRoyaltyReceiver,
      },
      ArcMinter: {
        address: minterAddress,
        operator: config.admin,
      },
      RoyaltySplitter: splitterAddress ? {
        address: splitterAddress,
        artistAddress: config.artistAddress,
        artistShare: config.artistShare,
        platformShare: config.platformShare,
      } : null,
      CertificateRegistry: {
        address: registryAddress,
        issuer: deployer.address,
        revoker: deployer.address,
      },
    },
  };

  const deploymentsDir = path.join(__dirname, "../deployments");
  if (!fs.existsSync(deploymentsDir)) {
    fs.mkdirSync(deploymentsDir, { recursive: true });
  }

  const deploymentFile = path.join(
    deploymentsDir,
    `${network.name}-${network.chainId}.json`
  );

  fs.writeFileSync(deploymentFile, JSON.stringify(deployment, null, 2));

  console.log("=".repeat(80));
  console.log("DEPLOYMENT COMPLETE");
  console.log("=".repeat(80));
  console.log(`\nDeployment info saved to: ${deploymentFile}`);
  console.log("\nContract Addresses:");
  console.log(`  ArcMasterworks: ${masterworksAddress}`);
  console.log(`  ArcMinter: ${minterAddress}`);
  if (splitterAddress) {
    console.log(`  RoyaltySplitter: ${splitterAddress}`);
  }
  console.log(`  CertificateRegistry: ${registryAddress}`);

  console.log("\nNext Steps:");
  console.log("1. Verify contracts on block explorer:");
  console.log(`   npx hardhat verify --network ${network.name} ${masterworksAddress} "${config.name}" "${config.symbol}" ${config.admin} ${config.defaultRoyaltyReceiver} ${config.defaultRoyaltyBps}`);
  console.log(`   npx hardhat verify --network ${network.name} ${minterAddress} ${config.admin} ${masterworksAddress}`);
  console.log(`   npx hardhat verify --network ${network.name} ${registryAddress}`);
  console.log("2. Update backend config with contract addresses:");
  console.log(`   ARC_MASTERWORKS_ADDRESS=${masterworksAddress}`);
  console.log(`   ARC_MINTER_ADDRESS=${minterAddress}`);
  console.log(`   CERTIFICATE_REGISTRY_ADDRESS=${registryAddress}`);
  console.log("3. Grant OPERATOR_ROLE to backend minting service");
  console.log("4. Grant ISSUER_ROLE to backend certification service");
  console.log("5. Test mint via ArcMinter.mint()");
  console.log("6. Test certificate anchoring via CertificateRegistry.anchorCertificate()");
  console.log("\n");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
