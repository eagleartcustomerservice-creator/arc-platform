// Deploy EFA-ARC NFT contract to Polygon Mumbai testnet
// Usage: npx hardhat run scripts/deploy.js --network mumbai

async function main() {
  console.log("Deploying EFANFT contract...\n");

  const [deployer] = await ethers.getSigners();

  console.log("Deploying with account:", deployer.address);
  console.log("Account balance:", (await ethers.provider.getBalance(deployer.address)).toString());

  // Get contract factory
  const EFANFT = await ethers.getContractFactory("EFANFT");

  // Deploy contract
  // Constructor args: initialOwner, royaltyRecipient (both use deployer address)
  console.log("\nDeploying contract...");
  const nft = await EFANFT.deploy(
    deployer.address,  // owner (platform wallet)
    deployer.address   // royalty recipient (platform wallet)
  );

  await nft.waitForDeployment();

  const contractAddress = await nft.getAddress();

  console.log("\n✅ EFANFT deployed successfully!");
  console.log("Contract address:", contractAddress);
  console.log("Owner:", await nft.owner());
  console.log("Royalty recipient:", await nft.royaltyRecipient());
  console.log("Royalty basis points:", (await nft.royaltyBasisPoints()).toString(), "(10%)");

  console.log("\n📋 Next steps:");
  console.log("1. Verify contract on PolygonScan:");
  console.log(`   npx hardhat verify --network mumbai ${contractAddress} ${deployer.address} ${deployer.address}`);
  console.log("\n2. Update .env with:");
  console.log(`   NFT_CONTRACT_ADDRESS=${contractAddress}`);
  console.log("   BLOCKCHAIN_ENABLED=true");
  console.log("\n3. Test mint:");
  console.log(`   POST /blockchain/mint/:token_id`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
