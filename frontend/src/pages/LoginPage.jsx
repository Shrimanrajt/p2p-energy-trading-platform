import React, { useState } from "react";
import useStore from "../store/useStore";
import api from "../config/api";
import { getAmoyProvider } from "../hooks/useContract";
import { ethers } from "ethers";

const PLACES = [
  { val: "house",     icon: "🏠", lbl: "House" },
  { val: "apartment", icon: "🏢", lbl: "Apartment" },
  { val: "farm",      icon: "🌾", lbl: "Farm" },
  { val: "school",    icon: "🏫", lbl: "School" },
  { val: "factory",   icon: "🏭", lbl: "Factory" },
  { val: "office",    icon: "💼", lbl: "Office" },
];
const ROLES = [
  { val: "buyer",  icon: "🛒", lbl: "Buyer" },
  { val: "seller", icon: "⚡", lbl: "Seller" },
  { val: "both",   icon: "🔄", lbl: "Both" },
];

export default function LoginPage() {
  const { setWallet, setAuth, addToast } = useStore();
  const [tab, setTab] = useState("signup");
  const [loading, setLoading] = useState(false);

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [place, setPlace] = useState("house");
  const [role, setRole] = useState("both");
  const [walletDone, setWalletDone] = useState(false);
  const [walletAddr, setWalletAddr] = useState("");

  const [siIdentifier, setSiIdentifier] = useState("");
  const [siPassword, setSiPassword] = useState("");

  const connectWalletAuth = async () => {
    if (!window.ethereum) {
      addToast({ type: "error", title: "MetaMask Required", message: "Install MetaMask to connect a wallet." });
      return;
    }
    try {
      await window.ethereum.request({ method: "eth_requestAccounts" });
      const provider = await getAmoyProvider();
      const accounts = await provider.listAccounts();
      const addr = accounts[0].address.toLowerCase();
      setWalletAddr(addr);
      setWalletDone(true);
      addToast({ type: "success", title: "Wallet Connected", message: addr.slice(0, 6) + "..." + addr.slice(-4) });
    } catch (err) {
      if (err.code !== 4001) addToast({ type: "error", title: "Wallet Error", message: err.message });
    }
  };

  const handleSignup = async () => {
    if (!username.trim()) { addToast({ type: "warning", title: "Required", message: "Enter a username" }); return; }
    if (!email.trim())    { addToast({ type: "warning", title: "Required", message: "Enter your email" }); return; }
    if (password.length < 8) { addToast({ type: "warning", title: "Required", message: "Password must be 8+ characters" }); return; }
    setLoading(true);
    try {
      const res = await api.post("/auth/register", {
        username, email, password, role, placeType: place,
        walletAddress: walletDone ? walletAddr : undefined,
      });
            setAuth(res.data.token, res.data.user);
      localStorage.setItem("jwt_token", res.data.token);
      if (walletDone) {
        const provider = new ethers.BrowserProvider(window.ethereum);
        const bal = await provider.getBalance(walletAddr);
        setWallet(walletAddr, parseFloat(ethers.formatEther(bal)).toFixed(4));
      } else {
        // Set placeholder wallet so isConnected works
        setWallet(res.data.user.wallet_address || "0xuser_placeholder", "0.0000");
      }
      addToast({ type: "success", title: "Welcome!", message: "Account created successfully." });
    } catch (err) {
      const msg = err.response?.data?.error || err.response?.data?.errors?.[0]?.msg || "Registration failed";
      addToast({ type: "error", title: "Error", message: msg });
    } finally { setLoading(false); }
  };

  const handleSignin = async () => {
    if (!siIdentifier.trim() || !siPassword) {
      addToast({ type: "warning", title: "Required", message: "Fill in all fields" }); return;
    }
    setLoading(true);
    try {
      const res = await api.post("/auth/login-password", { identifier: siIdentifier, password: siPassword });
      setAuth(res.data.token, res.data.user);
      localStorage.setItem("jwt_token", res.data.token);
      const addr = res.data.user.wallet_address;
      if (addr && !addr.startsWith("0xuser_") && window.ethereum) {
        try {
          const provider = new ethers.BrowserProvider(window.ethereum);
          const bal = await provider.getBalance(addr);
          setWallet(addr, parseFloat(ethers.formatEther(bal)).toFixed(4));
        } catch { setWallet(addr, "0.0000"); }
      } else {
        // Set placeholder wallet so isConnected works
        setWallet(addr || "0xuser_placeholder", "0.0000");
      }
      addToast({ type: "success", title: "Welcome back!", message: "Signed in successfully." });
    } catch (err) {
      const msg = err.response?.data?.error || "Invalid credentials";
      addToast({ type: "error", title: "Sign In Failed", message: msg });
    } finally { setLoading(false); }
  };

  const handleWalletSignin = async () => {
    if (!window.ethereum) {
      addToast({ type: "error", title: "MetaMask Required", message: "Install MetaMask to sign in." }); return;
    }
    setLoading(true);
    try {
      await window.ethereum.request({ method: "eth_requestAccounts" });
      const provider = await getAmoyProvider();
      const accounts = await provider.listAccounts();
      const addr = accounts[0].address.toLowerCase();
      const nonceRes = await api.get("/auth/nonce/" + addr);
      const signer = await provider.getSigner();
      const signature = await signer.signMessage(nonceRes.data.message);
      const loginRes = await api.post("/auth/login", { walletAddress: addr, signature });
      setAuth(loginRes.data.token, loginRes.data.user);
      localStorage.setItem("jwt_token", loginRes.data.token);
      const bal = await provider.getBalance(addr);
      setWallet(addr, parseFloat(ethers.formatEther(bal)).toFixed(4));
      addToast({ type: "success", title: "Signed In", message: addr.slice(0, 6) + "..." + addr.slice(-4) + " on Polygon Amoy" });
    } catch (err) {
      if (err.code === 4001) { addToast({ type: "warning", title: "Cancelled", message: "Wallet sign-in rejected." }); }
      else { addToast({ type: "error", title: "Sign In Failed", message: err.message }); }
    } finally { setLoading(false); }
  };

  return (
    <div className="auth-page">
      {/* LEFT PANEL */}
      <div className="auth-left">
        <div className="logo" style={{ marginBottom: 48 }}>
          <div className="logo-box">⚡</div>
          <div>
            <div className="logo-name">EnergyChain</div>
            <div className="logo-sub">P2P Trading</div>
          </div>
        </div>

        <div>
          <div style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.2, marginBottom: 14 }}>
            Trade clean energy<br />with your <span style={{ color: "var(--green)" }}>neighbors</span>
          </div>
          <div style={{ fontSize: 13, color: "var(--sub)", lineHeight: 1.6, marginBottom: 40 }}>
            Buy and sell surplus solar, wind and battery power directly — no utility middleman. Instant blockchain settlement on Polygon.
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: "auto" }}>
          {[
            { icon: "🌱", bg: "rgba(34,197,94,0.12)", val: "128.4 kg", lbl: "CO₂ saved on platform today" },
            { icon: "⚡", bg: "rgba(59,142,240,0.12)", val: "2,847 kWh", lbl: "Energy traded this week" },
            { icon: "🔗", bg: "rgba(245,158,11,0.12)", val: "Polygon Amoy", lbl: "Network · ~2s settlement" },
          ].map(({ icon, bg, val, lbl }) => (
            <div key={lbl} style={{ display: "flex", alignItems: "center", gap: 12, padding: 14, background: "var(--card)", border: "1px solid var(--border)", borderRadius: 10 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: bg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, flexShrink: 0 }}>{icon}</div>
              <div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 14, fontWeight: 500 }}>{val}</div>
                <div style={{ fontSize: 11, color: "var(--sub)", marginTop: 1 }}>{lbl}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* RIGHT PANEL */}
      <div className="auth-right">
        <div className="auth-box">
          <div className="auth-tabs">
            <button className={"auth-tab" + (tab === "signup" ? " active" : "")} onClick={() => setTab("signup")}>Create Account</button>
            <button className={"auth-tab" + (tab === "signin" ? " active" : "")} onClick={() => setTab("signin")}>Sign In</button>
          </div>

          {tab === "signup" && (
            <div>
              <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 4 }}>Get started</div>
              <div style={{ fontSize: 13, color: "var(--sub)", marginBottom: 24 }}>Create your EnergyChain account</div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 14 }}>
                <div>
                  <label className="fl">Username</label>
                  <input className="auth-input" type="text" placeholder="solar_user" value={username} onChange={e => setUsername(e.target.value)} />
                </div>
                <div>
                  <label className="fl">Email</label>
                  <input className="auth-input" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} />
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <label className="fl">Password</label>
                <input className="auth-input" type="password" placeholder="Min. 8 characters" value={password} onChange={e => setPassword(e.target.value)} />
              </div>

              <div style={{ marginBottom: 14 }}>
                <label className="fl">Place Type</label>
                <div className="place-grid">
                  {PLACES.map(p => (
                    <div key={p.val} className={"place-opt" + (place === p.val ? " selected" : "")} onClick={() => setPlace(p.val)}>
                      <div className="place-icon">{p.icon}</div>
                      <div className="place-lbl">{p.lbl}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <label className="fl">Role</label>
                <div className="role-grid">
                  {ROLES.map(r => (
                    <div key={r.val} className={"role-opt" + (role === r.val ? " selected" : "")} onClick={() => setRole(r.val)}>
                      <div className="role-icon">{r.icon}</div>
                      <div className="role-lbl">{r.lbl}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className={"wallet-connect-row" + (walletDone ? " wc-done" : "")} onClick={connectWalletAuth}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ fontSize: 18 }}>🦊</div>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>Connect Wallet</div>
                    <div style={{ fontSize: 11, color: "var(--sub)" }}>
                      {walletDone ? walletAddr.slice(0, 6) + "..." + walletAddr.slice(-4) + " · Connected" : "MetaMask · Optional but recommended"}
                    </div>
                  </div>
                </div>
                <div style={{ fontSize: 12, fontWeight: 600, color: walletDone ? "var(--green)" : "var(--blue)" }}>
                  {walletDone ? "✓ Connected" : "Connect →"}
                </div>
              </div>

              <button className="auth-submit" onClick={handleSignup} disabled={loading}>
                {loading ? "Creating Account..." : "Create Account"}
              </button>
              <div style={{ fontSize: 12, color: "var(--sub)", textAlign: "center" }}>
                Already have an account?{" "}
                <span style={{ color: "var(--green)", cursor: "pointer", fontWeight: 600 }} onClick={() => setTab("signin")}>Sign in</span>
              </div>
            </div>
          )}

          {tab === "signin" && (
            <div>
              <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 4 }}>Welcome back</div>
              <div style={{ fontSize: 13, color: "var(--sub)", marginBottom: 24 }}>Sign in to your EnergyChain account</div>

              <div style={{ marginBottom: 14 }}>
                <label className="fl">Email or Username</label>
                <input className="auth-input" type="text" placeholder="you@example.com" value={siIdentifier} onChange={e => setSiIdentifier(e.target.value)} />
              </div>
              <div style={{ marginBottom: 14 }}>
                <label className="fl">Password</label>
                <input className="auth-input" type="password" placeholder="Your password" value={siPassword} onChange={e => setSiPassword(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && handleSignin()} />
              </div>

              <div className="auth-divider">or continue with</div>

              <div className="wallet-connect-row" onClick={handleWalletSignin}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ fontSize: 18 }}>🦊</div>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>Sign in with MetaMask</div>
                    <div style={{ fontSize: 11, color: "var(--sub)" }}>Connect your wallet to sign in instantly</div>
                  </div>
                </div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--blue)" }}>Connect →</div>
              </div>

              <button className="auth-submit" onClick={handleSignin} disabled={loading}>
                {loading ? "Signing In..." : "Sign In"}
              </button>
              <div style={{ fontSize: 12, color: "var(--sub)", textAlign: "center" }}>
                Don't have an account?{" "}
                <span style={{ color: "var(--green)", cursor: "pointer", fontWeight: 600 }} onClick={() => setTab("signup")}>Create one</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
