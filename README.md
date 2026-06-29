# Kii Payroll — Frontend

React + Vite dashboard for the Kii Payroll contracts. Two views: **Employer** (manage
employees, fund payroll, run payments) and **Employee** (check pay, update payout wallet).

## Before running this

You need contracts deployed first — see `../contracts/README.md` (or wherever you placed
the contracts project). Once deployed, open `src/contractConfig.js` and replace the
placeholder addresses:

```js
export const FACTORY_ADDRESS = "0x..."; // from deploy.js output

export const KNOWN_TOKENS = [
  { symbol: "mUSDC", address: "0x...", decimals: 6 },
  { symbol: "mNGNC", address: "0x...", decimals: 18 },
  { symbol: "mEURC", address: "0x...", decimals: 6 },
];
```

The dashboard will show a clear banner if you forget this step.

## Run it

```bash
npm install
npm run dev
```

Opens at `http://localhost:5173`. You'll need MetaMask (or another injected-wallet
extension) installed — the app prompts you to connect and automatically offers to add/
switch to KiiChain Testnet Oro (chain ID 1336) if you're not already on it.

## How the two views work

**Employer tab**: on first visit, if your connected wallet has no payroll contract yet,
you'll be prompted to create one (one transaction, deploys your own dedicated `KiiPayroll`
instance via the factory). From there: deposit funds in any of the configured tokens
(approval is handled automatically if needed), add employees with their wallet/currency/
salary/schedule, and hit "Run payroll" to pay everyone currently due. There's also a "Mint
test [token]" button on each balance card — since these are mock testnet stablecoins, you
can top up your own wallet instantly instead of needing a separate faucet.

**Employee tab**: paste in the payroll contract address your employer shares with you (this
is just the contract address — share it the same way you'd share a Venmo handle or bank
routing info, nothing sensitive about it). The app scans the contract for an employee
record matching your connected wallet and shows your salary, schedule, and payment
history, plus a form to redirect future payouts to a different wallet you control.

## What's intentionally not built yet

- **No backend/database** — everything reads live from the chain (employee list, balances,
  payment history via event logs). Fine for an MVP/demo; for production scale you'd add an
  indexer so the dashboard doesn't have to replay all `PaymentExecuted` events from block 0
  every time someone visits.
- **No automated scheduling** — "Run payroll" is a manual button click. Phase 2 (from our
  earlier discussion) is a small off-chain relayer service that calls this automatically;
  the contract's `payrollOperator` field is already designed to support that, you just need
  to build and host the relayer.
- **No live FX conversion** — multi-currency here means "pick which ERC20 each employee is
  paid in," not "convert between currencies automatically." See the contracts README for
  why that's a deliberate Phase 3, not a shortcut.
- **CSV/report export** — payment history is shown in the UI and is straightforward to wire
  up to a CSV download since it's already structured event data; just hasn't been built yet.

## Tech notes

- Built with React + Vite, plain CSS (no framework) using a small design-token system in
  `src/index.css` and `src/App.css`.
- `ethers.js` v6 for all chain interaction — no wagmi/RainbowKit, kept deliberately minimal
  so you can see exactly what each call does in `src/components/EmployerDashboard.jsx` and
  `EmployeeView.jsx`.
- `src/hooks/useWallet.js` handles connection and network switching/adding for KiiChain
  Testnet Oro automatically.
