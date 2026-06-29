export function shortenAddress(addr) {
  if (!addr) return "";
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function formatInterval(seconds) {
  const s = Number(seconds);
  const days = s / 86400;
  if (days % 30 === 0 && days >= 30) return `Every ${days / 30} mo`;
  if (days % 14 === 0) return `Every ${days / 14 * 2} wk`;
  if (days % 7 === 0) return `Every ${days / 7} wk`;
  return `Every ${days} days`;
}

export function formatTimestamp(unixSeconds) {
  const n = Number(unixSeconds);
  if (!n) return "—";
  return new Date(n * 1000).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function nextDueLabel(lastPaidSeconds, intervalSeconds) {
  const due = (Number(lastPaidSeconds) + Number(intervalSeconds)) * 1000;
  const now = Date.now();
  if (due <= now) return "Due now";
  const days = Math.ceil((due - now) / 86400000);
  return `Due in ${days} day${days === 1 ? "" : "s"}`;
}

export function isDue(lastPaidSeconds, intervalSeconds) {
  return (Number(lastPaidSeconds) + Number(intervalSeconds)) * 1000 <= Date.now();
}

const CHIP_CLASSES = ["chip-0", "chip-1", "chip-2"];

export function chipClassForToken(address, knownTokens) {
  const idx = knownTokens.findIndex((t) => t.address.toLowerCase() === address?.toLowerCase());
  if (idx === -1) return "chip-default";
  return CHIP_CLASSES[idx % CHIP_CLASSES.length];
}

export async function fetchLogsInChunks(contract, filter, { chunkSize = 2000, maxChunks = 50 } = {}) {
  const provider = contract.runner.provider;
  const latest = await provider.getBlockNumber();
  const allEvents = [];

  let to = latest;
  let chunksTried = 0;

  while (to >= 0 && chunksTried < maxChunks) {
    const from = Math.max(0, to - chunkSize + 1);
    try {
      const events = await contract.queryFilter(filter, from, to);
      allEvents.push(...events);
    } catch {
      // If even a chunk this size fails, the node's limit is stricter than we guessed —
      // skip this range rather than crashing the whole dashboard. Worst case, very old
      // history is missing rather than the page breaking.
    }
    if (from === 0) break;
    to = from - 1;
    chunksTried++;
  }

  return allEvents;
}
