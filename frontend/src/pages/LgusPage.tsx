import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Edit, Eye, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { ApiClientError } from "@/services/apiClient";
import { geographyApi, lguApi, officeApi } from "@/services/endpoints";
import { LguRecord, LguStatus, LguType } from "@/types/api";
import { formatDate, formatEnumLabel } from "@/utils/formatters";
import { DemoBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, PaginationControls, TableSkeleton } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface LguFormState {
  lguCode: string;
  name: string;
  lguType: LguType;
  lguClassification: string;
  regionId: string;
  provinceId: string;
  cityMunicipalityId: string;
  barangayId: string;
  assignedOfficeId: string;
  municipality: string;
  province: string;
  focalPerson: string;
  contactEmail: string;
  contactPhone: string;
  status: LguStatus;
  isDemo: boolean;
}

const INITIAL_FORM: LguFormState = {
  lguCode: "",
  name: "",
  lguType: "MUNICIPALITY",
  lguClassification: "",
  regionId: "",
  provinceId: "",
  cityMunicipalityId: "",
  barangayId: "",
  assignedOfficeId: "",
  municipality: "",
  province: "Iloilo",
  focalPerson: "",
  contactEmail: "",
  contactPhone: "",
  status: "ACTIVE",
  isDemo: false
};

export function LgusPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole("ADMIN");
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [municipality, setMunicipality] = useState("");
  const [regionFilter, setRegionFilter] = useState("");
  const [officeFilter, setOfficeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [demoFilter, setDemoFilter] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingLgu, setEditingLgu] = useState<LguRecord | null>(null);
  const [form, setForm] = useState<LguFormState>(INITIAL_FORM);
  const [viewingLguId, setViewingLguId] = useState<string | null>(null);

  const lgusQuery = useQuery({
    queryKey: ["lgus", { page, search, municipality, regionFilter, officeFilter, statusFilter, demoFilter }],
    queryFn: () =>
      lguApi.list({
        page,
        limit: 15,
        search: search || undefined,
        municipality: municipality || undefined,
        regionId: regionFilter || undefined,
        assignedOfficeId: officeFilter || undefined,
        status: statusFilter || undefined,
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
  const barangaysQuery = useQuery({
    queryKey: ["geography", "barangays", form.cityMunicipalityId],
    queryFn: () => geographyApi.barangays(form.cityMunicipalityId || undefined),
    enabled: Boolean(form.cityMunicipalityId)
  });
  const officesQuery = useQuery({
    queryKey: ["offices", "dropdown"],
    queryFn: () => officeApi.list({ limit: 100 })
  });

  const detailQuery = useQuery({
    queryKey: ["lgus", "detail", viewingLguId],
    queryFn: () => lguApi.get(viewingLguId!),
    enabled: Boolean(viewingLguId)
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        ...form,
        lguClassification: form.lguClassification.trim() || null,
        regionId: form.regionId || null,
        provinceId: form.provinceId || null,
        cityMunicipalityId: form.cityMunicipalityId || null,
        barangayId: form.barangayId || null,
        assignedOfficeId: form.assignedOfficeId || null,
        focalPerson: form.focalPerson || undefined,
        contactEmail: form.contactEmail || undefined,
        contactPhone: form.contactPhone || undefined
      };
      if (editingLgu) {
        return lguApi.update(editingLgu.id, payload);
      }
      return lguApi.create(payload);
    },
    onSuccess: (res) => {
      toast.success(res.message);
      setFormOpen(false);
      setEditingLgu(null);
      void queryClient.invalidateQueries({ queryKey: ["lgus"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to save LGU");
    }
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => lguApi.archive(id),
    onSuccess: () => {
      toast.success("LGU archived successfully");
      void queryClient.invalidateQueries({ queryKey: ["lgus"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to archive LGU");
    }
  });

  const openCreateModal = () => {
    setEditingLgu(null);
    setForm(INITIAL_FORM);
    setFormOpen(true);
  };

  const openEditModal = (lgu: LguRecord) => {
    setEditingLgu(lgu);
    setForm({
      lguCode: lgu.lguCode,
      name: lgu.name,
      lguType: lgu.lguType,
      lguClassification: lgu.lguClassification ?? "",
      regionId: lgu.regionId ?? "",
      provinceId: lgu.provinceId ?? "",
      cityMunicipalityId: lgu.cityMunicipalityId ?? "",
      barangayId: lgu.barangayId ?? "",
      assignedOfficeId: lgu.assignedOfficeId ?? "",
      municipality: lgu.municipality,
      province: lgu.province,
      focalPerson: lgu.focalPerson ?? "",
      contactEmail: lgu.contactEmail ?? "",
      contactPhone: lgu.contactPhone ?? "",
      status: lgu.status,
      isDemo: lgu.isDemo
    });
    setFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveMutation.mutate();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-600">
            Configurable LGU directory with Region, Province, City/Municipality, Barangay, classification, and DILG office assignments.
          </p>
        </div>
        {isAdmin ? (
          <Button onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            Register LGU
          </Button>
        ) : null}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-3 pt-5 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-8"
              placeholder="Search LGU name, code, focal..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <Input
            placeholder="Filter by municipality..."
            value={municipality}
            onChange={(e) => {
              setMunicipality(e.target.value);
              setPage(1);
            }}
          />
          <Select
            value={regionFilter}
            onChange={(e) => {
              setRegionFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Regions</option>
            {(regionsQuery.data?.data ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
          <Select
            value={officeFilter}
            onChange={(e) => {
              setOfficeFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All DILG Offices</option>
            {(officesQuery.data?.data ?? []).map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </Select>
          <Select
            value={demoFilter}
            onChange={(e) => {
              setDemoFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Records</option>
            <option value="false">Official Only</option>
            <option value="true">Demo Only</option>
          </Select>
        </CardContent>
      </Card>

      {/* LGU Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#0f2a4a]" />
            LGU Directory
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {lgusQuery.isLoading ? (
            <TableSkeleton rows={5} cols={7} />
          ) : lgusQuery.isError ? (
            <div className="p-5">
              <ErrorState
                message={(lgusQuery.error as Error)?.message ?? "Failed to load LGUs"}
                onRetry={() => void lgusQuery.refetch()}
              />
            </div>
          ) : !lgusQuery.data?.data.length ? (
            <div className="p-5">
              <EmptyState
                title="No LGUs matched your filters"
                description="Adjust search criteria or register a new LGU record."
              />
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>LGU Name &amp; Classification</TableHead>
                    <TableHead>Hierarchy &amp; Assigned Office</TableHead>
                    <TableHead>Focal Person</TableHead>
                    <TableHead>Docs / Reqs</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lgusQuery.data.data.map((lgu) => (
                    <TableRow key={lgu.id}>
                      <TableCell className="font-mono text-xs font-semibold text-[#0f2a4a]">
                        {lgu.lguCode}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-slate-900">{lgu.name}</span>
                          {lgu.isDemo ? <DemoBadge /> : null}
                        </div>
                        <p className="text-xs text-slate-500">
                          {lgu.lguClassification ?? formatEnumLabel(lgu.lguType)}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-medium text-slate-800">
                          {lgu.municipality}, {lgu.province}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {[lgu.region?.name, lgu.barangay ? `Brgy. ${lgu.barangay.name}` : null]
                            .filter(Boolean)
                            .join(" · ") || "Provincial Directory"}
                        </p>
                        {lgu.assignedOffice ? (
                          <p className="text-[11px] text-[#0f2a4a]">{lgu.assignedOffice.name}</p>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs">
                        <p className="font-medium text-slate-800">{lgu.focalPerson ?? "—"}</p>
                        {lgu.contactInfoRestricted ? (
                          <p className="text-[11px] text-slate-400">Contact restricted</p>
                        ) : (
                          <p className="text-[11px] text-slate-500">{lgu.contactEmail ?? ""}</p>
                        )}
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">
                        <span className="font-semibold text-slate-900">{lgu.documentCount ?? 0}</span> docs ·{" "}
                        <span className="font-semibold text-red-700">
                          {lgu.outstandingRequirementsCount ?? 0}
                        </span>{" "}
                        missing
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={lgu.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setViewingLguId(lgu.id)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Profile
                          </Button>
                          {isAdmin ? (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => openEditModal(lgu)}
                                title="Edit LGU"
                              >
                                <Edit className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => archiveMutation.mutate(lgu.id)}
                                title="Archive LGU"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-600" />
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <PaginationControls meta={lgusQuery.data.meta} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      {/* Register / Edit Modal */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editingLgu ? "Edit LGU Record" : "Register New LGU"}</DialogTitle>
            <DialogDescription>
              Keep demonstration LGUs explicitly marked with [DEMO] and the Demo Record flag.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="lgu-code">LGU Code</Label>
              <Input
                id="lgu-code"
                required
                value={form.lguCode}
                onChange={(e) => setForm({ ...form, lguCode: e.target.value })}
                placeholder="e.g., ILO-MUN-001"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="lgu-type">LGU Type</Label>
              <Select
                id="lgu-type"
                value={form.lguType}
                onChange={(e) => setForm({ ...form, lguType: e.target.value as LguType })}
              >
                <option value="MUNICIPALITY">Municipality</option>
                <option value="COMPONENT_CITY">Component City</option>
                <option value="PROVINCE">Province</option>
                <option value="BARANGAY">Barangay</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="lgu-name">Official / Display Name</Label>
              <Input
                id="lgu-name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g., Municipality of ..."
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="lgu-class">LGU Classification</Label>
              <Input
                id="lgu-class"
                value={form.lguClassification}
                onChange={(e) => setForm({ ...form, lguClassification: e.target.value })}
                placeholder="e.g., 1st Class Municipality / Component City"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="lgu-reg">Region</Label>
              <Select
                id="lgu-reg"
                value={form.regionId}
                onChange={(e) =>
                  setForm({
                    ...form,
                    regionId: e.target.value,
                    provinceId: "",
                    cityMunicipalityId: "",
                    barangayId: ""
                  })
                }
              >
                <option value="">-- Select Region --</option>
                {(regionsQuery.data?.data ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="lgu-prov-sel">Province (Directory)</Label>
              <Select
                id="lgu-prov-sel"
                value={form.provinceId}
                onChange={(e) => {
                  const chosen = (provincesQuery.data?.data ?? []).find((p) => p.id === e.target.value);
                  setForm({
                    ...form,
                    provinceId: e.target.value,
                    cityMunicipalityId: "",
                    barangayId: "",
                    ...(chosen ? { province: chosen.name } : {})
                  });
                }}
              >
                <option value="">-- Select Province --</option>
                {(provincesQuery.data?.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="lgu-cm-sel">City / Municipality (Directory)</Label>
              <Select
                id="lgu-cm-sel"
                value={form.cityMunicipalityId}
                onChange={(e) => {
                  const chosen = (citiesQuery.data?.data ?? []).find((c) => c.id === e.target.value);
                  setForm({
                    ...form,
                    cityMunicipalityId: e.target.value,
                    barangayId: "",
                    ...(chosen ? { municipality: chosen.name } : {})
                  });
                }}
              >
                <option value="">-- Select City / Municipality --</option>
                {(citiesQuery.data?.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="lgu-brgy-sel">Barangay (Optional)</Label>
              <Select
                id="lgu-brgy-sel"
                value={form.barangayId}
                disabled={!form.cityMunicipalityId}
                onChange={(e) => setForm({ ...form, barangayId: e.target.value })}
              >
                <option value="">-- None / Whole LGU --</option>
                {(barangaysQuery.data?.data ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="lgu-muni">Municipality / City Label</Label>
              <Input
                id="lgu-muni"
                required
                value={form.municipality}
                onChange={(e) => setForm({ ...form, municipality: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="lgu-prov">Province Label</Label>
              <Input
                id="lgu-prov"
                required
                value={form.province}
                onChange={(e) => setForm({ ...form, province: e.target.value })}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="lgu-office">Assigned DILG Office</Label>
              <Select
                id="lgu-office"
                value={form.assignedOfficeId}
                onChange={(e) => setForm({ ...form, assignedOfficeId: e.target.value })}
              >
                <option value="">-- Unassigned --</option>
                {(officesQuery.data?.data ?? []).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.officeCode})
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="lgu-focal">Assigned Focal Person</Label>
              <Input
                id="lgu-focal"
                value={form.focalPerson}
                onChange={(e) => setForm({ ...form, focalPerson: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="lgu-status">Status</Label>
              <Select
                id="lgu-status"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as LguStatus })}
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="lgu-email">Contact Email (Authorized Only)</Label>
              <Input
                id="lgu-email"
                type="email"
                value={form.contactEmail}
                onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="lgu-phone">Contact Phone (Authorized Only)</Label>
              <Input
                id="lgu-phone"
                value={form.contactPhone}
                onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
              />
            </div>
            <div className="flex items-center gap-2 sm:col-span-2">
              <input
                id="lgu-demo"
                type="checkbox"
                checked={form.isDemo}
                onChange={(e) => setForm({ ...form, isDemo: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300"
              />
              <Label htmlFor="lgu-demo">Mark as fictional demonstration LGU record</Label>
            </div>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "Saving..." : editingLgu ? "Save Changes" : "Register LGU"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* LGU Profile Modal */}
      <Dialog open={Boolean(viewingLguId)} onOpenChange={(open) => !open && setViewingLguId(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span>{detailQuery.data?.data.name ?? "LGU Profile"}</span>
              {detailQuery.data?.data.isDemo ? <DemoBadge /> : null}
            </DialogTitle>
            <DialogDescription>
              Jurisdiction hierarchy, submitted documents, and outstanding requirements.
            </DialogDescription>
          </DialogHeader>

          {detailQuery.isLoading ? (
            <TableSkeleton rows={4} cols={3} />
          ) : detailQuery.isError ? (
            <ErrorState message={(detailQuery.error as Error)?.message ?? "Failed to load profile"} />
          ) : detailQuery.data?.data ? (
            <div className="space-y-5 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
                <div>
                  <span className="text-slate-500">Code:</span>{" "}
                  <strong className="font-mono">{detailQuery.data.data.lguCode}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Classification:</span>{" "}
                  <strong>{detailQuery.data.data.lguClassification ?? formatEnumLabel(detailQuery.data.data.lguType)}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Assigned Office:</span>{" "}
                  <strong>{detailQuery.data.data.assignedOffice?.name ?? "—"}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Region:</span>{" "}
                  <strong>{detailQuery.data.data.region?.name ?? "—"}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Focal Person:</span>{" "}
                  <strong>{detailQuery.data.data.focalPerson ?? "—"}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Contact:</span>{" "}
                  {detailQuery.data.data.contactInfoRestricted ? (
                    <span className="italic text-slate-400">Hidden for Viewer role</span>
                  ) : (
                    <strong>{detailQuery.data.data.contactEmail ?? detailQuery.data.data.contactPhone ?? "—"}</strong>
                  )}
                </div>
              </div>

              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Assigned Requirements ({detailQuery.data.data.lguRequirements.length})
                </h4>
                {!detailQuery.data.data.lguRequirements.length ? (
                  <p className="text-slate-500">No requirements assigned yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
                    {detailQuery.data.data.lguRequirements.map((lr) => (
                      <div key={lr.id} className="flex items-center justify-between gap-3 px-3 py-2">
                        <div>
                          <p className="font-medium text-slate-900">{lr.requirement.title}</p>
                          <p className="text-slate-500">
                            Due {formatDate(lr.customDueDate ?? lr.requirement.dueDate)} ·{" "}
                            {lr.requirement.category?.name ?? "General"}
                          </p>
                        </div>
                        <StatusBadge status={lr.currentStatus} />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Submitted Documents ({detailQuery.data.data.documents.length})
                </h4>
                {!detailQuery.data.data.documents.length ? (
                  <p className="text-slate-500">No documents submitted for this LGU yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
                    {detailQuery.data.data.documents.map((doc) => (
                      <div key={doc.id} className="flex items-center justify-between gap-3 px-3 py-2">
                        <div>
                          <p className="font-medium text-slate-900">
                            <span className="font-mono text-[#0f2a4a]">{doc.trackingNumber}</span> — {doc.title}
                          </p>
                          <p className="text-slate-500">
                            {doc.category?.name ?? "Uncategorized"} · Submitted {formatDate(doc.submittedAt)}
                          </p>
                        </div>
                        <StatusBadge status={doc.reviewStatus} />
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
