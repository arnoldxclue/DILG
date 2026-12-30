import React, { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { AlertCircle, CheckCircle2, Lock, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import dilgLogo from "@/assets/dilg-logo.png";
import { useAuth } from "@/hooks/useAuth";
import { ApiClientError } from "@/services/apiClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { DemoBadge } from "@/components/ui/badge";

const DEMO_ACCOUNTS = [
  { label: "Admin", username: "demo_admin", role: "System Administrator" },
  { label: "Personnel", username: "demo_personnel", role: "DILG Personnel" },
  { label: "Reviewer", username: "demo_reviewer", role: "Document Reviewer" },
  { label: "Viewer", username: "demo_viewer", role: "Report Viewer" }
];

export function LoginPage() {
  const { isAuthenticated, isLoading, login } = useAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isLoading && isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await login(identifier.trim(), password);
      toast.success("Signed in successfully");
      navigate("/");
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : "Unable to sign in";
      setErrorMessage(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (username: string) => {
    setIdentifier(username);
    setPassword("DemoPass@2026!");
    setErrorMessage(null);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#f4f6f9]">
      {/* Official GovPH Top Strip */}
      <header className="border-b border-[#163a66] bg-[#08192e] px-4 py-2 text-[11px] text-slate-200 lg:px-8">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-medium tracking-wide">
            <span className="font-gov-serif uppercase text-[#fcd116]">Republic of the Philippines</span>
            <span className="text-slate-500">|</span>
            <span className="uppercase">Department of the Interior and Local Government</span>
          </div>
          <span className="text-slate-300">Iloilo Provincial Office · Official Portal Prototype</span>
        </div>
      </header>
      <div className="gov-tricolor-bar w-full" />

      <div className="flex flex-1 items-center justify-center px-4 py-8">
        <div className="grid w-full max-w-4xl overflow-hidden rounded-sm border border-slate-300 bg-white shadow-md md:grid-cols-12">
          {/* Left Institutional Identity Column */}
          <div className="flex flex-col justify-between bg-[#0b223f] p-7 text-slate-100 md:col-span-5">
            <div className="space-y-4">
              <div className="flex items-center gap-3.5">
                <img
                  src={dilgLogo}
                  alt="Official DILG Seal"
                  className="h-20 w-20 shrink-0 rounded-full bg-white p-1 shadow-md ring-2 ring-[#fcd116]/80"
                />
                <div>
                  <p className="font-gov-serif text-[11px] uppercase tracking-wider text-[#fcd116]">
                    Republic of the Philippines
                  </p>
                  <p className="mt-0.5 text-sm font-bold leading-snug text-white">
                    Department of the Interior and Local Government
                  </p>
                  <p className="mt-0.5 text-xs text-slate-300">Iloilo Provincial Office</p>
                </div>
              </div>

              <div className="border-t border-white/15 pt-4">
                <h1 className="text-lg font-bold tracking-wide text-white">DILG-AID Portal</h1>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  AI-Assisted Document Intelligence and Compliance Monitoring System for Local Government Unit (LGU) submissions.
                </p>
              </div>

              <ul className="space-y-2 pt-2 text-xs text-slate-200">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#fcd116]" />
                  <span>Protected LGU Document Repository &amp; SHA-256 Integrity Audits</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#fcd116]" />
                  <span>On-Host OCR Extraction, Classification &amp; Human-Verified Summaries</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#fcd116]" />
                  <span>Configurable Submission Monitoring &amp; Official Audit Trail</span>
                </li>
              </ul>
            </div>

            <div className="mt-6 flex items-start gap-2 rounded-sm border border-white/15 bg-[#08192e]/80 p-3 text-[11px] text-slate-300">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#fcd116]" />
              <span>
                Data Privacy Act (RA 10173) aligned architecture. Authorized personnel access only.
              </span>
            </div>
          </div>

          {/* Right Sign-In Column */}
          <div className="flex flex-col justify-between p-7 md:col-span-7">
            <div className="space-y-5">
              <div className="border-b border-slate-200 pb-3">
                <h2 className="flex items-center gap-2 text-base font-bold text-[#0b223f]">
                  <Lock className="h-4 w-4" />
                  Authorized Personnel Sign In
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Enter your assigned DILG-AID account credentials to access the workspace.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {errorMessage ? (
                  <div className="flex items-start gap-2 rounded-sm border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="identifier">Email or Username</Label>
                  <Input
                    id="identifier"
                    type="text"
                    autoComplete="username"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="e.g., demo_admin or user@dilg-aid.local"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                  />
                </div>

                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? "Verifying Credentials..." : "Sign In to DILG-AID"}
                </Button>
              </form>

              <Card className="border-amber-200 bg-amber-50/70">
                <CardHeader className="border-amber-200/80 bg-amber-50/90 py-2.5">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-xs text-amber-950">Local Testing Demo Accounts</CardTitle>
                    <DemoBadge label="DEMO SEED" />
                  </div>
                  <CardDescription className="text-[11px] text-amber-900">
                    Fictional OJT test accounts. Seed password: <code>DemoPass@2026!</code>
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-2 py-2.5">
                  {DEMO_ACCOUNTS.map((acct) => (
                    <button
                      key={acct.username}
                      type="button"
                      onClick={() => fillDemo(acct.username)}
                      className="rounded-sm border border-amber-300 bg-white px-2.5 py-1.5 text-left transition hover:bg-amber-100/70"
                    >
                      <p className="text-xs font-semibold text-slate-900">{acct.label}</p>
                      <p className="text-[11px] text-slate-500">{acct.role}</p>
                    </button>
                  ))}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>

      <footer className="border-t border-slate-200 bg-white px-4 py-2.5 text-center text-[11px] text-slate-500">
        Department of the Interior and Local Government — Iloilo Provincial Office | DILG-AID System (Academic OJT Prototype)
      </footer>
    </div>
  );
}
