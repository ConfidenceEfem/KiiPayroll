import { useState, useEffect, useCallback, useMemo } from "react";
import { Contract, formatUnits, parseUnits } from "ethers";
import KiiPayrollFactoryAbi from "../abi/KiiPayrollFactory.json";
import KiiPayrollAbi from "../abi/KiiPayroll.json";
import MockStablecoinAbi from "../abi/MockStablecoin.json";
import { FACTORY_ADDRESS, KNOWN_TOKENS, INTERVAL_PRESETS, tokenSymbol, tokenDecimals } from "../contractConfig";
import { shortenAddress, formatTimestamp, nextDueLabel, isDue, chipClassForToken, fetchLogsInChunks } from "../utils";

const NOT_CONFIGURED = FACTORY_ADDRESS === "0x0000000000000000000000000000000000000000";

export default function EmployerDashboard({ signer, address }) {
  const [payrollAddresses, setPayrollAddresses] = useState([]);
  const [payrollAddress, setPayrollAddress] = useState(null);
  const [loadingPayroll, setLoadingPayroll] = useState(true);
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState(false);

  const [employees, setEmployees] = useState([]);
  const [balances, setBalances] = useState({}); // tokenAddress -> formatted string (payroll contract's treasury)
  const [walletBalances, setWalletBalances] = useState({}); // tokenAddress -> formatted string (employer's own wallet)
  const [payments, setPayments] = useState([]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const [addForm, setAddForm] = useState({
    wallet: "",
    payToken: KNOWN_TOKENS[0]?.address || "",
    salary: "",
    interval: INTERVAL_PRESETS[1]?.seconds || 1209600,
    label: "",
  });

  const [depositForm, setDepositForm] = useState({
    token: KNOWN_TOKENS[0]?.address || "",
    amount: "",
  });

  // ---------- find or create the employer's payroll instance ----------

  const factory = useMemo(() => (signer ? new Contract(FACTORY_ADDRESS, KiiPayrollFactoryAbi.abi, signer) : null), [signer]);

  const loadPayrollInstance = useCallback(async () => {
    if (!factory || !address) return;
    setLoadingPayroll(true);
    setErrorMsg(null);
    try {
      const mine = await factory.getMyPayrolls(address);
      setPayrollAddresses(mine);
      setPayrollAddress((current) => {
        if (current && mine.some((m) => m.toLowerCase() === current.toLowerCase())) {
          return current; // keep the employer's current selection if it's still valid
        }
        return mine.length > 0 ? mine[mine.length - 1] : null; // default to most recent
      });
    } catch {
      setErrorMsg("Could not reach the payroll factory. Check contractConfig.js has the right address.");
    } finally {
      setLoadingPayroll(false);
    }
  }, [factory, address]);

  useEffect(() => {
    loadPayrollInstance();
  }, [loadPayrollInstance]);

  const createPayroll = async () => {
    setCreating(true);
    setErrorMsg(null);
    try {
      const tx = await factory.createPayroll();
      await tx.wait();
      await loadPayrollInstance();
      setStatusMsg("Payroll contract created. You can now add employees and deposit funds.");
    } catch (e) {
      setErrorMsg(e.shortMessage || e.message || "Failed to create payroll contract.");
    } finally {
      setCreating(false);
    }
  };

  // ---------- load employees, balances, payment history ----------

  const payrollContract = useMemo(
    () => (payrollAddress && signer ? new Contract(payrollAddress, KiiPayrollAbi.abi, signer) : null),
    [payrollAddress, signer]
  );

  const loadAll = useCallback(async () => {
    if (!payrollContract) return;
    try {
      const ids = await payrollContract.getAllEmployeeIds();
      const list = await Promise.all(
        ids.map(async (id) => {
          const e = await payrollContract.getEmployee(id);
          return {
            id: Number(id),
            wallet: e.wallet,
            payToken: e.payToken,
            salary: e.salary,
            interval: e.interval,
            lastPaid: e.lastPaid,
            active: e.active,
            label: e.label,
          };
        })
      );
      setEmployees(list);

      const balEntries = await Promise.all(
        KNOWN_TOKENS.map(async (t) => {
          try {
            const bal = await payrollContract.tokenBalance(t.address);
            return [t.address, formatUnits(bal, t.decimals)];
          } catch {
            return [t.address, "0"];
          }
        })
      );
      setBalances(Object.fromEntries(balEntries));

      const walletEntries = await Promise.all(
        KNOWN_TOKENS.map(async (t) => {
          try {
            const token = new Contract(t.address, MockStablecoinAbi.abi, signer);
            const bal = await token.balanceOf(address);
            return [t.address, formatUnits(bal, t.decimals)];
          } catch {
            return [t.address, "0"];
          }
        })
      );
      setWalletBalances(Object.fromEntries(walletEntries));

      const filter = payrollContract.filters.PaymentExecuted();
      const events = await fetchLogsInChunks(payrollContract, filter);
      const sorted = events.sort((a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex);
      const formatted = sorted.slice(0, 25).map((ev) => ({
        id: `${ev.transactionHash}-${ev.logIndex}`,
        employeeId: Number(ev.args.id),
        wallet: ev.args.wallet,
        token: ev.args.token,
        amount: ev.args.amount,
        timestamp: ev.args.timestamp,
      }));
      setPayments(formatted);
    } catch (e) {
      setErrorMsg(e.shortMessage || e.message || "Failed to load payroll data.");
    }
  }, [payrollContract, address, signer]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // ---------- actions ----------

  const withBusy = async (fn, successMsg) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await fn();
      if (successMsg) setStatusMsg(successMsg);
      await loadAll();
    } catch (e) {
      setErrorMsg(e.shortMessage || e.message || "Transaction failed.");
    } finally {
      setBusy(false);
    }
  };

  const copyAddress = async () => {
  try {
    await navigator.clipboard.writeText(payrollAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  } catch {
    setErrorMsg("Couldn't copy automatically — select and copy the address manually.");
  }
};

  const handleAddEmployee = (ev) => {
    ev.preventDefault();
    const decimals = tokenDecimals(addForm.payToken);
    withBusy(async () => {
      const tx = await payrollContract.addEmployee(
        addForm.wallet,
        addForm.payToken,
        parseUnits(addForm.salary || "0", decimals),
        addForm.interval,
        addForm.label || "Untitled"
      );
      await tx.wait();
      setAddForm({ ...addForm, wallet: "", salary: "", label: "" });
    }, "Employee added.");
  };

  const handleDeposit = (ev) => {
    ev.preventDefault();
    const decimals = tokenDecimals(depositForm.token);
    const amountWei = parseUnits(depositForm.amount || "0", decimals);
    withBusy(async () => {
      const token = new Contract(depositForm.token, MockStablecoinAbi.abi, signer);
      const allowance = await token.allowance(address, payrollAddress);
      if (allowance < amountWei) {
        const approveTx = await token.approve(payrollAddress, amountWei);
        await approveTx.wait();
      }
      const tx = await payrollContract.deposit(depositForm.token, amountWei);
      await tx.wait();
      setDepositForm({ ...depositForm, amount: "" });
    }, "Deposit confirmed.");
  };

  const runPayroll = () => {
    withBusy(async () => {
      const tx = await payrollContract.runPayroll();
      await tx.wait();
    }, "Payroll run complete — due employees have been paid.");
  };

  const payNow = (id) => {
    withBusy(async () => {
      const tx = await payrollContract.payEmployeeNow(id);
      await tx.wait();
    }, "Off-cycle payment sent.");
  };

  const toggleActive = (id, currentlyActive) => {
    withBusy(async () => {
      const tx = await payrollContract.setEmployeeActive(id, !currentlyActive);
      await tx.wait();
    }, currentlyActive ? "Employee paused." : "Employee reactivated.");
  };

  // ---------- mint test tokens to self (testnet convenience) ----------
  const mintTestTokens = (tokenAddress) => {
    withBusy(async () => {
      const token = new Contract(tokenAddress, MockStablecoinAbi.abi, signer);
      const decimals = tokenDecimals(tokenAddress);
      const tx = await token.mint(address, parseUnits("10000", decimals));
      await tx.wait();
    }, "Minted 10,000 test tokens to your wallet.");
  };

  // ---------- render ----------

  if (NOT_CONFIGURED) {
    return (
      <div className="banner banner-error">
        contractConfig.js still has placeholder addresses. Deploy the contracts (see contracts/README.md)
        and paste the factory + token addresses into <code>frontend/src/contractConfig.js</code> before using the dashboard.
      </div>
    );
  }

  if (loadingPayroll) {
    return <div className="empty-state">Loading your payroll contract…</div>;
  }

  if (!payrollAddress) {
    return (
      <div className="connect-screen">
        <div className="glyph">🧾</div>
        <h2>Set up your payroll</h2>
        <p>
          You don't have a payroll contract yet. Creating one deploys a dedicated contract that only you
          control — it holds your deposited funds and your employee list.
        </p>
        {errorMsg && <div className="banner banner-error">{errorMsg}</div>}
        <button className="btn btn-primary" onClick={createPayroll} disabled={creating}>
          {creating ? "Deploying…" : "Create my payroll contract"}
        </button>
      </div>
    );
  }

  const dueCount = employees.filter((e) => e.active && isDue(e.lastPaid, e.interval)).length;

  return (
    <div>
      <div className="address-strip" style={{ flexWrap: "wrap" }}>
  <span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
    Payroll contract:
    {payrollAddresses.length > 1 ? (
      <select
        className="mono"
        value={payrollAddress || ""}
        onChange={(e) => setPayrollAddress(e.target.value)}
        style={{
          border: "1px solid var(--rule-strong)",
          borderRadius: 6,
          padding: "4px 8px",
          fontFamily: "var(--font-mono)",
          fontSize: 12,
          background: "var(--paper-raised)",
        }}
      >
        {payrollAddresses.map((addr, i) => (
          <option key={addr} value={addr}>
            {addr} {i === payrollAddresses.length - 1 ? "(most recent)" : ""}
          </option>
        ))}
      </select>
    ) : (
      <strong className="mono">{payrollAddress}</strong>
    )}
    <button className="icon-btn" onClick={copyAddress} type="button">
      {copied ? "Copied ✓" : "Copy"}
    </button>
  </span>
  <button className="icon-btn" onClick={createPayroll} disabled={creating}>
    + New payroll instance
  </button>
</div>

      {payrollAddresses.length > 1 && (
        <div className="banner banner-gold">
          You have {payrollAddresses.length} payroll contracts under this wallet. Each one has its own separate
          employees and funds — switch between them with the dropdown above. Share the exact address shown here
          with employees so they look up the right one.
        </div>
      )}

      {errorMsg && <div className="banner banner-error">{errorMsg}</div>}
      {statusMsg && <div className="banner banner-info">{statusMsg}</div>}

      {/* Balances */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="eyebrow">Treasury</div>
            <h2>Funds available to pay employees</h2>
          </div>
          <button className="btn btn-secondary" onClick={runPayroll} disabled={busy}>
            {busy ? "Working…" : `Run payroll${dueCount ? ` (${dueCount} due)` : ""}`}
          </button>
        </div>
        <div className="card-body">
          <p className="hint" style={{ marginBottom: 14 }}>
            "Deposited" is what's actually inside the payroll contract and available to pay employees. "In your
            wallet" is just sitting with you — minting only adds to your wallet, so use the Deposit form below to
            move funds from your wallet into the payroll contract before running payroll.
          </p>
          <div className="balances-row">
            {KNOWN_TOKENS.map((t) => (
              <div className="balance-card" key={t.address}>
                <div className="label">{t.symbol} · Deposited</div>
                <div className="amount">{balances[t.address] ?? "0"}</div>
                <div className="label" style={{ marginTop: 8 }}>
                  In your wallet: <span className="mono">{walletBalances[t.address] ?? "0"}</span>
                </div>
                <button className="icon-btn" style={{ marginTop: 8 }} onClick={() => mintTestTokens(t.address)} disabled={busy}>
                  + Mint test {t.symbol}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Deposit */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="eyebrow">Fund payroll</div>
            <h2>Deposit</h2>
          </div>
        </div>
        <div className="card-body">
          <form className="form-grid" onSubmit={handleDeposit}>
            <div className="field">
              <label>Currency</label>
              <select value={depositForm.token} onChange={(e) => setDepositForm({ ...depositForm, token: e.target.value })}>
                {KNOWN_TOKENS.map((t) => (
                  <option key={t.address} value={t.address}>
                    {t.symbol}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Amount</label>
              <input
                type="number"
                min="0"
                step="any"
                placeholder="1000"
                value={depositForm.amount}
                onChange={(e) => setDepositForm({ ...depositForm, amount: e.target.value })}
                required
              />
            </div>
            <div className="field span-2 form-actions" style={{ marginTop: 0 }}>
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy ? "Working…" : "Deposit"}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Add employee */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="eyebrow">Team</div>
            <h2>Add an employee</h2>
          </div>
        </div>
        <div className="card-body">
          <form className="form-grid" onSubmit={handleAddEmployee}>
            <div className="field span-2">
              <label>Name / role</label>
              <input
                type="text"
                placeholder="e.g. Amara Okeke — Backend Engineer"
                value={addForm.label}
                onChange={(e) => setAddForm({ ...addForm, label: e.target.value })}
                required
              />
            </div>
            <div className="field span-2">
              <label>Wallet address</label>
              <input
                type="text"
                className="mono"
                placeholder="0x…"
                value={addForm.wallet}
                onChange={(e) => setAddForm({ ...addForm, wallet: e.target.value })}
                required
              />
              <div className="hint">The employee can change this themselves later from the Employee tab.</div>
            </div>
            <div className="field">
              <label>Pay currency</label>
              <select value={addForm.payToken} onChange={(e) => setAddForm({ ...addForm, payToken: e.target.value })}>
                {KNOWN_TOKENS.map((t) => (
                  <option key={t.address} value={t.address}>
                    {t.symbol}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Salary per cycle</label>
              <input
                type="number"
                min="0"
                step="any"
                placeholder="1000"
                value={addForm.salary}
                onChange={(e) => setAddForm({ ...addForm, salary: e.target.value })}
                required
              />
            </div>
            <div className="field span-2">
              <label>Pay schedule</label>
              <select value={addForm.interval} onChange={(e) => setAddForm({ ...addForm, interval: Number(e.target.value) })}>
                {INTERVAL_PRESETS.map((p) => (
                  <option key={p.seconds} value={p.seconds}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field span-2 form-actions" style={{ marginTop: 0 }}>
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy ? "Working…" : "Add employee"}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Employee ledger */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="eyebrow">Roster</div>
            <h2>Employees ({employees.length})</h2>
          </div>
        </div>
        <div className="card-body" style={{ padding: 0 }}>
          {employees.length === 0 ? (
            <div className="empty-state">
              <div className="glyph">👥</div>
              No employees yet. Add your first one above.
            </div>
          ) : (
            <table className="ledger">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Currency</th>
                  <th>Salary</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {employees.map((e) => {
                  const due = e.active && isDue(e.lastPaid, e.interval);
                  return (
                    <tr key={e.id} className={!e.active ? "row-inactive" : due ? "row-due" : ""}>
                      <td>
                        <div className="employee-name">{e.label}</div>
                        <div className="employee-sub">{shortenAddress(e.wallet)}</div>
                      </td>
                      <td>
                        <span className={`chip ${chipClassForToken(e.payToken, KNOWN_TOKENS)}`}>
                          <span className="chip-dot" />
                          {tokenSymbol(e.payToken)}
                        </span>
                      </td>
                      <td className="mono">{formatUnits(e.salary, tokenDecimals(e.payToken))}</td>
                      <td>
                        <span className={`status-dot ${!e.active ? "inactive" : due ? "due" : "scheduled"}`} />
                        {!e.active ? "Paused" : nextDueLabel(e.lastPaid, e.interval)}
                      </td>
                      <td>
                        <div className="row-actions">
                          <button className="icon-btn" onClick={() => payNow(e.id)} disabled={busy || !e.active}>
                            Pay now
                          </button>
                          <button className="icon-btn" onClick={() => toggleActive(e.id, e.active)} disabled={busy}>
                            {e.active ? "Pause" : "Resume"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Payment history */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="eyebrow">Ledger</div>
            <h2>Recent payments</h2>
          </div>
        </div>
        <div className="card-body">
          {payments.length === 0 ? (
            <div className="empty-state">No payments recorded yet.</div>
          ) : (
            <div className="feed">
              {payments.map((p) => (
                <div className="feed-item" key={p.id}>
                  <div className="feed-left">
                    <div className="feed-mark">✓</div>
                    <div>
                      <div>{shortenAddress(p.wallet)}</div>
                      <div className="feed-time">{formatTimestamp(p.timestamp)}</div>
                    </div>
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
    </div>
  );
}