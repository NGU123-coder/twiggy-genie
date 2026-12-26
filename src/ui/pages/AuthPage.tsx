import React, { useState } from "react";
import type { Account, PageRoute } from "../types";

type AuthPageProps = {
  mode: "login" | "signup";
  hasSession: boolean;
  account: Account | null;
  authLoading: boolean;
  authNotice: { kind: "error" | "success"; text: string } | null;
  setAuthNotice: (notice: { kind: "error" | "success"; text: string } | null) => void;
  theme: "light" | "dark";
  toggleTheme: () => void;
  name: string;
  setName: (value: string) => void;
  email: string;
  setEmail: (value: string) => void;
  password: string;
  setPassword: (value: string) => void;
  onSubmit: (mode: "login" | "signup") => Promise<boolean>;
  onContinueAsGuest: () => Promise<void>;
  onLogOut: () => Promise<void>;
  navigate: (route: PageRoute) => void;
};

function passwordStrength(password: string): { score: number; label: string; tone: string } {
  if (!password) return { score: 0, label: "", tone: "" };
  let score = 0;
  if (password.length >= 8) score++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  if (score <= 1) return { score: 1, label: "Weak", tone: "weak" };
  if (score === 2) return { score: 2, label: "Fair", tone: "fair" };
  if (score === 3) return { score: 3, label: "Good", tone: "good" };
  return { score: 4, label: "Strong", tone: "strong" };
}

export function AuthPage(props: AuthPageProps) {
  const {
    mode, hasSession, account, authLoading, authNotice, setAuthNotice,
    theme, toggleTheme, name, setName, email, setEmail, password, setPassword,
    onSubmit, onContinueAsGuest, onLogOut, navigate
  } = props;

  const [showPassword, setShowPassword] = useState(false);
  const strength = passwordStrength(password);
  const isAlreadySignedIn = Boolean(account && !account.is_guest);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const ok = await onSubmit(mode);
    if (ok) navigate("/");
  };

  return (
    <div className="standalone-auth-page page-enter">
      <header className="standalone-auth-header">
        <div
          className="brand-lockup"
          role={hasSession ? "button" : undefined}
          tabIndex={hasSession ? 0 : undefined}
          onClick={hasSession ? () => navigate("/") : undefined}
          onKeyDown={hasSession ? (event) => { if (event.key === "Enter") navigate("/"); } : undefined}
        >
          <div className="brand-mark">t</div>
          <div><strong>twiggy</strong><span>GENIE</span></div>
        </div>
        <div className="standalone-auth-nav">
          <button
            type="button"
            className="theme-toggle"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            {theme === "dark" ? "☀" : "☾"}
          </button>
          {hasSession && (
            <button type="button" className="secondary-btn" onClick={() => navigate("/")}>
              ← Back to app
            </button>
          )}
        </div>
      </header>

      <main className="standalone-auth-main">
      <div className="auth-page-shell">
        <div className="auth-showcase">
          <div className="brand-lockup auth-brand">
            <div className="brand-mark">t</div>
            <div><strong>twiggy</strong><span>GENIE</span></div>
          </div>
          <h1>Order safely,<br /><em>save your favorites.</em></h1>
          <p>Sign in to keep your food profile, allergies, saved addresses, favorites, and order history together — strictly isolated from guest sessions.</p>

          <ul className="auth-perks">
            <li><span>✓</span> Code-enforced diet &amp; allergen protection</li>
            <li><span>✓</span> Saved Home / Office addresses with live ETA</li>
            <li><span>✓</span> One-tap reorder, favorites &amp; promo codes</li>
            <li><span>✓</span> Separate histories for guest vs registered accounts</li>
          </ul>
        </div>

        <div className="card auth-main-card">
          {isAlreadySignedIn ? (
            <div className="auth-signed-in-state">
              <div className="profile-hero-avatar large">{(account?.name?.[0] ?? "T").toUpperCase()}</div>
              <div className="section-label">SIGNED IN</div>
              <h2>{account?.name}</h2>
              <p className="muted">{account?.email}</p>
              <div className="auth-signed-actions">
                <button type="button" className="primary-btn full-w" onClick={() => navigate("/profile")}>Go to profile</button>
                <button type="button" className="secondary-btn full-w" onClick={() => navigate("/")}>Start ordering</button>
                <button type="button" className="clear-cart large full-w" disabled={authLoading} onClick={() => void onLogOut()}>
                  {authLoading ? "Logging out…" : "Log out"}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "login"}
                  className={mode === "login" ? "active" : ""}
                  onClick={() => { setAuthNotice(null); setPassword(""); navigate("/login"); }}
                >
                  Log in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "signup"}
                  className={mode === "signup" ? "active" : ""}
                  onClick={() => { setAuthNotice(null); setPassword(""); navigate("/signup"); }}
                >
                  Create account
                </button>
              </div>

              <div className="auth-card-heading">
                <h2>{mode === "signup" ? "Create your Twiggy account" : "Welcome back"}</h2>
                <p>{mode === "signup" ? "Fresh account with its own profile, cart, and history." : "Log in to access your saved profile and past orders."}</p>
              </div>

              {authNotice && (
                <div className={`auth-notice ${authNotice.kind}`} role="status">{authNotice.text}</div>
              )}

              <form className="auth-form large" onSubmit={(event) => void handleSubmit(event)}>
                {mode === "signup" && (
                  <label className="auth-field">
                    <span>Full name</span>
                    <input
                      placeholder="e.g. Aarav Sharma"
                      autoComplete="name"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      required
                    />
                  </label>
                )}

                <label className="auth-field">
                  <span>Email address</span>
                  <input
                    type="email"
                    placeholder="you@example.com"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                </label>

                <label className="auth-field">
                  <span>Password</span>
                  <div className="password-field">
                    <input
                      type={showPassword ? "text" : "password"}
                      placeholder={mode === "signup" ? "At least 8 characters" : "Enter your password"}
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                      minLength={mode === "signup" ? 8 : undefined}
                      maxLength={128}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="pw-toggle"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </label>

                {mode === "signup" && password && (
                  <div className="pw-strength">
                    <div className="pw-bars">
                      {[1, 2, 3, 4].map((level) => (
                        <i key={level} className={level <= strength.score ? strength.tone : ""} />
                      ))}
                    </div>
                    <span>{strength.label}</span>
                  </div>
                )}

                <button className="primary-btn full-w auth-submit" type="submit" disabled={authLoading}>
                  {authLoading
                    ? "Please wait…"
                    : mode === "signup"
                      ? "Create account & continue"
                      : "Log in & continue"}
                </button>
              </form>

              <div className="auth-divider"><span>OR</span></div>

              <button type="button" className="secondary-btn full-w" disabled={authLoading} onClick={() => void onContinueAsGuest()}>
                {authLoading ? "Starting guest session…" : "Continue as guest"}
              </button>
              <p className="auth-footnote">
                Guest sessions stay separate and never overwrite your registered account.
              </p>
            </>
          )}
        </div>
      </div>
      </main>
    </div>
  );
}
