// Check wallet balance on Mumbai testnet
async function main() {
  const [deployer] = await ethers.getSigners();
  const balance = await ethers.provider.getBalance(deployer.address);

  console.log("Wallet Address:", deployer.address);
  console.log("Balance:", ethers.formatEther(balance), "MATIC");

  if (balance === 0n) {
    console.log("\n⚠️  WARNING: No MATIC in wallet!");
    console.log("Get free testnet MATIC from: https://faucet.polygon.technology/");
  } else {
    console.log("\n✅ Wallet has MATIC - ready to deploy!");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
