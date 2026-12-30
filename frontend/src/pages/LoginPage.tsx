import React, { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ArrowLeft, KeyRound, Lock, ShieldCheck, UserCheck } from "lucide-react";
import dilgLogo from "@/assets/dilg-logo.png";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";

const DEMO_ACCOUNTS = [
  { label: "Admin", username: "demo_admin" },
  { label: "Super Admin", username: "demo_super_admin" },
  { label: "Personnel", username: "demo_personnel" },
  { label: "Encoder", username: "demo_encoder" },
  { label: "Reviewer", username: "demo_reviewer" },
  { label: "Approver", username: "demo_approver" },
  { label: "Read-Only", username: "demo_viewer" }
];

export function LoginPage() {
  const { isAuthenticated, login } = useAuth();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState("demo_admin");
  const [password, setPassword] = useState("DemoPass@2026!");
  const [mfaStep, setMfaStep] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await login(
        identifier.trim(),
        password,
        mfaStep ? totpCode.trim() : undefined
      );
      if (result.mfaRequired) {
        setMfaStep(true);
        return;
      }
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#eef2f7]">
      <div className="border-b border-[#061325] bg-[#081a33] px-6 py-1.5 text-xs text-slate-200">
        <span className="font-gov-serif uppercase text-[#fcd116]">Republic of the Philippines</span>
        <span className="mx-2 text-slate-500">•</span>
        <span>Department of the Interior and Local Government — Iloilo Provincial Office</span>
      </div>
      <div className="gov-tricolor-bar" />

      <div className="mx-auto flex min-h-[calc(100vh-36px)] max-w-5xl items-center justify-center p-4 sm:p-8">
        <div className="grid w-full overflow-hidden rounded-md border border-slate-200 bg-white shadow-xl lg:grid-cols-12">
          {/* Left Institutional Showcase Panel */}
          <div className="flex flex-col justify-between bg-[#0f2a4a] p-8 text-white lg:col-span-5">
            <div>
              <div className="flex items-center gap-3.5">
                <img
                  src={dilgLogo}
                  alt="Official DILG Seal"
                  className="h-16 w-16 rounded-full bg-white p-1 shadow-md"
                />
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-widest text-[#fcd116]">
                    Republic of the Philippines
                  </div>
                  <h1 className="font-gov-serif text-2xl font-bold tracking-wide text-white">
                    DILG-AID
                  </h1>
                </div>
              </div>

              <p className="mt-5 text-sm font-medium leading-relaxed text-blue-100">
                Department of the Interior and Local Government Assistance, Information &amp;
                Administration Dashboard
              </p>

              <div className="mt-6 space-y-3 text-xs text-slate-200">
                <div className="flex items-start gap-2.5 rounded border border-white/10 bg-white/5 p-3">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#fcd116]" />
                  <span>
                    Role-based access control, optional TOTP Multi-Factor Authentication, login
                    monitoring, and immutable audit trails.
                  </span>
                </div>
                <div className="flex items-start gap-2.5 rounded border border-white/10 bg-white/5 p-3">
                  <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#fcd116]" />
                  <span>
                    Assistive OCR &amp; AI document intelligence with mandatory human verification
                    before administrative acceptance.
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-8 border-t border-white/15 pt-4 text-[11px] leading-relaxed text-blue-200">
              OJT Prototype Build for evaluation workflows. Demonstration accounts and records labeled{" "}
              <strong className="text-white">[DEMO]</strong> are fictional test fixtures, not official
              government issuances.
            </div>
          </div>

          {/* Right Form Panel */}
          <div className="p-8 lg:col-span-7">
            <div className="mb-6">
              <div className="inline-flex items-center gap-1.5 rounded bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#0f2a4a]">
                <Lock className="h-3.5 w-3.5" />
                {mfaStep ? "Two-Factor Security Verification" : "Authorized Personnel Sign-In"}
              </div>
              <h2 className="mt-2 text-xl font-bold text-slate-900">
                {mfaStep ? "Enter 6-Digit Authenticator Code" : "Access DILG-AID Portal"}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {mfaStep
                  ? `Provide the 6-digit TOTP code generated for ${identifier}.`
                  : "Sign in with your assigned institutional username or email address."}
              </p>
            </div>

            {error ? (
              <div className="mb-4 rounded border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
                {error}
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="space-y-4">
              {!mfaStep ? (
                <>
                  <div>
                    <Label htmlFor="identifier">Username or Institutional Email</Label>
                    <Input
                      id="identifier"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="e.g. demo_admin"
                      autoComplete="username"
                      required
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="password">Password</Label>
                    <Input
                      id="password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      required
                      className="mt-1"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <Label htmlFor="totpCode">Authenticator 6-Digit Code</Label>
                  <div className="relative mt-1">
                    <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                      id="totpCode"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="000000"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      autoFocus
                      className="pl-9 font-mono text-base tracking-[0.35em]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMfaStep(false);
                      setTotpCode("");
                      setError(null);
                    }}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#0f2a4a] hover:underline"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to username &amp; password
                  </button>
                </div>
              )}

              <Button type="submit" disabled={isSubmitting} className="w-full">
                {isSubmitting
                  ? "Verifying credentials..."
                  : mfaStep
                    ? "Verify Code & Sign In"
                    : "Sign In to DILG-AID"}
              </Button>
            </form>

            {!mfaStep ? (
              <div className="mt-6 border-t border-slate-100 pt-4">
                <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-semibold uppercase tracking-wide">
                    [DEMO] Quick Role Sign-In Presets
                  </span>
                  <span className="font-mono text-[10px]">Pass: DemoPass@2026!</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {DEMO_ACCOUNTS.map((acct) => (
                    <button
                      key={acct.username}
                      type="button"
                      onClick={() => {
                        setIdentifier(acct.username);
                        setPassword("DemoPass@2026!");
                        setError(null);
                      }}
                      className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-[#0f2a4a]/40 hover:bg-blue-50/50 hover:text-[#0f2a4a]"
                    >
                      {acct.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
