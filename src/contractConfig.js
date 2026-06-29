// ---------------------------------------------------------------------------
// KiiChain Testnet Oro network config
// ---------------------------------------------------------------------------
export const KII_TESTNET = {
  chainIdHex: "0x538", // 1336 in hex
  chainIdDecimal: 1336,
  chainName: "KiiChain Testnet Oro",
  nativeCurrency: { name: "KII", symbol: "KII", decimals: 18 },
  rpcUrls: ["https://json-rpc.uno.sentry.testnet.v3.kiivalidator.com/"],
  blockExplorerUrls: ["https://testnet.explorer.kiichain.io"],
};

// ---------------------------------------------------------------------------
// Deployed contract addresses — FILL THESE IN after running:
//   npx hardhat run scripts/deploy.js --network kiiTestnet
// (see the contracts/ project's README for the full deploy walkthrough)
// ---------------------------------------------------------------------------
export const FACTORY_ADDRESS = "0x859b20d46D256D3221517c65dAe28ACF64bD0591"; // <-- replace

// Known payout tokens the UI offers when adding an employee. Add real
// stablecoins here once they exist on KiiChain mainnet/testnet; for now these
// are the mock tokens deployed by scripts/deploy.js for testing multi-currency flows.
export const KNOWN_TOKENS = [
  { symbol: "mUSDC", address: "0xA402D231B15fee6e99e69ee74BaDA5739be773Fa", decimals: 6 }, // <-- replace
  { symbol: "mNGNC", address: "0xA918D410eA9DAF44eD638fe4f85E717684b491AF", decimals: 18 }, // <-- replace
  { symbol: "mEURC", address: "0x761B985014806478b5311cD416cBC6361972b0c9", decimals: 6 }, // <-- replace
];

// Pay interval presets shown in the "Add employee" form, in seconds
export const INTERVAL_PRESETS = [
  { label: "Weekly", seconds: 7 * 24 * 60 * 60 },
  { label: "Bi-weekly", seconds: 14 * 24 * 60 * 60 },
  { label: "Monthly (30 days)", seconds: 30 * 24 * 60 * 60 },
];

export function tokenInfo(address) {
  return KNOWN_TOKENS.find((t) => t.address.toLowerCase() === address?.toLowerCase());
}

export function tokenSymbol(address) {
  return tokenInfo(address)?.symbol || `${address?.slice(0, 6)}…${address?.slice(-4)}`;
}

export function tokenDecimals(address) {
  return tokenInfo(address)?.decimals ?? 18;
}
