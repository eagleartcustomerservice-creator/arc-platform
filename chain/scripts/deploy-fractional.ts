/**
 * Deploy FractionalMasterwork Contract
 *
 * Deploys the FractionalMasterwork ERC-1155 contract for fractional art ownership.
 * Supports Polygon Amoy (testnet) and Polygon Mainnet.
 *
 * Usage:
 *   npx hardhat run scripts/deploy-fractional.ts --network amoy
 *   npx hardhat run scripts/deploy-fractional.ts --network polygon
 */

import { ethers, network } from 'hardhat';
import * as fs from 'fs';
import * as path from 'path';

async function main() {
  console.log('🚀 Deploying FractionalMasterwork contract...');
  console.log(`Network: ${network.name}`);

  const [deployer] = await ethers.getSigners();
  console.log(`Deployer address: ${deployer.address}`);

  const balance = await ethers.provider.getBalance(deployer.address);
  console.log(`Deployer balance: ${ethers.formatEther(balance)} ${network.name === 'polygon' ? 'MATIC' : 'ETH'}`);

  // Deploy FractionalMasterwork
  console.log('\n📝 Deploying FractionalMasterwork...');
  const FractionalMasterwork = await ethers.getContractFactory('FractionalMasterwork');

  // Base URI for metadata (IPFS gateway)
  const baseURI = process.env.FRACTIONAL_BASE_URI || 'ipfs://';

  const fractionalMasterwork = await FractionalMasterwork.deploy(baseURI);
  await fractionalMasterwork.waitForDeployment();

  const fractionalAddress = await fractionalMasterwork.getAddress();
  console.log(`✅ FractionalMasterwork deployed to: ${fractionalAddress}`);

  // Get role constants
  const ADMIN_ROLE = await fractionalMasterwork.ADMIN_ROLE();
  const MINTER_ROLE = await fractionalMasterwork.MINTER_ROLE();
  const OPERATOR_ROLE = await fractionalMasterwork.OPERATOR_ROLE();

  console.log('\n🔑 Role Configuration:');
  console.log(`ADMIN_ROLE: ${ADMIN_ROLE}`);
  console.log(`MINTER_ROLE: ${MINTER_ROLE}`);
  console.log(`OPERATOR_ROLE: ${OPERATOR_ROLE}`);

  // Grant OPERATOR_ROLE to platform operator address (if specified)
  const operatorAddress = process.env.OPERATOR_ADDRESS;
  if (operatorAddress) {
    console.log(`\n👤 Granting OPERATOR_ROLE to: ${operatorAddress}`);
    const tx = await fractionalMasterwork.grantRole(OPERATOR_ROLE, operatorAddress);
    await tx.wait();
    console.log('✅ OPERATOR_ROLE granted');
  } else {
    console.log('\n⚠️  No OPERATOR_ADDRESS specified. Deployer has all roles.');
  }

  // Save deployment info
  const deploymentInfo = {
    network: network.name,
    chainId: (await ethers.provider.getNetwork()).chainId.toString(),
    contractAddress: fractionalAddress,
    deployer: deployer.address,
    blockNumber: (await ethers.provider.getBlockNumber()).toString(),
    timestamp: new Date().toISOString(),
    baseURI,
    roles: {
      ADMIN_ROLE,
      MINTER_ROLE,
      OPERATOR_ROLE,
    },
    operatorAddress: operatorAddress || null,
  };

  // Save to deployments directory
  const deploymentsDir = path.join(__dirname, '../deployments');
  if (!fs.existsSync(deploymentsDir)) {
    fs.mkdirSync(deploymentsDir, { recursive: true });
  }

  const deploymentFile = path.join(deploymentsDir, `fractional-masterwork-${network.name}.json`);
  fs.writeFileSync(deploymentFile, JSON.stringify(deploymentInfo, null, 2));
  console.log(`\n💾 Deployment info saved to: ${deploymentFile}`);

  // Display summary
  console.log('\n' + '='.repeat(80));
  console.log('DEPLOYMENT SUMMARY');
  console.log('='.repeat(80));
  console.log(`Network: ${network.name}`);
  console.log(`Chain ID: ${deploymentInfo.chainId}`);
  console.log(`Contract: ${fractionalAddress}`);
  console.log(`Deployer: ${deployer.address}`);
  console.log(`Operator: ${operatorAddress || 'None (deployer has all roles)'}`);
  console.log('='.repeat(80));

  // Verification instructions
  if (network.name === 'polygon' || network.name === 'amoy') {
    console.log('\n🔍 To verify on PolygonScan:');
    console.log(`npx hardhat verify --network ${network.name} ${fractionalAddress} "${baseURI}"`);
  }

  // Configuration instructions
  console.log('\n⚙️  Backend Configuration:');
  console.log('Add to your .env file:');
  console.log(`FRACTIONAL_MASTERWORK_ADDRESS=${fractionalAddress}`);
  console.log(`FRACTIONAL_MASTERWORK_NETWORK=${network.name}`);
  console.log(`FRACTIONAL_BLOCKCHAIN_ENABLED=true`);

  // Post-deployment checklist
  console.log('\n📋 Post-Deployment Checklist:');
  console.log('  [ ] Verify contract on PolygonScan');
  console.log('  [ ] Update backend .env with contract address');
  console.log('  [ ] Grant OPERATOR_ROLE to backend operator wallet');
  console.log('  [ ] Test listing creation via backend API');
  console.log('  [ ] Test share purchase flow');
  console.log('  [ ] Test DAO governance (proposal creation & voting)');
  console.log('  [ ] Monitor operator wallet balance (maintain > 1 MATIC)');

  console.log('\n✅ Deployment complete!\n');
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('❌ Deployment failed:');
    console.error(error);
    process.exit(1);
  });
