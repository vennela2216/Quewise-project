import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Building2 } from "lucide-react";
import { v2Api } from "../../../shared/api/v2Api.js";
import { saveUser } from "../utils/session.js";
import { INDUSTRY_PRESETS, saveOrgLabels } from "../utils/orgLabels.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import { notifyToast } from "../../../shared/utils/toastEvents.js";
import { validateForm } from "../../../shared/utils/formValidation.js";

export default function RegisterOrgPage() {
  const navigate = useNavigate();
  const [industry, setIndustry] = useState("CLINIC");
  const [orgName, setOrgName] = useState("");
  const [orgCode, setOrgCode] = useState("");
  const [visitorLabel, setVisitorLabel] = useState("Patient");
  const [stationLabel, setStationLabel] = useState("Room");
  const [branchName, setBranchName] = useState("Main OPD Wing");
  const [branchAddress, setBranchAddress] = useState("");
  const [fullName, setFullName] = useState("");
  const [staffPin, setStaffPin] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function handlePresetChange(newIndustry) {
    setIndustry(newIndustry);
    const p = INDUSTRY_PRESETS[newIndustry] || INDUSTRY_PRESETS.GENERAL;
    setVisitorLabel(p.visitor);
    setStationLabel(p.station);
    setBranchName(p.defaultBranch);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!validateForm(e, setError)) return;
    setError("");
    setLoading(true);
    try {
      const cleanCode = orgCode.trim().toUpperCase();
      const registration = await v2Api.registerOrg({
        orgCode: cleanCode,
        orgName: orgName.trim(),
        industryType: industry,
        uiLabelsJson: JSON.stringify({
          visitor: visitorLabel.trim(),
          station: stationLabel.trim(),
          location: (INDUSTRY_PRESETS[industry] || INDUSTRY_PRESETS.GENERAL).location,
        }),
        branchName: branchName.trim(),
        address: branchAddress.trim(),
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        staffPin: staffPin.trim(),
      });

      const p = INDUSTRY_PRESETS[industry] || INDUSTRY_PRESETS.GENERAL;
      saveOrgLabels(cleanCode, {
        industry,
        visitor: visitorLabel.trim(),
        station: stationLabel.trim(),
        location: p.location,
      });

      saveUser(registration.user || registration);
      notifyToast(`Organization '${orgName.trim()}' created! Workspace code: ${cleanCode}.`);
      navigate("/admin/dashboard");
    } catch (err) {
      setError(getErrorMessage(err));
      setLoading(false);
    }
  }

  return (
    <div className="container">
      <div className="card register-card">
        <span className="badge badge-blue">SELF-SERVICE ONBOARDING</span>
        <h2 className="page-title" style={{ fontSize: 24, marginTop: 10 }}>
          <Building2 size={22} style={{ verticalAlign: "middle", marginRight: 6 }} />
          Register Your Organization
        </h2>
        <p className="muted-text" style={{ marginTop: 0 }}>
          Creates your isolated workspace, primary branch, and ORG_ADMIN account in one step.
        </p>

        <form noValidate onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="industryPreset">Sector / Industry Preset</label>
            <select
              id="industryPreset"
              className="form-control"
              value={industry}
              onChange={(e) => handlePresetChange(e.target.value)}
            >
              <option value="CLINIC">Hospital / Diagnostic Clinic</option>
              <option value="BANK">Bank / Financial Branch</option>
              <option value="COLLEGE">University / College Admin Block</option>
              <option value="VISA">Visa / Passport / Govt Office</option>
              <option value="GENERAL">Other / Custom Organization</option>
            </select>
          </div>

          <div className="grid-2">
            <div className="form-group">
              <label htmlFor="orgName">Organization Name</label>
              <input id="orgName" className="form-control" value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="e.g. CityCare Clinic" minLength="2" maxLength="120" required />
            </div>
            <div className="form-group">
              <label htmlFor="orgCode">Unique Org Code</label>
              <input id="orgCode" className="form-control" value={orgCode} onChange={(e) => setOrgCode(e.target.value)} placeholder="e.g. CITY-CARE" minLength="2" maxLength="32" pattern="[A-Za-z0-9-]{2,32}" title="Use 2-32 letters, numbers, or hyphens." required />
            </div>
            <div className="form-group">
              <label htmlFor="visitorLabel">Visitor Label</label>
              <input id="visitorLabel" className="form-control" value={visitorLabel} onChange={(e) => setVisitorLabel(e.target.value)} maxLength="32" required />
            </div>
            <div className="form-group">
              <label htmlFor="stationLabel">Service Station Label</label>
              <input id="stationLabel" className="form-control" value={stationLabel} onChange={(e) => setStationLabel(e.target.value)} maxLength="32" required />
            </div>
            <div className="form-group">
              <label htmlFor="branchName">Primary Location Name</label>
              <input id="branchName" className="form-control" value={branchName} onChange={(e) => setBranchName(e.target.value)} minLength="2" maxLength="120" required />
            </div>
            <div className="form-group">
              <label htmlFor="branchAddress">Street Address</label>
              <input id="branchAddress" className="form-control" value={branchAddress} onChange={(e) => setBranchAddress(e.target.value)} placeholder="MG Road, Bengaluru" minLength="2" maxLength="255" required />
            </div>
          </div>

          <hr className="divider" />

          <div className="grid-2">
            <div className="form-group">
              <label htmlFor="fullName">Admin Full Name</label>
              <input id="fullName" className="form-control" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ananya Rao" minLength="2" maxLength="100" required />
            </div>
            <div className="form-group">
              <label htmlFor="staffPin">4-Digit Admin PIN</label>
              <input id="staffPin" className="form-control" value={staffPin} onChange={(e) => setStaffPin(e.target.value.replace(/\D/g, "").slice(0, 4))} minLength="4" maxLength="4" pattern="[0-9]{4}" title="Enter exactly 4 digits." placeholder="1234" required />
            </div>
            <div className="form-group">
              <label htmlFor="email">Admin Work Email</label>
              <input id="email" className="form-control" type="email" maxLength="150" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@org.com" required />
            </div>
            <div className="form-group">
              <label htmlFor="password">Password</label>
              <input id="password" className="form-control" type="password" minLength="6" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Min 6 characters" required />
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-full btn-lg" disabled={loading}>
            {loading ? "Creating workspace..." : "Create Workspace & Sign In"}
          </button>
        </form>

        {error && <div className="alert alert-error">{error}</div>}

        <p className="muted-text" style={{ marginTop: 14, marginBottom: 0 }}>
          Already registered? <Link to="/login">Sign in here</Link>
        </p>
      </div>
    </div>
  );
}
