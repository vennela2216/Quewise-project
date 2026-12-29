import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Activity, Clock3, Eye, EyeOff, LogIn, ShieldCheck } from "lucide-react";
import { authApi } from "../api/authApi.js";
import { saveUser } from "../utils/session.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import { notifyToast } from "../../../shared/utils/toastEvents.js";
import HeroIllustration from "../../../shared/components/HeroIllustration.jsx";
import RotatingQuoteBanner from "../../../shared/components/RotatingQuoteBanner.jsx";
import { validateForm } from "../../../shared/utils/formValidation.js";

const DEMO_CREDENTIALS = {
  ORG_ADMIN: { email: "admin@citycare.org", password: "Pass@123", label: "Fill Admin Demo" },
  STAFF: { email: "priya@citycare.org", password: "Pass@123", label: "Fill Staff Demo" },
};

export default function LoginPage() {
  const navigate = useNavigate();
  const [selectedTab, setSelectedTab] = useState("ORG_ADMIN");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function fillDemoCredentials(role) {
    const credentials = DEMO_CREDENTIALS[role];
    setSelectedTab(role);
    setEmail(credentials.email);
    setPassword(credentials.password);
    setError("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!validateForm(e, setError)) return;
    setError("");
    setLoading(true);
    try {
      const user = saveUser(await authApi.login(email.trim(), password));
      notifyToast(`Welcome back, ${user.fullName}! Signed in as ${user.role}.`);
      navigate(user.role === "ORG_ADMIN" ? "/admin/dashboard" : "/staff/desk");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="container login-page">
      <RotatingQuoteBanner />
      <div className="login-layout">
        <section className="login-visual">
          <span className="hero-kicker">Your service, in sync</span>
          <h1>One calm workspace. Every queue in motion.</h1>
          <p>Live counter updates, fair routing, and a clear view of the next step.</p>
          <div className="login-visual-badges" aria-label="Workspace capabilities">
            <span><Activity size={15} /> Live queue pulse</span>
            <span><Clock3 size={15} /> Clear wait windows</span>
            <span><ShieldCheck size={15} /> Tenant-aware access</span>
          </div>
          <HeroIllustration nowServing="VIT-004" />
        </section>
      <div className="card auth-card">
        <span className="badge badge-blue">WORKSPACE SIGN IN</span>
        <h2 className="page-title" style={{ fontSize: 24, marginTop: 10 }}>
          Welcome back
        </h2>
        <p className="muted-text" style={{ marginTop: 0 }}>
          Sign in to open your organization admin or staff dispatch console.
        </p>

        <div className="role-tabs">
          <button
            type="button"
            className={selectedTab === "ORG_ADMIN" ? "role-tab active" : "role-tab"}
            onClick={() => setSelectedTab("ORG_ADMIN")}
          >
            Organization Admin
          </button>
          <button
            type="button"
            className={selectedTab === "STAFF" ? "role-tab active" : "role-tab"}
            onClick={() => setSelectedTab("STAFF")}
          >
            Counter Staff
          </button>
        </div>
        <div className="demo-credential-row" aria-label="Demo account autofill">
          {Object.entries(DEMO_CREDENTIALS).map(([role, credentials]) => (
            <button key={role} type="button" className="demo-credential-pill" onClick={() => fillDemoCredentials(role)}>
              {credentials.label}
            </button>
          ))}
        </div>

        <form noValidate onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="loginEmail">Work Email</label>
            <input
              id="loginEmail"
              className="form-control"
              type="email"
              maxLength="150"
              placeholder={selectedTab === "ORG_ADMIN" ? "admin@citycare.org" : "priya@citycare.org"}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="loginPassword">Password</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                id="loginPassword"
                className="form-control"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                minLength="6"
                maxLength="255"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setShowPassword(!showPassword)}
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
            <LogIn size={16} /> {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        {error && <div className="alert alert-error">{error}</div>}

        <div className="alert alert-info" style={{ marginTop: 16, fontSize: 12.5 }}>
          <div>
            Demo credentials are filled automatically above when the matching seed accounts are present.
          </div>
        </div>

        <p className="muted-text" style={{ marginBottom: 0 }}>
          <Link to="/reset-password">Forgot / Reset Password?</Link>
        </p>
        <hr className="divider" />
        <p className="muted-text" style={{ margin: 0 }}>
          New organization? <Link to="/register-org">Create workspace</Link>
        </p>
      </div>
      </div>
    </div>
  );
}
