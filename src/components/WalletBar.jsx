import { shortenAddress } from "../utils";

export default function WalletBar({ address, connecting, hasWallet, onConnect }) {
  return (
    <div className="topbar">
      <div className="brand">
        <div className="brand-mark">Kii</div>
        <div>
          <h1>Kii Payroll</h1>
          <div className="tagline">Cross-border payroll, settled on KiiChain</div>
        </div>
      </div>

      {address ? (
        <div className="wallet-pill">
          <span className="wallet-dot" />
          {shortenAddress(address)}
        </div>
      ) : (
        <button className="btn btn-primary" onClick={onConnect} disabled={connecting}>
          {connecting ? "Connecting…" : hasWallet ? "Connect wallet" : "Install MetaMask"}
        </button>
      )}
    </div>
  );
}
