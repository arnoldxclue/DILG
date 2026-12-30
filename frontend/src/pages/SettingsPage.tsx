import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, KeyRound, Plus, Settings, ShieldCheck, ShieldOff, Tags, Trash2, User } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { ApiClientError, setStoredToken } from "@/services/apiClient";
import { authApi, categoryApi, settingsApi } from "@/services/endpoints";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/utils/formatters";

export function SettingsPage() {
  const { user, refreshUser, hasRole } = useAuth();
  const isAdmin = hasRole("ADMIN");
  const queryClient = useQueryClient();

  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [positionTitle, setPositionTitle] = useState(user?.positionTitle ?? "");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  // MFA Setup State
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState("");
  const [disablePw, setDisablePw] = useState("");
  const [disableCode, setDisableCode] = useState("");

  // System Settings (Admin)
  const [trackingPrefix, setTrackingPrefix] = useState("DILG-ILO");
  const [assistancePrefix, setAssistancePrefix] = useState("DILG-AR");
  const [confidenceThreshold, setConfidenceThreshold] = useState("0.65");
  const [verificationNotice, setVerificationNotice] = useState("");

  // Category Creation (Admin)
  const [catCode, setCatCode] = useState("");
  const [catName, setCatName] = useState("");
  const [catKeywords, setCatKeywords] = useState("");

  const settingsQuery = useQuery({
    queryKey: ["settings"],
    queryFn: () => settingsApi.get()
  });

  const categoriesQuery = useQuery({
    queryKey: ["categories", "settings"],
    queryFn: () => categoryApi.list(true),
    enabled: isAdmin
  });

  const loginHistoryQuery = useQuery({
    queryKey: ["auth", "login-history", "self"],
    queryFn: () => authApi.loginHistory({ scope: "self", limit: 12 })
  });

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setPositionTitle(user.positionTitle ?? "");
    }
  }, [user]);

  useEffect(() => {
    const s = settingsQuery.data?.data;
    if (s) {
      const tp = s.trackingPrefix as { prefix?: string } | undefined;
      const ap = s.assistancePrefix as { prefix?: string } | undefined;
      const th = s.aiConfidenceThreshold as { threshold?: number } | undefined;
      const vn = s.aiVerificationNotice as { message?: string } | undefined;
      if (tp?.prefix) setTrackingPrefix(tp.prefix);
      if (ap?.prefix) setAssistancePrefix(ap.prefix);
      if (th?.threshold !== undefined) setConfidenceThreshold(String(th.threshold));
      if (vn?.message) setVerificationNotice(vn.message);
    }
  }, [settingsQuery.data]);

  const profileMutation = useMutation({
    mutationFn: () => authApi.updateProfile(fullName.trim(), positionTitle.trim() || null),
    onSuccess: async () => {
      toast.success("Profile updated");
      await refreshUser();
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Update failed")
  });

  const passwordMutation = useMutation({
    mutationFn: () => authApi.changePassword(currentPassword, newPassword),
    onSuccess: (res) => {
      setStoredToken(res.data.token);
      setCurrentPassword("");
      setNewPassword("");
      toast.success("Password updated and active session refreshed");
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Password change failed")
  });

  const setupMfaMutation = useMutation({
    mutationFn: () => authApi.setupMfa(),
    onSuccess: (res) => {
      setMfaSetup({ secret: res.data.secret, otpauthUri: res.data.otpauthUri });
      toast.info("Scan or copy the Base32 key into Google Authenticator / Authy, then confirm your 6-digit code.");
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "MFA setup failed")
  });

  const verifyMfaMutation = useMutation({
    mutationFn: () => authApi.verifyMfa(mfaVerifyCode.trim()),
    onSuccess: async (res) => {
      toast.success(res.message);
      setMfaSetup(null);
      setMfaVerifyCode("");
      await refreshUser();
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "MFA verification failed")
  });

  const disableMfaMutation = useMutation({
    mutationFn: () => authApi.disableMfa(disablePw, disableCode.trim() || undefined),
    onSuccess: async (res) => {
      toast.success(res.message);
      setDisablePw("");
      setDisableCode("");
      await refreshUser();
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to disable MFA")
  });

  const sysSettingsMutation = useMutation({
    mutationFn: () =>
      settingsApi.update({
        trackingPrefix,
        assistancePrefix,
        aiConfidenceThreshold: Number(confidenceThreshold),
        aiVerificationNotice: verificationNotice
      }),
    onSuccess: () => {
      toast.success("System settings saved");
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to save settings")
  });

  const createCategoryMutation = useMutation({
    mutationFn: () =>
      categoryApi.create({
        code: catCode.trim().toUpperCase(),
        name: catName.trim(),
        classificationKeywords: catKeywords
          .split(",")
          .map((k) => k.trim())
          .filter(Boolean)
      }),
    onSuccess: () => {
      toast.success("Category created");
      setCatCode("");
      setCatName("");
      setCatKeywords("");
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to add category")
  });

  const removeCategoryMutation = useMutation({
    mutationFn: (id: string) => categoryApi.remove(id),
    onSuccess: (res) => {
      toast.success(res.message);
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to update category")
  });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-4 w-4 text-[#0f2a4a]" />
              User Profile
            </CardTitle>
            <CardDescription>Update your display name and office designation</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                profileMutation.mutate();
              }}
              className="space-y-4"
            >
              <div className="space-y-1">
                <Label htmlFor="prof-name">Full Name</Label>
                <Input
                  id="prof-name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="prof-pos">Position / Title</Label>
                <Input
                  id="prof-pos"
                  value={positionTitle}
                  onChange={(e) => setPositionTitle(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={profileMutation.isPending}>
                {profileMutation.isPending ? "Saving..." : "Save Profile"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#0f2a4a]" />
              Change Password
            </CardTitle>
            <CardDescription>
              Changing your password invalidates all previous JWT tokens
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                passwordMutation.mutate();
              }}
              className="space-y-4"
            >
              <div className="space-y-1">
                <Label htmlFor="pw-current">Current Password</Label>
                <Input
                  id="pw-current"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pw-new">New Password (8+ chars, upper, lower, digit)</Label>
                <Input
                  id="pw-new"
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={passwordMutation.isPending}>
                {passwordMutation.isPending ? "Updating..." : "Update Password"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Security & TOTP Multi-Factor Authentication */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#0f2a4a]" />
                Multi-Factor Authentication (TOTP)
              </CardTitle>
              <CardDescription>
                RFC 6238 authenticator verification for institutional account protection
              </CardDescription>
            </div>
            <Badge variant={user?.mfaEnabled ? "success" : "warning"}>
              {user?.mfaEnabled ? "MFA Enabled" : "Not Enrolled"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            {!user?.mfaEnabled ? (
              !mfaSetup ? (
                <div className="space-y-3">
                  <p className="text-slate-600">
                    Add a second verification step requiring a rotating 6-digit code during sign-in.
                  </p>
                  <Button onClick={() => setupMfaMutation.mutate()} disabled={setupMfaMutation.isPending}>
                    <ShieldCheck className="h-4 w-4" />
                    {setupMfaMutation.isPending ? "Generating Secret..." : "Enroll Authenticator App"}
                  </Button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    verifyMfaMutation.mutate();
                  }}
                  className="space-y-3 rounded border border-slate-200 bg-slate-50 p-3.5"
                >
                  <div>
                    <Label>Base32 Manual Setup Key</Label>
                    <Input readOnly value={mfaSetup.secret} className="mt-1 font-mono text-xs" />
                  </div>
                  <div>
                    <Label>Provisioning URI (otpauth://)</Label>
                    <Input readOnly value={mfaSetup.otpauthUri} className="mt-1 font-mono text-[11px]" />
                  </div>
                  <div>
                    <Label htmlFor="mfa-verify">Enter 6-Digit Code to Activate</Label>
                    <Input
                      id="mfa-verify"
                      required
                      maxLength={6}
                      value={mfaVerifyCode}
                      onChange={(e) => setMfaVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="123456"
                      className="mt-1 font-mono tracking-widest"
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button type="submit" disabled={verifyMfaMutation.isPending}>
                      Activate MFA
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setMfaSetup(null)}>
                      Cancel
                    </Button>
                  </div>
                </form>
              )
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  disableMfaMutation.mutate();
                }}
                className="space-y-3 rounded border border-slate-200 bg-slate-50 p-3.5"
              >
                <p className="font-medium text-emerald-800">
                  Your account is protected with 6-digit TOTP Multi-Factor Authentication.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="dis-pw">Confirm Password</Label>
                    <Input
                      id="dis-pw"
                      type="password"
                      required
                      value={disablePw}
                      onChange={(e) => setDisablePw(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="dis-code">Current 6-Digit Code (Optional)</Label>
                    <Input
                      id="dis-code"
                      maxLength={6}
                      value={disableCode}
                      onChange={(e) => setDisableCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      className="mt-1 font-mono"
                    />
                  </div>
                </div>
                <Button type="submit" variant="destructive" size="sm" disabled={disableMfaMutation.isPending}>
                  <ShieldOff className="h-3.5 w-3.5" />
                  Disable MFA
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#0f2a4a]" />
              Your Recent Login History
            </CardTitle>
            <CardDescription>Audited sign-in attempts for your account</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>MFA</TableHead>
                  <TableHead>IP</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(loginHistoryQuery.data?.data ?? []).slice(0, 6).map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="text-xs text-slate-600">
                      {formatDateTime(item.createdAt)}
                    </TableCell>
                    <TableCell className="text-xs">
                      <StatusBadge status={item.success ? "ACTIVE" : "FAILED"} />
                    </TableCell>
                    <TableCell className="text-xs">{item.mfaUsed ? "Yes" : "No"}</TableCell>
                    <TableCell className="font-mono text-[11px] text-slate-500">
                      {item.ipAddress ?? "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {isAdmin ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-[#0f2a4a]" />
                System Governance Settings
              </CardTitle>
              <CardDescription>Admin-configurable tracking format and AI threshold parameters</CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sysSettingsMutation.mutate();
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="set-prefix">Document Tracking Prefix</Label>
                    <Input
                      id="set-prefix"
                      required
                      value={trackingPrefix}
                      onChange={(e) => setTrackingPrefix(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="set-ar-prefix">Assistance Reference Prefix</Label>
                    <Input
                      id="set-ar-prefix"
                      required
                      value={assistancePrefix}
                      onChange={(e) => setAssistancePrefix(e.target.value)}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="set-thresh">AI Low-Confidence Threshold (0.10 – 0.99)</Label>
                  <Input
                    id="set-thresh"
                    type="number"
                    step="0.05"
                    min="0.10"
                    max="0.99"
                    required
                    value={confidenceThreshold}
                    onChange={(e) => setConfidenceThreshold(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="set-notice">AI Verification Disclaimer Notice</Label>
                  <Textarea
                    id="set-notice"
                    required
                    value={verificationNotice}
                    onChange={(e) => setVerificationNotice(e.target.value)}
                  />
                </div>
                <Button type="submit" disabled={sysSettingsMutation.isPending}>
                  {sysSettingsMutation.isPending ? "Saving..." : "Save System Settings"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Tags className="h-4 w-4 text-[#0f2a4a]" />
                Configurable Document Categories
              </CardTitle>
              <CardDescription>Used for document classification and requirement templates</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createCategoryMutation.mutate();
                }}
                className="grid grid-cols-1 gap-2 sm:grid-cols-3"
              >
                <Input
                  placeholder="CODE (e.g., EXECUTIVE_ORDER)"
                  required
                  value={catCode}
                  onChange={(e) => setCatCode(e.target.value)}
                />
                <Input
                  placeholder="Category Name"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                />
                <Button type="submit" disabled={createCategoryMutation.isPending}>
                  <Plus className="h-4 w-4" />
                  Add
                </Button>
                <Input
                  className="sm:col-span-3"
                  placeholder="Comma-separated classification cues (optional)"
                  value={catKeywords}
                  onChange={(e) => setCatKeywords(e.target.value)}
                />
              </form>

              <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200">
                {(categoriesQuery.data?.data ?? []).map((cat) => (
                  <div key={cat.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-slate-900">{cat.name}</span>
                        <Badge variant={cat.isActive ? "success" : "neutral"}>
                          {cat.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </div>
                      <p className="font-mono text-[11px] text-slate-500">{cat.code}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeCategoryMutation.mutate(cat.id)}
                      title="Delete or deactivate category"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-600" />
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
