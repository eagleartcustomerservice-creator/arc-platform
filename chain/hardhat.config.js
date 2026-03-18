import dotenv from 'dotenv';
import { defineConfig } from 'hardhat/config';
import hardhatEthers from '@nomicfoundation/hardhat-ethers';
import hardhatEthersChaiMatchers from '@nomicfoundation/hardhat-ethers-chai-matchers';
import hardhatMocha from '@nomicfoundation/hardhat-mocha';
import hardhatNetworkHelpers from '@nomicfoundation/hardhat-network-helpers';

dotenv.config({ path: '../.env' });

// DEPLOYER_KEY must be set for network deployments — no zero-key fallback.
// For local tests, Hardhat provides built-in funded accounts.
const DEPLOYER_KEY = process.env.DEPLOYER_KEY || process.env.PLATFORM_WALLET_PRIVATE_KEY;
const DEPLOYER_ACCOUNTS = DEPLOYER_KEY ? [DEPLOYER_KEY] : [];

const config = defineConfig({
  plugins: [hardhatEthers, hardhatEthersChaiMatchers, hardhatMocha, hardhatNetworkHelpers],
  solidity: {
    version: '0.8.20',
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks: {
    amoy: {
      type: 'http',
      url: process.env.POLYGON_RPC_URL || 'https://rpc-amoy.polygon.technology',
      accounts: DEPLOYER_ACCOUNTS,
      chainId: 80002,
    },
    polygon: {
      type: 'http',
      url: process.env.POLYGON_MAINNET_RPC_URL || 'https://polygon-rpc.com',
      accounts: DEPLOYER_ACCOUNTS,
      chainId: 137,
    },
    sepolia: {
      type: 'http',
      url: process.env.RPC_SEPOLIA || 'https://rpc.sepolia.org',
      accounts: DEPLOYER_ACCOUNTS,
      chainId: 11155111,
    },
    ethereum: {
      type: 'http',
      url: process.env.RPC_ETHEREUM || 'https://eth.llamarpc.com',
      accounts: DEPLOYER_ACCOUNTS,
      chainId: 1,
    },
  },
  paths: {
    sources: './contracts',
    tests: './test',
    cache: './cache',
    artifacts: './artifacts',
  },
  mocha: {
    timeout: 40000,
  },
});

export default config;
