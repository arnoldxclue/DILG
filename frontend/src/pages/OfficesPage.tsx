import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Edit, Eye, Plus, Search, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { DemoBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, PaginationControls, TableSkeleton } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { ApiClientError } from "@/services/apiClient";
import { geographyApi, officeApi } from "@/services/endpoints";
import { OfficeLevel, OfficeRecord } from "@/types/api";
import { formatEnumLabel } from "@/utils/formatters";

interface OfficeForm {
  officeCode: string;
  name: string;
  officeLevel: OfficeLevel;
  regionId: string;
  provinceId: string;
  cityMunicipalityId: string;
  address: string;
  contactEmail: string;
  contactPhone: string;
  headOfficer: string;
  isActive: boolean;
  isDemo: boolean;
}

const INITIAL_OFFICE: OfficeForm = {
  officeCode: "",
  name: "",
  officeLevel: "PROVINCIAL",
  regionId: "",
  provinceId: "",
  cityMunicipalityId: "",
  address: "",
  contactEmail: "",
  contactPhone: "",
  headOfficer: "",
  isActive: true,
  isDemo: false
};

export function OfficesPage() {
  const { hasPermission, hasRole } = useAuth();
  const canManage = hasPermission("offices.manage") || hasRole("ADMIN");
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState("");
  const [demoFilter, setDemoFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<OfficeRecord | null>(null);
  const [form, setForm] = useState<OfficeForm>(INITIAL_OFFICE);
  const [viewingId, setViewingId] = useState<string | null>(null);

  const officesQuery = useQuery({
    queryKey: ["offices", { page, search, levelFilter, demoFilter }],
    queryFn: () =>
      officeApi.list({
        page,
        limit: 15,
        search: search || undefined,
        officeLevel: levelFilter || undefined,
        isDemo: demoFilter || undefined
      })
  });

  const regionsQuery = useQuery({
    queryKey: ["geography", "regions"],
    queryFn: () => geographyApi.regions()
  });
  const provincesQuery = useQuery({
    queryKey: ["geography", "provinces", form.regionId],
    queryFn: () => geographyApi.provinces(form.regionId || undefined)
  });
  const citiesQuery = useQuery({
    queryKey: ["geography", "cities", form.provinceId],
    queryFn: () => geographyApi.citiesMunicipalities(form.provinceId || undefined)
  });

  const detailQuery = useQuery({
    queryKey: ["offices", "detail", viewingId],
    queryFn: () => officeApi.get(viewingId!),
    enabled: Boolean(viewingId)
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        officeCode: form.officeCode.trim().toUpperCase(),
        name: form.name.trim(),
        officeLevel: form.officeLevel,
        regionId: form.regionId || null,
        provinceId: form.provinceId || null,
        cityMunicipalityId: form.cityMunicipalityId || null,
        address: form.address.trim() || null,
        contactEmail: form.contactEmail.trim() || null,
        contactPhone: form.contactPhone.trim() || null,
        headOfficer: form.headOfficer.trim() || null,
        isActive: form.isActive,
        isDemo: form.isDemo
      };
      return editing ? officeApi.update(editing.id, payload) : officeApi.create(payload);
    },
    onSuccess: (res) => {
      toast.success(res.message);
      setModalOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ["offices"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to save office")
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => officeApi.deactivate(id),
    onSuccess: (res) => {
      toast.success(res.message);
      void queryClient.invalidateQueries({ queryKey: ["offices"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to deactivate office")
  });

  const openCreate = () => {
    setEditing(null);
    setForm(INITIAL_OFFICE);
    setModalOpen(true);
  };

  const openEdit = (office: OfficeRecord) => {
    setEditing(office);
    setForm({
      officeCode: office.officeCode,
      name: office.name,
      officeLevel: office.officeLevel,
      regionId: office.regionId ?? "",
      provinceId: office.provinceId ?? "",
      cityMunicipalityId: office.cityMunicipalityId ?? "",
      address: office.address ?? "",
      contactEmail: office.contactEmail ?? "",
      contactPhone: office.contactPhone ?? "",
      headOfficer: office.headOfficer ?? "",
      isActive: office.isActive,
      isDemo: office.isDemo
    });
    setModalOpen(true);
  };

  const detailData = detailQuery.data?.data as
    | (OfficeRecord & {
        users?: Array<{
          id: string;
          fullName: string;
          username: string;
          positionTitle: string | null;
          isActive: boolean;
          role: { displayName: string };
        }>;
        lgus?: Array<{ id: string; lguCode: string; name: string; status: string; isDemo: boolean }>;
      })
    | undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          DILG institutional offices across Regional, Provincial, and City/Municipal field operations.
        </p>
        {canManage ? (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Register DILG Office
          </Button>
        ) : null}
      </div>

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 pt-5 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-8"
              placeholder="Search office name, code, head officer..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            value={levelFilter}
            onChange={(e) => {
              setLevelFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Office Levels</option>
            <option value="CENTRAL">Central Office</option>
            <option value="REGIONAL">Regional Office</option>
            <option value="PROVINCIAL">Provincial Office</option>
            <option value="CITY_MUNICIPAL">City / Municipal Office</option>
          </Select>
          <Select
            value={demoFilter}
            onChange={(e) => {
              setDemoFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Records</option>
            <option value="true">[DEMO] Offices Only</option>
            <option value="false">Official Offices Only</option>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#0f2a4a]" />
            DILG Office Directory
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {officesQuery.isLoading ? (
            <TableSkeleton rows={5} cols={6} />
          ) : officesQuery.isError ? (
            <div className="p-5">
              <ErrorState
                message={officesQuery.error instanceof Error ? officesQuery.error.message : "Failed to load offices"}
                onRetry={() => void officesQuery.refetch()}
              />
            </div>
          ) : !officesQuery.data?.data.length ? (
            <div className="p-5">
              <EmptyState title="No offices found" description="Adjust filters or register a new DILG office." />
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Office Name</TableHead>
                    <TableHead>Level &amp; Jurisdiction</TableHead>
                    <TableHead>Head Officer</TableHead>
                    <TableHead>Resources</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {officesQuery.data.data.map((office) => (
                    <TableRow key={office.id}>
                      <TableCell className="font-mono text-xs font-semibold text-[#0f2a4a]">
                        {office.officeCode}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-slate-900">{office.name}</span>
                          {office.isDemo ? <DemoBadge /> : null}
                        </div>
                        <p className="text-xs text-slate-500">{office.address ?? "—"}</p>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-medium text-slate-800">{formatEnumLabel(office.officeLevel)}</div>
                        <p className="text-slate-500">
                          {[office.region?.name, office.province?.name, office.cityMunicipality?.name]
                            .filter(Boolean)
                            .join(" / ") || "National / Unscoped"}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs">
                        <p className="font-medium text-slate-800">{office.headOfficer ?? "—"}</p>
                        <p className="text-slate-500">{office.contactEmail ?? ""}</p>
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">
                        {office._count?.users ?? 0} staff · {office._count?.lgus ?? 0} LGUs ·{" "}
                        {office._count?.assistanceRequests ?? 0} reqs
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={office.isActive ? "ACTIVE" : "INACTIVE"} />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="outline" size="sm" onClick={() => setViewingId(office.id)}>
                            <Eye className="h-3.5 w-3.5" />
                            View
                          </Button>
                          {canManage ? (
                            <>
                              <Button variant="ghost" size="sm" onClick={() => openEdit(office)} title="Edit office">
                                <Edit className="h-3.5 w-3.5" />
                              </Button>
                              {office.isActive ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => deactivateMutation.mutate(office.id)}
                                  title="Deactivate office"
                                >
                                  <ShieldOff className="h-3.5 w-3.5 text-red-600" />
                                </Button>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <PaginationControls meta={officesQuery.data.meta} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      {/* Register/Edit Office Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit DILG Office" : "Register DILG Office"}</DialogTitle>
            <DialogDescription>
              Associate the institutional office with its geographic jurisdiction. Mark test fixtures as [DEMO].
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            <div>
              <Label htmlFor="off-code">Office Code</Label>
              <Input
                id="off-code"
                required
                value={form.officeCode}
                onChange={(e) => setForm({ ...form, officeCode: e.target.value })}
                placeholder="e.g., DILG-REG6-ILO"
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="off-level">Office Level</Label>
              <Select
                id="off-level"
                value={form.officeLevel}
                onChange={(e) => setForm({ ...form, officeLevel: e.target.value as OfficeLevel })}
                className="mt-1"
              >
                <option value="CENTRAL">Central</option>
                <option value="REGIONAL">Regional</option>
                <option value="PROVINCIAL">Provincial</option>
                <option value="CITY_MUNICIPAL">City / Municipal</option>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="off-name">Office Name</Label>
              <Input
                id="off-name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="off-reg">Region</Label>
              <Select
                id="off-reg"
                value={form.regionId}
                onChange={(e) => setForm({ ...form, regionId: e.target.value, provinceId: "", cityMunicipalityId: "" })}
                className="mt-1"
              >
                <option value="">-- Select Region --</option>
                {(regionsQuery.data?.data ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="off-prov">Province</Label>
              <Select
                id="off-prov"
                value={form.provinceId}
                onChange={(e) => setForm({ ...form, provinceId: e.target.value, cityMunicipalityId: "" })}
                className="mt-1"
              >
                <option value="">-- Select Province --</option>
                {(provincesQuery.data?.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="off-cm">City / Municipality</Label>
              <Select
                id="off-cm"
                value={form.cityMunicipalityId}
                onChange={(e) => setForm({ ...form, cityMunicipalityId: e.target.value })}
                className="mt-1"
              >
                <option value="">-- Select City/Municipality --</option>
                {(citiesQuery.data?.data ?? []).map((cm) => (
                  <option key={cm.id} value={cm.id}>
                    {cm.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="off-head">Head Officer</Label>
              <Input
                id="off-head"
                value={form.headOfficer}
                onChange={(e) => setForm({ ...form, headOfficer: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="off-email">Contact Email</Label>
              <Input
                id="off-email"
                type="email"
                value={form.contactEmail}
                onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="off-phone">Contact Phone</Label>
              <Input
                id="off-phone"
                value={form.contactPhone}
                onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                className="mt-1"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="off-addr">Office Address</Label>
              <Input
                id="off-addr"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="mt-1"
              />
            </div>
            <div className="flex flex-wrap items-center gap-5 sm:col-span-2">
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                Office is active
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isDemo}
                  onChange={(e) => setForm({ ...form, isDemo: e.target.checked })}
                />
                Mark as [DEMO] office
              </label>
            </div>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "Saving..." : editing ? "Save Office" : "Register Office"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Office Detail Modal */}
      <Dialog open={Boolean(viewingId)} onOpenChange={(open) => !open && setViewingId(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span>{detailData?.name ?? "Office Details"}</span>
              {detailData?.isDemo ? <DemoBadge /> : null}
            </DialogTitle>
            <DialogDescription>Assigned personnel and supervised LGUs</DialogDescription>
          </DialogHeader>
          {detailQuery.isLoading ? (
            <TableSkeleton rows={3} cols={3} />
          ) : detailData ? (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded border border-slate-200 bg-slate-50 p-3">
                <div>
                  <span className="text-slate-500">Office Code:</span>{" "}
                  <strong className="font-mono">{detailData.officeCode}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Level:</span>{" "}
                  <strong>{formatEnumLabel(detailData.officeLevel)}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Head Officer:</span>{" "}
                  <strong>{detailData.headOfficer ?? "—"}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Contact:</span>{" "}
                  <strong>{detailData.contactEmail ?? detailData.contactPhone ?? "—"}</strong>
                </div>
              </div>

              <div>
                <h4 className="mb-2 font-semibold uppercase tracking-wide text-slate-600">
                  Assigned Personnel ({detailData.users?.length ?? 0})
                </h4>
                {!detailData.users?.length ? (
                  <p className="text-slate-500">No personnel assigned to this office yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 rounded border border-slate-200">
                    {detailData.users.map((u) => (
                      <div key={u.id} className="flex items-center justify-between px-3 py-2">
                        <div>
                          <span className="font-medium text-slate-900">{u.fullName}</span>{" "}
                          <span className="text-slate-500">({u.positionTitle ?? u.username})</span>
                        </div>
                        <span className="text-slate-600">{u.role.displayName}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="mb-2 font-semibold uppercase tracking-wide text-slate-600">
                  Supervised LGUs ({detailData.lgus?.length ?? 0})
                </h4>
                {!detailData.lgus?.length ? (
                  <p className="text-slate-500">No LGUs linked to this office yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 rounded border border-slate-200">
                    {detailData.lgus.map((l) => (
                      <div key={l.id} className="flex items-center justify-between px-3 py-2">
                        <span className="font-medium text-slate-900">{l.name}</span>
                        <StatusBadge status={l.status} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
