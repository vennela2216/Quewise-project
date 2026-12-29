import { useState } from "react";
import { Link } from "react-router-dom";
import { KeyRound } from "lucide-react";
import { authApi } from "../api/authApi.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import useActionStatus from "../../../shared/hooks/useActionStatus.js";
import { validateForm } from "../../../shared/utils/formValidation.js";

export default function ResetPasswordPage() {
  const [forgotEmail, setForgotEmail] = useState("");
  const [generatedToken, setGeneratedToken] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useActionStatus();
  const [error, setError] = useState("");

  async function handleRequestToken(e) {
    e.preventDefault();
    if (!validateForm(e, setError)) return;
    setMessage("");
    setError("");
    try {
      const data = await authApi.forgotPassword(forgotEmail.trim());
      setGeneratedToken(data.resetToken);
      setResetToken(data.resetToken);
      setMessage("Reset token generated and auto-filled below.");
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    if (!validateForm(e, setError)) return;
    setMessage("");
    setError("");
    try {
      const data = await authApi.resetPassword(resetToken.trim(), newPassword);
      setMessage(data.message || "Password updated successfully.");
      setNewPassword("");
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  return (
    <div className="container">
      <div className="card auth-card">
        <span className="badge badge-amber">ACCOUNT RECOVERY</span>
        <h2 className="page-title" style={{ fontSize: 22, marginTop: 10 }}>
          <KeyRound size={18} style={{ verticalAlign: "middle", marginRight: 6 }} />
          1. Request Reset Token
        </h2>
        <form noValidate onSubmit={handleRequestToken}>
          <div className="form-group">
            <label htmlFor="forgotEmail">Account Email</label>
            <input id="forgotEmail" className="form-control" type="email" placeholder="priya@citycare.org" value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} required />
          </div>
          <button type="submit" className="btn btn-primary btn-full">Generate Reset Token</button>
        </form>

        {generatedToken && (
          <div className="mono-box" style={{ marginTop: 12 }}>
            Token: {generatedToken}
          </div>
        )}

        <hr className="divider" />

        <h3 className="card-title" style={{ marginBottom: 12 }}>2. Set New Password</h3>
        <form noValidate onSubmit={handleResetPassword}>
          <div className="form-group">
            <label htmlFor="resetToken">Reset Token</label>
            <input id="resetToken" className="form-control" value={resetToken} onChange={(e) => setResetToken(e.target.value)} required />
          </div>
          <div className="form-group">
            <label htmlFor="newPassword">New Password</label>
            <input id="newPassword" className="form-control" type="password" minLength="6" maxLength="255" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
          </div>
          <button type="submit" className="btn btn-success btn-full">Update Password</button>
        </form>

        {message && <div className="alert alert-success">{message}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        <p className="muted-text" style={{ marginBottom: 0 }}>
          <Link to="/login">Back to Sign In</Link>
        </p>
      </div>
    </div>
  );
}
