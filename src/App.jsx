import { useState } from "react";
import "./App.css";
import WalletBar from "./components/WalletBar";
import EmployerDashboard from "./components/EmployerDashboard";
import EmployeeView from "./components/EmployeeView";
import { useWallet } from "./hooks/useWallet";

export default function App() {
const { address, signer, error, connecting, hasWallet, connect, disconnect } = useWallet();
  const [tab, setTab] = useState("employer");

  return (
    <div className="app-shell">
      <WalletBar address={address} connecting={connecting} hasWallet={hasWallet} onConnect={connect} onDisconnect={disconnect} />

      {!address ? (
        <div className="connect-screen">
          <div className="glyph">🌍</div>
          <h2>Pay your global team, settled on KiiChain</h2>
          <p>
            Connect a wallet to get started. Employers can register employees, deposit stablecoins, and run
            payroll. Employees can check their pay and update their payout wallet.
          </p>
          {error && <div className="banner banner-error">{error}</div>}
          <button className="btn btn-primary" onClick={connect} disabled={connecting}>
            {connecting ? "Connecting…" : hasWallet ? "Connect wallet" : "Install MetaMask"}
          </button>
        </div>
      ) : (
        <>
          <div className="tabs">
            <button className={`tab-btn ${tab === "employer" ? "active" : ""}`} onClick={() => setTab("employer")}>
              Employer
            </button>
            <button className={`tab-btn ${tab === "employee" ? "active" : ""}`} onClick={() => setTab("employee")}>
              Employee
            </button>
          </div>

          {tab === "employer" ? (
            <EmployerDashboard signer={signer} address={address} />
          ) : (
            <EmployeeView signer={signer} address={address} />
          )}
        </>
      )}
    </div>
  );
}
