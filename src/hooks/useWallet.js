import { useState, useCallback, useEffect } from "react";
import { BrowserProvider } from "ethers";
import { KII_TESTNET } from "../contractConfig";

export function useWallet() {
  const [address, setAddress] = useState(null);
  const [provider, setProvider] = useState(null);
  const [signer, setSigner] = useState(null);
  const [chainOk, setChainOk] = useState(false);
  const [error, setError] = useState(null);
  const [connecting, setConnecting] = useState(false);

  const hasWallet = typeof window !== "undefined" && !!window.ethereum;

  const checkChain = useCallback(async (eth) => {
    const currentChainId = await eth.request({ method: "eth_chainId" });
    return currentChainId.toLowerCase() === KII_TESTNET.chainIdHex.toLowerCase();
  }, []);

  const switchOrAddNetwork = useCallback(async () => {
    if (!window.ethereum) return;
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: KII_TESTNET.chainIdHex }],
      });
    } catch (switchError) {
      // 4902 = chain not added to wallet yet
      if (switchError.code === 4902) {
        await window.ethereum.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: KII_TESTNET.chainIdHex,
              chainName: KII_TESTNET.chainName,
              nativeCurrency: KII_TESTNET.nativeCurrency,
              rpcUrls: KII_TESTNET.rpcUrls,
              blockExplorerUrls: KII_TESTNET.blockExplorerUrls,
            },
          ],
        });
      } else {
        throw switchError;
      }
    }
  }, []);

  const connect = useCallback(async () => {
    setError(null);
    if (!window.ethereum) {
      setError("No wallet found. Install MetaMask to continue.");
      return;
    }
    setConnecting(true);
    try {
      const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
      const onCorrectChain = await checkChain(window.ethereum);
      if (!onCorrectChain) {
        await switchOrAddNetwork();
      }
      const browserProvider = new BrowserProvider(window.ethereum);
      const userSigner = await browserProvider.getSigner();

      setProvider(browserProvider);
      setSigner(userSigner);
      setAddress(accounts[0]);
      setChainOk(true);
    } catch (e) {
      setError(e.message || "Failed to connect wallet.");
    } finally {
      setConnecting(false);
    }
  }, [checkChain, switchOrAddNetwork]);

  useEffect(() => {
    if (!window.ethereum) return;

    const handleAccountsChanged = (accounts) => {
      if (accounts.length === 0) {
        setAddress(null);
        setSigner(null);
      } else {
        setAddress(accounts[0]);
        // re-derive signer for the new account
        const browserProvider = new BrowserProvider(window.ethereum);
        browserProvider.getSigner().then(setSigner);
      }
    };

    const handleChainChanged = () => {
      // simplest safe approach: reload so all contract instances rebind correctly
      window.location.reload();
    };

    window.ethereum.on("accountsChanged", handleAccountsChanged);
    window.ethereum.on("chainChanged", handleChainChanged);

    return () => {
      window.ethereum.removeListener("accountsChanged", handleAccountsChanged);
      window.ethereum.removeListener("chainChanged", handleChainChanged);
    };
  }, []);

  const disconnect = useCallback(async () => {
  try {
    // EIP-2255 permission revocation — supported by newer MetaMask versions and lets us
    // actually revoke the site's account access, not just forget it locally. Older
    // wallets don't implement this method at all, so we swallow any failure below.
    await window.ethereum?.request({
      method: "wallet_revokePermissions",
      params: [{ eth_accounts: {} }],
    });
  } catch {
    // Not supported by this wallet, or the user dismissed the prompt — either way,
    // we still clear local state below so the app treats this as disconnected.
  } finally {
    setAddress(null);
    setSigner(null);
    setProvider(null);
    setChainOk(false);
    setError(null);
  }
}, []);

return { address, provider, signer, chainOk, error, connecting, hasWallet, connect, disconnect };

}
