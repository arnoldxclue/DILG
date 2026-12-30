import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, Globe, History, Plus, Save, ShieldCheck, UserCog } from "lucide-react";
import { toast } from "sonner";
import { Badge, DemoBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { EmptyState, TableSkeleton } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { ApiClientError } from "@/services/apiClient";
import { aiApi, authApi, geographyApi, roleApi } from "@/services/endpoints";
import { PermissionItem } from "@/types/api";
import { formatDateTime } from "@/utils/formatters";

type AdminTab = "rbac" | "geography" | "security";

export function SystemAdminPage() {
  const { hasPermission } = useAuth();
  const canEditRoles = hasPermission("roles.manage");
  const canEditGeo = hasPermission("geography.manage");
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<AdminTab>("rbac");
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [checkedPermIds, setCheckedPermIds] = useState<string[]>([]);

  // Geo forms
  const [regCode, setRegCode] = useState("");
  const [regName, setRegName] = useState("");
  const [provRegionId, setProvRegionId] = useState("");
  const [provCode, setProvCode] = useState("");
  const [provName, setProvName] = useState("");
  const [cmProvinceId, setCmProvinceId] = useState("");
  const [cmCode, setCmCode] = useState("");
  const [cmName, setCmName] = useState("");
  const [cmClass, setCmClass] = useState("Municipality");
  const [brgyCmId, setBrgyCmId] = useState("");
  const [brgyCode, setBrgyCode] = useState("");
  const [brgyName, setBrgyName] = useState("");
  const [geoDemo, setGeoDemo] = useState(true);

  const rolesQuery = useQuery({
    queryKey: ["roles", "matrix"],
    queryFn: () => roleApi.list()
  });
  const permsQuery = useQuery({
    queryKey: ["roles", "permissions"],
    queryFn: () => roleApi.permissions()
  });
  const treeQuery = useQuery({
    queryKey: ["geography", "tree"],
    queryFn: () => geographyApi.tree()
  });
  const loginHistoryQuery = useQuery({
    queryKey: ["auth", "login-history", "all"],
    queryFn: () => authApi.loginHistory({ scope: "all", limit: 25 }),
    enabled: tab === "security"
  });
  const aiHealthQuery = useQuery({
    queryKey: ["ai", "health", "admin"],
    queryFn: () => aiApi.health(),
    enabled: tab === "security"
  });

  useEffect(() => {
    const roles = rolesQuery.data?.data ?? [];
    if (roles.length > 0 && !selectedRoleId) {
      setSelectedRoleId(roles[0].id);
      setCheckedPermIds(roles[0].permissions.map((p) => p.id));
    }
  }, [rolesQuery.data, selectedRoleId]);

  const handleSelectRole = (id: string) => {
    setSelectedRoleId(id);
    const role = (rolesQuery.data?.data ?? []).find((r) => r.id === id);
    setCheckedPermIds(role ? role.permissions.map((p) => p.id) : []);
  };

  const togglePermission = (permId: string) => {
    setCheckedPermIds((prev) =>
      prev.includes(permId) ? prev.filter((id) => id !== permId) : [...prev, permId]
    );
  };

  const savePermsMutation = useMutation({
    mutationFn: () => roleApi.updatePermissions(selectedRoleId, checkedPermIds),
    onSuccess: (res) => {
      toast.success(res.message);
      void queryClient.invalidateQueries({ queryKey: ["roles"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to save permissions")
  });

  const addRegionMutation = useMutation({
    mutationFn: () => geographyApi.createRegion({ code: regCode, name: regName, isDemo: geoDemo }),
    onSuccess: (res) => {
      toast.success(res.message);
      setRegCode("");
      setRegName("");
      void queryClient.invalidateQueries({ queryKey: ["geography"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to create region")
  });

  const addProvinceMutation = useMutation({
    mutationFn: () =>
      geographyApi.createProvince({ regionId: provRegionId, code: provCode, name: provName, isDemo: geoDemo }),
    onSuccess: (res) => {
      toast.success(res.message);
      setProvCode("");
      setProvName("");
      void queryClient.invalidateQueries({ queryKey: ["geography"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to create province")
  });

  const addCityMutation = useMutation({
    mutationFn: () =>
      geographyApi.createCityMunicipality({
        provinceId: cmProvinceId,
        code: cmCode,
        name: cmName,
        classification: cmClass,
        isDemo: geoDemo
      }),
    onSuccess: (res) => {
      toast.success(res.message);
      setCmCode("");
      setCmName("");
      void queryClient.invalidateQueries({ queryKey: ["geography"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to create municipality")
  });

  const addBarangayMutation = useMutation({
    mutationFn: () =>
      geographyApi.createBarangay({ cityMunicipalityId: brgyCmId, code: brgyCode, name: brgyName, isDemo: geoDemo }),
    onSuccess: (res) => {
      toast.success(res.message);
      setBrgyCode("");
      setBrgyName("");
      void queryClient.invalidateQueries({ queryKey: ["geography"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to create barangay")
  });

  const groupedPermissions = (permsQuery.data?.data ?? []).reduce<Record<string, PermissionItem[]>>(
    (acc, perm) => {
      acc[perm.module] = acc[perm.module] ?? [];
      acc[perm.module].push(perm);
      return acc;
    },
    {}
  );

  const selectedRole = (rolesQuery.data?.data ?? []).find((r) => r.id === selectedRoleId);
  const regions = treeQuery.data?.data ?? [];
  const allProvinces = regions.flatMap((r) => r.provinces);
  const allCities = allProvinces.flatMap((p) => p.citiesMunicipalities);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <Button variant={tab === "rbac" ? "default" : "outline"} size="sm" onClick={() => setTab("rbac")}>
          <UserCog className="h-4 w-4" />
          RBAC Permission Matrix
        </Button>
        <Button variant={tab === "geography" ? "default" : "outline"} size="sm" onClick={() => setTab("geography")}>
          <Globe className="h-4 w-4" />
          Geographic Hierarchy
        </Button>
        <Button variant={tab === "security" ? "default" : "outline"} size="sm" onClick={() => setTab("security")}>
          <History className="h-4 w-4" />
          Login History &amp; Recovery
        </Button>
      </div>

      {tab === "rbac" ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-4">
            <CardHeader>
              <CardTitle>Institutional Roles</CardTitle>
              <CardDescription>Select a role to view or configure its permissions</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {(rolesQuery.data?.data ?? []).map((role) => (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => handleSelectRole(role.id)}
                  className={`flex w-full items-center justify-between rounded border px-3 py-2 text-left text-xs transition-colors ${
                    selectedRoleId === role.id
                      ? "border-[#0f2a4a] bg-[#f3f7fc] font-semibold text-[#0f2a4a]"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <div>
                    <div>{role.displayName}</div>
                    <div className="font-mono text-[10px] text-slate-400">{role.name}</div>
                  </div>
                  <Badge variant="navy">{role.permissions.length}</Badge>
                </button>
              ))}
            </CardContent>
          </Card>

          <Card className="lg:col-span-8">
            <CardHeader className="flex-row items-center justify-between">
              <div>
                <CardTitle>{selectedRole?.displayName ?? "Permissions"}</CardTitle>
                <CardDescription>{selectedRole?.description}</CardDescription>
              </div>
              {canEditRoles && selectedRoleId ? (
                <Button size="sm" onClick={() => savePermsMutation.mutate()} disabled={savePermsMutation.isPending}>
                  <Save className="h-3.5 w-3.5" />
                  {savePermsMutation.isPending ? "Saving..." : "Save Permissions"}
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-4">
              {Object.entries(groupedPermissions).map(([moduleName, perms]) => (
                <div key={moduleName} className="rounded border border-slate-200 p-3">
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#0f2a4a]">
                    {moduleName}
                  </h4>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {perms.map((perm) => (
                      <label
                        key={perm.id}
                        className="flex cursor-pointer items-start gap-2 rounded p-1.5 text-xs hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          disabled={!canEditRoles}
                          checked={checkedPermIds.includes(perm.id)}
                          onChange={() => togglePermission(perm.id)}
                          className="mt-0.5"
                        />
                        <div>
                          <div className="font-medium text-slate-900">{perm.name}</div>
                          <div className="font-mono text-[10px] text-slate-400">{perm.code}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {tab === "geography" ? (
        <div className="space-y-5">
          {canEditGeo ? (
            <Card>
              <CardHeader>
                <CardTitle>Add Geographic Entities</CardTitle>
                <CardDescription>
                  Maintain normalized Region → Province → City/Municipality → Barangay directory records
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <label className="flex items-center gap-2 font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={geoDemo}
                    onChange={(e) => setGeoDemo(e.target.checked)}
                  />
                  Mark newly added records as [DEMO] evaluation entries
                </label>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      addRegionMutation.mutate();
                    }}
                    className="space-y-2 rounded border border-slate-200 p-3"
                  >
                    <Label>Add Region</Label>
                    <div className="flex gap-2">
                      <Input placeholder="Code (REG-VI)" value={regCode} onChange={(e) => setRegCode(e.target.value)} required />
                      <Input placeholder="Region Name" value={regName} onChange={(e) => setRegName(e.target.value)} required />
                      <Button size="sm" type="submit" disabled={addRegionMutation.isPending}>
                        <Plus className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </form>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      addProvinceMutation.mutate();
                    }}
                    className="space-y-2 rounded border border-slate-200 p-3"
                  >
                    <Label>Add Province</Label>
                    <div className="grid grid-cols-3 gap-2">
                      <Select value={provRegionId} onChange={(e) => setProvRegionId(e.target.value)} required>
                        <option value="">Region</option>
                        {regions.map((r) => (
                          <option key={r.id} value={r.id}>{r.name}</option>
                        ))}
                      </Select>
                      <Input placeholder="Code" value={provCode} onChange={(e) => setProvCode(e.target.value)} required />
                      <div className="flex gap-1">
                        <Input placeholder="Province Name" value={provName} onChange={(e) => setProvName(e.target.value)} required />
                        <Button size="sm" type="submit" disabled={addProvinceMutation.isPending}>
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </form>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      addCityMutation.mutate();
                    }}
                    className="space-y-2 rounded border border-slate-200 p-3"
                  >
                    <Label>Add City / Municipality</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <Select value={cmProvinceId} onChange={(e) => setCmProvinceId(e.target.value)} required>
                        <option value="">Province</option>
                        {allProvinces.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </Select>
                      <Input placeholder="Classification" value={cmClass} onChange={(e) => setCmClass(e.target.value)} />
                      <Input placeholder="Code" value={cmCode} onChange={(e) => setCmCode(e.target.value)} required />
                      <div className="flex gap-1">
                        <Input placeholder="City/Municipality Name" value={cmName} onChange={(e) => setCmName(e.target.value)} required />
                        <Button size="sm" type="submit" disabled={addCityMutation.isPending}>
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </form>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      addBarangayMutation.mutate();
                    }}
                    className="space-y-2 rounded border border-slate-200 p-3"
                  >
                    <Label>Add Barangay</Label>
                    <div className="grid grid-cols-3 gap-2">
                      <Select value={brgyCmId} onChange={(e) => setBrgyCmId(e.target.value)} required>
                        <option value="">Municipality</option>
                        {allCities.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </Select>
                      <Input placeholder="Code" value={brgyCode} onChange={(e) => setBrgyCode(e.target.value)} required />
                      <div className="flex gap-1">
                        <Input placeholder="Barangay Name" value={brgyName} onChange={(e) => setBrgyName(e.target.value)} required />
                        <Button size="sm" type="submit" disabled={addBarangayMutation.isPending}>
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </form>
                </div>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Geographic Hierarchy Explorer</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {regions.map((region) => (
                <div key={region.id} className="rounded border border-slate-200 p-3">
                  <div className="flex items-center gap-2 font-semibold text-[#0f2a4a]">
                    <span>{region.name}</span>
                    <Badge variant="navy">{region.code}</Badge>
                    {region.isDemo ? <DemoBadge /> : null}
                  </div>
                  <div className="mt-2 grid grid-cols-1 gap-2 pl-4 sm:grid-cols-2">
                    {region.provinces.map((prov) => (
                      <div key={prov.id} className="rounded border border-slate-100 bg-slate-50 p-2.5">
                        <div className="font-medium text-slate-900">
                          {prov.name} <span className="font-mono text-[10px] text-slate-400">({prov.code})</span>
                        </div>
                        <ul className="mt-1 space-y-1 pl-3 text-slate-600">
                          {prov.citiesMunicipalities.map((cm) => (
                            <li key={cm.id}>
                              <strong>{cm.name}</strong> ({cm.classification}) — {cm.barangays.length} brgy(s)
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {tab === "security" ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#0f2a4a]" />
                  AI &amp; Runtime Service Status
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {aiHealthQuery.data?.data ? (
                  <>
                    <div>
                      Reachable:{" "}
                      <StatusBadge status={aiHealthQuery.data.data.reachable ? "ACTIVE" : "FAILED"} />
                    </div>
                    <div>Tesseract Version: {aiHealthQuery.data.data.tesseract_version ?? "Unavailable"}</div>
                    <div>Classifier Model: {aiHealthQuery.data.data.classifier_model ?? "—"}</div>
                    <div>Summarizer Model: {aiHealthQuery.data.data.summarizer_model ?? "—"}</div>
                  </>
                ) : (
                  <p className="text-slate-500">Checking local FastAPI service...</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-[#0f2a4a]" />
                  Database Backup &amp; Recovery Procedure
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-slate-700">
                <p>
                  PostgreSQL logical backups and private file storage snapshots are managed by authorized
                  administrators using encrypted offline media:
                </p>
                <pre className="overflow-x-auto rounded bg-slate-900 p-2.5 font-mono text-[11px] text-slate-100">
{`pg_dump -U dilg_aid_user -F c -f dilg_aid_backup.dump dilg_aid
pg_restore -U dilg_aid_user -d dilg_aid --clean dilg_aid_backup.dump`}
                </pre>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>System-Wide Authentication &amp; Login History</CardTitle>
              <CardDescription>Recent sign-in successes, lockouts, and MFA checks</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {loginHistoryQuery.isLoading ? (
                <TableSkeleton rows={5} cols={5} />
              ) : !loginHistoryQuery.data?.data.length ? (
                <div className="p-5">
                  <EmptyState title="No login history recorded" description="Authentication attempts will appear here." />
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Timestamp</TableHead>
                      <TableHead>Username</TableHead>
                      <TableHead>Outcome</TableHead>
                      <TableHead>MFA</TableHead>
                      <TableHead>IP / Agent</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loginHistoryQuery.data.data.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="text-xs text-slate-500">
                          {formatDateTime(row.createdAt)}
                        </TableCell>
                        <TableCell className="text-xs font-medium text-slate-900">
                          {row.user?.fullName ?? row.username}
                          <div className="font-mono text-[10px] text-slate-400">@{row.username}</div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <StatusBadge status={row.success ? "ACTIVE" : "FAILED"} />
                          {row.failureReason ? (
                            <span className="ml-1.5 text-[11px] text-red-700">{row.failureReason}</span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-xs">
                          {row.mfaUsed ? <Badge variant="success">2FA Verified</Badge> : "Password"}
                        </TableCell>
                        <TableCell className="max-w-xs truncate text-[11px] text-slate-500">
                          {row.ipAddress ?? "—"} · {row.userAgent ?? "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
