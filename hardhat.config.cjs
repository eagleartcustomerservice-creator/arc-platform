require('dotenv').config();
const path = require('node:path');

// Contract plugins are installed under /chain to keep root dev deps clean.
// Load from that location when available.
for (const plugin of [
  '@nomicfoundation/hardhat-ethers',
  '@nomicfoundation/hardhat-ethers-chai-matchers',
  '@nomicfoundation/hardhat-mocha',
]) {
  try {
    require(path.join(__dirname, 'chain', 'node_modules', ...plugin.split('/')));
  } catch {
    // Allow read-only consumers (tests/gates) to parse this config without tooling installed.
  }
}

// Load environment variables
const POLYGON_RPC_URL = process.env.POLYGON_RPC_URL || "https://rpc-amoy.polygon.technology";
const PRIVATE_KEY = process.env.PLATFORM_WALLET_PRIVATE_KEY || "0x0000000000000000000000000000000000000000000000000000000000000000";

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.20",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200
      }
    }
  },
  networks: {
    // Polygon Amoy Testnet (replaces deprecated Mumbai)
    amoy: {
      url: POLYGON_RPC_URL,
      accounts: [PRIVATE_KEY],
      chainId: 80002
    },
    // Polygon Mumbai Testnet (DEPRECATED - kept for backwards compatibility)
    mumbai: {
      url: POLYGON_RPC_URL,
      accounts: [PRIVATE_KEY],
      chainId: 80001
    },
    // Polygon Mainnet
    polygon: {
      url: process.env.POLYGON_MAINNET_RPC_URL || "https://polygon-rpc.com",
      accounts: [PRIVATE_KEY],
      chainId: 137
    }
  },
  paths: {
    sources: "./contracts",
    tests: "./chain/test",
    cache: "./chain/cache",
    artifacts: "./chain/artifacts"
  }
};
