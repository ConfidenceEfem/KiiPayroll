import { useState } from "react";
import { Contract, formatUnits } from "ethers";
import KiiPayrollAbi from "../abi/KiiPayroll.json";
import { tokenSymbol, tokenDecimals, KNOWN_TOKENS } from "../contractConfig";
import { shortenAddress, formatTimestamp, nextDueLabel, chipClassForToken, fetchLogsInChunks } from "../utils";

export default function EmployeeView({ signer, address }) {
  const [payrollAddress, setPayrollAddress] = useState("");
  const [lookedUp, setLookedUp] = useState(null); // { contract, address }
  const [record, setRecord] = useState(null); // { id, ...employee fields }
  const [payments, setPayments] = useState([]);
  const [newWallet, setNewWallet] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [statusMsg, setStatusMsg] = useState(null);

  const findMyRecord = async (ev) => {
    ev.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setRecord(null);
    const trimmedAddress = payrollAddress.trim();

    if (!/^0x[a-fA-F0-9]{40}$/.test(trimmedAddress)) {
      setErrorMsg("That doesn't look like a valid contract address — it should start with 0x and be 42 characters long.");
      setBusy(false);
      return;
    }

    try {
      const code = await signer.provider.getCode(trimmedAddress);
      if (code === "0x") {
        setErrorMsg("There's no contract deployed at that address on this network. Double-check you copied it correctly.");
        return;
      }

      const contract = new Contract(trimmedAddress, KiiPayrollAbi.abi, signer);
      const ids = await contract.getAllEmployeeIds();

      let found = null;
      for (const id of ids) {
        const e = await contract.getEmployee(id);
        if (e.wallet.toLowerCase() === address.toLowerCase()) {
          found = { id: Number(id), ...e };
          break;
        }
      }

      if (!found) {
        setErrorMsg("No employee record found for your connected wallet at this payroll address.");
        setLookedUp(null);
        return;
      }

      setLookedUp({ contract, address: trimmedAddress });
      setRecord(found);

      const filter = contract.filters.PaymentExecuted(found.id);
      const events = await fetchLogsInChunks(contract, filter);
      const sorted = events.sort((a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex);
      setPayments(
        sorted.slice(0, 25).map((e) => ({
          id: `${e.transactionHash}-${e.logIndex}`,
          token: e.args.token,
          amount: e.args.amount,
          timestamp: e.args.timestamp,
        }))
      );
    } catch (e) {
      const msg = e.shortMessage || e.message || "";
      if (msg.includes("could not decode result data") || msg.includes("BAD_DATA")) {
        setErrorMsg(
          "This address has a contract on it, but it doesn't look like a Kii Payroll contract — there's a " +
            "mismatch in the data it returned. Make sure you pasted the specific payroll instance address your " +
            "employer shared (shown as \"Payroll contract:\" in their dashboard), not the factory address or a " +
            "token address."
        );
      } else {
        setErrorMsg(msg || "Couldn't load that payroll contract. Check the address.");
      }
    } finally {
      setBusy(false);
    }
  };

  const updateWallet = async (ev) => {
    ev.preventDefault();
    if (!lookedUp || !record) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const tx = await lookedUp.contract.updateMyWallet(record.id, newWallet.trim());
      await tx.wait();
      setStatusMsg("Payout wallet updated. Future payments will go to the new address.");
      setNewWallet("");
      setRecord({ ...record, wallet: newWallet.trim() });
    } catch (e) {
      setErrorMsg(e.shortMessage || e.message || "Failed to update wallet.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <div>
            <div className="eyebrow">Find my pay</div>
            <h2>Look up your employee record</h2>
          </div>
        </div>
        <div className="card-body">
          <form className="form-grid" onSubmit={findMyRecord}>
            <div className="field span-2">
              <label>Payroll contract address</label>
              <input
                type="text"
                className="mono"
                placeholder="0x… (your employer should have shared this)"
                value={payrollAddress}
                onChange={(e) => setPayrollAddress(e.target.value)}
                required
              />
              <div className="hint">We'll search it for an employee entry matching your connected wallet.</div>
            </div>
            <div className="field span-2 form-actions" style={{ marginTop: 0 }}>
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy ? "Searching…" : "Find my pay"}
              </button>
            </div>
          </form>
        </div>
      </div>

      {errorMsg && <div className="banner banner-error">{errorMsg}</div>}
      {statusMsg && <div className="banner banner-info">{statusMsg}</div>}

      {record && (
        <>
          <div className="card">
            <div className="card-header">
              <div>
                <div className="eyebrow">Your pay</div>
                <h2>{record.label}</h2>
              </div>
              <span className={`chip ${chipClassForToken(record.payToken, KNOWN_TOKENS)}`}>
                <span className="chip-dot" />
                {tokenSymbol(record.payToken)}
              </span>
            </div>
            <div className="card-body">
              <div className="balances-row">
                <div className="balance-card">
                  <div className="label">Salary per cycle</div>
                  <div className="amount">{formatUnits(record.salary, tokenDecimals(record.payToken))}</div>
                </div>
                <div className="balance-card">
                  <div className="label">Status</div>
                  <div className="amount" style={{ fontSize: 15 }}>
                    {record.active ? nextDueLabel(record.lastPaid, record.interval) : "Paused by employer"}
                  </div>
                </div>
                <div className="balance-card">
                  <div className="label">Last paid</div>
                  <div className="amount" style={{ fontSize: 15 }}>{formatTimestamp(record.lastPaid)}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <div className="eyebrow">Self-service</div>
                <h2>Update payout wallet</h2>
              </div>
            </div>
            <div className="card-body">
              <form className="form-grid" onSubmit={updateWallet}>
                <div className="field span-2">
                  <label>New payout wallet</label>
                  <input
                    type="text"
                    className="mono"
                    placeholder="0x…"
                    value={newWallet}
                    onChange={(e) => setNewWallet(e.target.value)}
                    required
                  />
                  <div className="hint">
                    Currently paying out to <strong>{shortenAddress(record.wallet)}</strong>. Only you (the current
                    payout wallet) can change this.
                  </div>
                </div>
                <div className="field span-2 form-actions" style={{ marginTop: 0 }}>
                  <button className="btn btn-secondary" type="submit" disabled={busy}>
                    {busy ? "Working…" : "Update wallet"}
                  </button>
                </div>
              </form>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <div className="eyebrow">History</div>
                <h2>Your payslips</h2>
              </div>
            </div>
            <div className="card-body">
              {payments.length === 0 ? (
                <div className="empty-state">No payments yet.</div>
              ) : (
                <div className="feed">
                  {payments.map((p) => (
                    <div className="feed-item" key={p.id}>
                      <div className="feed-left">
                        <div className="feed-mark">✓</div>
                        <div className="feed-time">{formatTimestamp(p.timestamp)}</div>
                      </div>
                      <div className="feed-amount">
                        {formatUnits(p.amount, tokenDecimals(p.token))} {tokenSymbol(p.token)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}