import React, { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ShieldCheck, Lock, AlertCircle } from "lucide-react";
import { toast } from "sonner";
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-100 px-4 py-8">
      <div className="w-full max-w-md space-y-5">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-md bg-[#0f2a4a] text-white shadow-sm">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">DILG-AID</h1>
          <p className="mt-1 text-xs text-slate-600">
            AI-Assisted Document Intelligence and Compliance Monitoring System
          </p>
          <p className="text-[11px] font-medium text-[#0f2a4a]">
            DILG Iloilo Provincial Office (OJT Platform)
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Lock className="h-4 w-4 text-[#0f2a4a]" />
              Authorized Personnel Sign In
            </CardTitle>
            <CardDescription>
              Sign in with your assigned office or local demonstration account.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMessage ? (
                <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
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
                {submitting ? "Signing in..." : "Sign In"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="border-amber-200 bg-amber-50/60">
          <CardHeader className="border-amber-200/80 py-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xs text-amber-950">Local Testing Demo Accounts</CardTitle>
              <DemoBadge label="DEMO SEED" />
            </div>
            <CardDescription className="text-[11px] text-amber-900">
              For local OJT evaluation only. Seed password: <code>DemoPass@2026!</code>
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2 py-3">
            {DEMO_ACCOUNTS.map((acct) => (
              <button
                key={acct.username}
                type="button"
                onClick={() => fillDemo(acct.username)}
                className="rounded border border-amber-300 bg-white px-2.5 py-1.5 text-left transition hover:bg-amber-100/70"
              >
                <p className="text-xs font-semibold text-slate-900">{acct.label}</p>
                <p className="text-[11px] text-slate-500">{acct.role}</p>
              </button>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
