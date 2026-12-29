import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, BadgeCheck, BarChart3, Building2, Landmark, LogIn, QrCode, Ticket, Users } from "lucide-react";
import HeroIllustration from "../../../shared/components/HeroIllustration.jsx";
import RotatingQuoteBanner from "../../../shared/components/RotatingQuoteBanner.jsx";
import WorkspaceIllustration from "../../../shared/components/WorkspaceIllustration.jsx";
import { validateForm } from "../../../shared/utils/formValidation.js";

const DEMO_VENUES = [
  { code: "CITY-HOSP", label: "City Hospital", Icon: Building2, kind: "hospital" },
  { code: "SBI-KORA", label: "SBI Kora", Icon: Landmark, kind: "bank" },
  { code: "RTO-BLR1", label: "RTO Bengaluru", Icon: BadgeCheck, kind: "rto" },
];

export default function LandingPage() {
  const navigate = useNavigate();
  const [orgCode, setOrgCode] = useState("");
  const [joinError, setJoinError] = useState("");

  function joinVenue(code) {
    const normalizedCode = code.trim().toUpperCase();
    if (normalizedCode) navigate(`/org/${encodeURIComponent(normalizedCode)}`);
  }

  function handleJoinSubmit(event) {
    event.preventDefault();
    if (!validateForm(event, setJoinError)) return;
    setJoinError("");
    joinVenue(orgCode);
  }

  return (
    <div className="container public-home">
      <section className="hero-banner landing-hero">
        <div>
          <span className="hero-kicker">QueueWise Pro · Smart service flow</span>
          <h1>Make waiting feel <span className="hero-gradient-text">effortless.</span></h1>
          <p>Join from anywhere, follow your live ticket, and arrive when your service is ready.</p>
          <div className="hero-proof-row">
            <span><QrCode size={16} /> Live arrival QR</span>
            <span><Ticket size={16} /> Digital ticket</span>
            <span><BadgeCheck size={16} /> Clear updates</span>
          </div>
        </div>
        <div className="hero-visual">
          <HeroIllustration nowServing="A102" />
        </div>
      </section>

      <RotatingQuoteBanner />

      <header className="landing-heading">
        <span className="hero-kicker">Choose a path</span>
        <h2 className="page-title">How would you like to continue?</h2>
      </header>

      <section className="grid-3 landing-entry-grid" aria-label="Get started">
        <article className="card landing-entry-card landing-visitor-card">
          <div className="entry-art entry-art-emerald"><QrCode size={28} /><Ticket size={20} /></div>
          <h3 className="card-title">Visitor Queue Join</h3>
          <p className="muted-text">Enter your venue code or choose a demo venue to book a digital ticket.</p>
          <form noValidate onSubmit={handleJoinSubmit}>
            <div className="form-group">
              <label htmlFor="orgCodeInput">Organization code</label>
              <input
                id="orgCodeInput"
                className="form-control"
                type="text"
                placeholder="e.g. CITY-HOSP"
                minLength="2"
                maxLength="32"
                pattern="[A-Za-z0-9-]{2,32}"
                title="Use 2-32 letters, numbers, or hyphens."
                value={orgCode}
                onChange={(event) => { setOrgCode(event.target.value); setJoinError(""); }}
                required
              />
            </div>
            {joinError && <div className="alert alert-error" role="alert">{joinError}</div>}
            <button type="submit" className="btn btn-success btn-full">
              Continue to Venue <ArrowRight size={16} />
            </button>
          </form>
          <div className="venue-demo-grid" aria-label="Demo venues">
            {DEMO_VENUES.map(({ code, label, Icon, kind }) => (
              <button
                key={code}
                type="button"
                className={`venue-demo-card venue-${kind}`}
                onClick={() => joinVenue(code)}
                aria-label={`Join ${label}, ${code}`}
              >
                <span className="venue-emblem"><Icon size={20} /></span>
                <span><strong>{code}</strong><small>{label}</small></span>
              </button>
            ))}
          </div>
        </article>

        <Link to="/register-org" className="card landing-entry-card landing-entry-link landing-org-card">
          <div className="entry-art entry-art-indigo"><Building2 size={32} /></div>
          <h3 className="card-title">Create Your Queue Workspace</h3>
          <p className="muted-text">Create a workspace, configure your first location, and invite your team.</p>
          <div className="landing-entry-middle flex-1 flex items-center justify-center my-4">
            <div className="workspace-art-float">
              <WorkspaceIllustration kind="branches" />
            </div>
            <div className="workspace-feature-pills">
              <span><Building2 size={14} /> Custom Services</span>
              <span><QrCode size={14} /> 5-Min Rotating QR</span>
              <span><BarChart3 size={14} /> Live Heatmaps</span>
            </div>
          </div>
          <span className="btn btn-coral">Create Workspace <ArrowRight size={16} /></span>
        </Link>

        <Link to="/login" className="card landing-entry-card landing-entry-link landing-login-card">
          <div className="entry-art entry-art-slate"><LogIn size={30} /><BadgeCheck size={17} /></div>
          <h3 className="card-title">Authorized Workspace Sign In</h3>
          <p className="muted-text">Open your organization studio or staff dispatch workstation.</p>
          <div className="landing-entry-middle flex-1 flex items-center justify-center my-4">
            <div className="workspace-art-float">
              <WorkspaceIllustration kind="workstation" />
            </div>
            <div className="workspace-feature-pills workspace-role-pills">
              <span><Building2 size={14} /> Org Admin Studio</span>
              <span><Users size={14} /> Counter Staff Console</span>
            </div>
          </div>
          <span className="btn btn-primary">Sign In <ArrowRight size={16} /></span>
        </Link>
      </section>
    </div>
  );
}
