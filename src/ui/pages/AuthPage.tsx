import React, { useEffect, useRef, useState } from "react";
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
  onForgotPassword: (email: string) => Promise<{
    message: string;
    expires_in_minutes: number;
    email_sent: boolean;
    delivery_provider: "brevo" | "resend" | "demo";
    dev_reset_code?: string;
  } | null>;
  onResetPassword: (payload: { email: string; code: string; password: string }) => Promise<boolean>;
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
    onSubmit, onForgotPassword, onResetPassword, onContinueAsGuest, onLogOut, navigate
  } = props;

  const [showPassword, setShowPassword] = useState(false);
  const [resetView, setResetView] = useState<"none" | "request" | "verify">("none");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [demoResetCode, setDemoResetCode] = useState<string | null>(null);
  const [resetEmailSent, setResetEmailSent] = useState(false);
  const [resetExpiresMinutes, setResetExpiresMinutes] = useState<number>(15);
  const [resendCooldown, setResendCooldown] = useState<number>(0);
  const codeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (resetView === "verify") {
      codeInputRef.current?.focus();
    }
  }, [resetView]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  const strength = passwordStrength(resetView === "verify" ? newPassword : password);
  const isAlreadySignedIn = Boolean(account && !account.is_guest);
  const isDuplicateEmailError = Boolean(
    mode === "signup"
    && resetView === "none"
    && authNotice?.kind === "error"
    && /already exists/i.test(authNotice.text)
  );

  const exitResetFlow = (targetRoute: "/login" | "/signup" = "/login") => {
    setResetView("none");
    setResetCode("");
    setNewPassword("");
    setConfirmPassword("");
    setDemoResetCode(null);
    setResetEmailSent(false);
    setResendCooldown(0);
    setAuthNotice(null);
    navigate(targetRoute);
  };

  const openForgotPassword = () => {
    setAuthNotice(null);
    setPassword("");
    setResetCode("");
    setNewPassword("");
    setConfirmPassword("");
    setDemoResetCode(null);
    setResetEmailSent(false);
    setResendCooldown(0);
    setResetView("request");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const ok = await onSubmit(mode);
    if (ok) navigate("/");
  };

  const handleRequestReset = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const result = await onForgotPassword(email);
    if (result) {
      setDemoResetCode(result.dev_reset_code ?? null);
      setResetEmailSent(result.email_sent);
      setResetExpiresMinutes(result.expires_in_minutes);
      setResendCooldown(30);
      setResetView("verify");
    }
  };

  const handleConfirmReset = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setAuthNotice({ kind: "error", text: "Passwords do not match" });
      return;
    }
    const ok = await onResetPassword({ email, code: resetCode, password: newPassword });
    if (ok) {
      setResetView("none");
      setResetCode("");
      setNewPassword("");
      setConfirmPassword("");
      setDemoResetCode(null);
      navigate("/");
    }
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
                  aria-selected={mode === "login" && resetView === "none"}
                  className={mode === "login" && resetView === "none" ? "active" : ""}
                  onClick={() => { setPassword(""); exitResetFlow("/login"); }}
                >
                  Log in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "signup" && resetView === "none"}
                  className={mode === "signup" && resetView === "none" ? "active" : ""}
                  onClick={() => { setPassword(""); exitResetFlow("/signup"); }}
                >
                  Create account
                </button>
              </div>

              {resetView === "request" ? (
                <>
                  <div className="auth-card-heading">
                    <h2>Reset your password</h2>
                    <p>Enter your account email and we’ll generate a 6-digit verification code.</p>
                  </div>

                  {authNotice && (
                    <div className={`auth-notice ${authNotice.kind}`} role="status">{authNotice.text}</div>
                  )}

                  <form className="auth-form large" onSubmit={(event) => void handleRequestReset(event)}>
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

                    <button className="primary-btn full-w auth-submit" type="submit" disabled={authLoading}>
                      {authLoading ? "Sending code…" : "Send reset code"}
                    </button>
                  </form>

                  <div className="auth-reset-actions">
                    <button type="button" className="auth-link-btn" onClick={() => exitResetFlow("/login")}>
                      ← Back to log in
                    </button>
                    <button type="button" className="auth-link-btn" onClick={() => exitResetFlow("/signup")}>
                      Create new account
                    </button>
                  </div>
                </>
              ) : resetView === "verify" ? (
                <>
                  <div className="auth-card-heading">
                    <h2>Enter reset code</h2>
                    <p>
                      {resetEmailSent
                        ? <>We sent a 6-digit code to <strong>{email.trim()}</strong> (check inbox &amp; spam). It expires in {resetExpiresMinutes} minutes.</>
                        : <>Enter the 6-digit code for <strong>{email.trim()}</strong>. It expires in {resetExpiresMinutes} minutes.</>}
                    </p>
                  </div>

                  {authNotice && (
                    <div className={`auth-notice ${authNotice.kind}`} role="status">{authNotice.text}</div>
                  )}

                  {!resetEmailSent && (
                    <div className="auth-code-banner" role="note">
                      <div>
                        <div>Email delivery isn’t configured yet (set <code>BREVO_API_KEY</code> or <code>RESEND_API_KEY</code> on the server).</div>
                        {demoResetCode && <strong>{demoResetCode}</strong>}
                      </div>
                      {demoResetCode && (
                        <button
                          type="button"
                          className="secondary-btn"
                          onClick={() => setResetCode(demoResetCode)}
                        >
                          Fill code
                        </button>
                      )}
                    </div>
                  )}

                  <form className="auth-form large" onSubmit={(event) => void handleConfirmReset(event)}>
                    <label className="auth-field">
                      <span>6-digit reset code</span>
                      <input
                        ref={codeInputRef}
                        className="auth-code-input"
                        type="text"
                        inputMode="numeric"
                        pattern="\d{6}"
                        maxLength={6}
                        placeholder="000000"
                        autoComplete="one-time-code"
                        value={resetCode}
                        onChange={(event) => setResetCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                        required
                      />
                    </label>

                    <label className="auth-field">
                      <span>New password</span>
                      <div className="password-field">
                        <input
                          type={showNewPassword ? "text" : "password"}
                          placeholder="At least 8 characters"
                          autoComplete="new-password"
                          minLength={8}
                          maxLength={128}
                          value={newPassword}
                          onChange={(event) => setNewPassword(event.target.value)}
                          required
                        />
                        <button
                          type="button"
                          className="pw-toggle"
                          onClick={() => setShowNewPassword((value) => !value)}
                          aria-label={showNewPassword ? "Hide password" : "Show password"}
                        >
                          {showNewPassword ? "Hide" : "Show"}
                        </button>
                      </div>
                    </label>

                    {newPassword && (
                      <div className="pw-strength">
                        <div className="pw-bars">
                          {[1, 2, 3, 4].map((level) => (
                            <i key={level} className={level <= strength.score ? strength.tone : ""} />
                          ))}
                        </div>
                        <span>{strength.label}</span>
                      </div>
                    )}

                    <label className="auth-field">
                      <span>Confirm new password</span>
                      <input
                        type={showNewPassword ? "text" : "password"}
                        placeholder="Re-enter your new password"
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={128}
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        required
                      />
                    </label>

                    <button className="primary-btn full-w auth-submit" type="submit" disabled={authLoading}>
                      {authLoading ? "Updating password…" : "Reset password & sign in"}
                    </button>
                  </form>

                  <div className="auth-reset-actions">
                    <button type="button" className="auth-link-btn" onClick={() => { setResetView("request"); setAuthNotice(null); }}>
                      ← Change email
                    </button>
                    <button type="button" className="auth-link-btn" disabled={authLoading || resendCooldown > 0} onClick={() => void handleRequestReset()}>
                      {resendCooldown > 0 ? `Resend code (${resendCooldown}s)` : "Resend code"}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="auth-card-heading">
                    <h2>{mode === "signup" ? "Create your Twiggy account" : "Welcome back"}</h2>
                    <p>{mode === "signup" ? "Fresh account with its own profile, cart, and history." : "Log in to access your saved profile and past orders."}</p>
                  </div>

                  {authNotice && (
                    <div className={`auth-notice ${authNotice.kind}`} role="status">
                      <div>{authNotice.text}</div>
                      {isDuplicateEmailError && (
                        <div className="auth-inline-actions">
                          <button type="button" className="auth-link-btn" onClick={() => { setAuthNotice(null); setPassword(""); navigate("/login"); }}>
                            Log in instead
                          </button>
                          <span aria-hidden="true">·</span>
                          <button type="button" className="auth-link-btn" onClick={openForgotPassword}>
                            Forgot password?
                          </button>
                        </div>
                      )}
                    </div>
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
                      <span className="auth-label-row">
                        <span>Password</span>
                        {mode === "login" && (
                          <button type="button" className="auth-link-btn" onClick={openForgotPassword}>
                            Forgot password?
                          </button>
                        )}
                      </span>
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
            </>
          )}
        </div>
      </div>
      </main>
    </div>
  );
}
