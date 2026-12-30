import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit, KeyRound, LockOpen, Plus, Search, ShieldCheck, UserCheck, Users, UserX } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { ApiClientError } from "@/services/apiClient";
import { officeApi, roleApi, userApi } from "@/services/endpoints";
import { UserProfile } from "@/types/api";
import { formatDateTime } from "@/utils/formatters";
import { Badge, DemoBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, PaginationControls, TableSkeleton } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [positionTitle, setPositionTitle] = useState("");
  const [roleId, setRoleId] = useState("");
  const [assignedOfficeId, setAssignedOfficeId] = useState("");
  const [additionalRoleIds, setAdditionalRoleIds] = useState<string[]>([]);
  const [password, setPassword] = useState("");
  const [isDemo, setIsDemo] = useState(false);

  const [resetUserTarget, setResetUserTarget] = useState<UserProfile | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState("");

  const rolesQuery = useQuery({
    queryKey: ["users", "roles"],
    queryFn: () => userApi.roles()
  });

  const officesQuery = useQuery({
    queryKey: ["offices", "dropdown"],
    queryFn: () => officeApi.list({ limit: 100, isActive: "true" })
  });

  const assignmentsQuery = useQuery({
    queryKey: ["users", "assignments"],
    queryFn: () => roleApi.listUserAssignments()
  });

  const assignmentMap = useMemo(() => {
    const map = new Map<
      string,
      {
        mfaEnabled: boolean;
        assignedOfficeId: string | null;
        assignedOffice: { id: string; officeCode: string; name: string; officeLevel: string } | null;
        userRoles: Array<{ role: { id: string; name: string; displayName: string } }>;
      }
    >();
    for (const row of assignmentsQuery.data?.data ?? []) {
      map.set(row.id, row);
    }
    return map;
  }, [assignmentsQuery.data]);

  const usersQuery = useQuery({
    queryKey: ["users", "list", { page, search, roleFilter, activeFilter }],
    queryFn: () =>
      userApi.list({
        page,
        limit: 15,
        search: search || undefined,
        role: roleFilter || undefined,
        isActive: activeFilter || undefined
      })
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editing) {
        const res = await userApi.update(editing.id, {
          fullName: fullName.trim(),
          positionTitle: positionTitle.trim() || null,
          roleId,
          ...(password ? { password } : {})
        });
        await roleApi.updateUserAssignments(editing.id, {
          assignedOfficeId: assignedOfficeId || null,
          additionalRoleIds
        });
        return res;
      }
      const created = await userApi.create({
        email: email.trim(),
        username: username.trim(),
        fullName: fullName.trim(),
        positionTitle: positionTitle.trim() || undefined,
        roleId,
        password,
        isDemo
      });
      await roleApi.updateUserAssignments(created.data.id, {
        assignedOfficeId: assignedOfficeId || null,
        additionalRoleIds
      });
      return created;
    },
    onSuccess: (res) => {
      toast.success(res.message);
      setModalOpen(false);
      setEditing(null);
      setPassword("");
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to save user");
    }
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      userApi.updateStatus(id, isActive),
    onSuccess: (res) => {
      toast.success(res.message);
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to update status");
    }
  });

  const unlockMutation = useMutation({
    mutationFn: (id: string) => userApi.unlock(id),
    onSuccess: (res) => {
      toast.success(res.message);
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to unlock account");
    }
  });

  const resetPwMutation = useMutation({
    mutationFn: () => userApi.resetPassword(resetUserTarget!.id, resetNewPassword),
    onSuccess: (res) => {
      toast.success(res.message);
      setResetUserTarget(null);
      setResetNewPassword("");
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to reset password");
    }
  });

  const openCreate = () => {
    setEditing(null);
    setEmail("");
    setUsername("");
    setFullName("");
    setPositionTitle("");
    setRoleId(rolesQuery.data?.data[0]?.id ?? "");
    setAssignedOfficeId("");
    setAdditionalRoleIds([]);
    setPassword("");
    setIsDemo(false);
    setModalOpen(true);
  };

  const openEdit = (target: UserProfile) => {
    const info = assignmentMap.get(target.id);
    setEditing(target);
    setEmail(target.email);
    setUsername(target.username);
    setFullName(target.fullName);
    setPositionTitle(target.positionTitle ?? "");
    setRoleId(target.role.id);
    setAssignedOfficeId(info?.assignedOfficeId ?? "");
    setAdditionalRoleIds(info?.userRoles.map((ur) => ur.role.id) ?? [target.role.id]);
    setPassword("");
    setIsDemo(target.isDemo);
    setModalOpen(true);
  };

  const toggleExtraRole = (id: string) => {
    setAdditionalRoleIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveMutation.mutate();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Manage user accounts, hierarchical role assignments, office placements, password resets, and activation state.
        </p>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Add User
        </Button>
      </div>

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 pt-5 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-8"
              placeholder="Search name, email, username..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Roles</option>
            {(rolesQuery.data?.data ?? []).map((r) => (
              <option key={r.id} value={r.name}>
                {r.displayName}
              </option>
            ))}
          </Select>
          <Select
            value={activeFilter}
            onChange={(e) => {
              setActiveFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Account States</option>
            <option value="true">Active Only</option>
            <option value="false">Deactivated Only</option>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#0f2a4a]" />
            Registered Accounts
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {usersQuery.isLoading ? (
            <TableSkeleton rows={5} cols={7} />
          ) : usersQuery.isError ? (
            <div className="p-5">
              <ErrorState
                message={(usersQuery.error as Error)?.message ?? "Failed to load users"}
                onRetry={() => void usersQuery.refetch()}
              />
            </div>
          ) : !usersQuery.data?.data.length ? (
            <div className="p-5">
              <EmptyState title="No users found" description="Adjust filters or create a new user." />
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Full Name</TableHead>
                    <TableHead>Username / Email</TableHead>
                    <TableHead>Role(s) &amp; Office</TableHead>
                    <TableHead>Status &amp; MFA</TableHead>
                    <TableHead>Last Login</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {usersQuery.data.data.map((u) => {
                    const info = assignmentMap.get(u.id);
                    const extraRoles = (info?.userRoles ?? []).filter((ur) => ur.role.id !== u.role.id);
                    return (
                      <TableRow key={u.id}>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-slate-900">{u.fullName}</span>
                            {u.isDemo ? <DemoBadge /> : null}
                          </div>
                          <p className="text-xs text-slate-500">{u.positionTitle ?? "—"}</p>
                        </TableCell>
                        <TableCell className="text-xs">
                          <p className="font-mono text-slate-800">{u.username}</p>
                          <p className="text-slate-500">{u.email}</p>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="flex flex-wrap gap-1">
                            <Badge variant="navy">{u.role.displayName}</Badge>
                            {extraRoles.map((er) => (
                              <Badge key={er.role.id} variant="neutral">
                                +{er.role.displayName}
                              </Badge>
                            ))}
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500">
                            {info?.assignedOffice?.name ?? "Provincial Pool"}
                          </p>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1">
                            <StatusBadge status={u.isActive ? "ACTIVE" : "INACTIVE"} />
                            {info?.mfaEnabled ? (
                              <Badge variant="success">
                                <ShieldCheck className="h-3 w-3" />
                                MFA
                              </Badge>
                            ) : null}
                            {u.lockedUntil && new Date(u.lockedUntil) > new Date() ? (
                              <Badge variant="danger">Locked</Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-slate-500">
                          {formatDateTime(u.lastLoginAt)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            {u.lockedUntil && new Date(u.lockedUntil) > new Date() ? (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => unlockMutation.mutate(u.id)}
                                title="Clear brute-force lockout"
                              >
                                <LockOpen className="h-3.5 w-3.5 text-amber-700" />
                              </Button>
                            ) : null}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setResetUserTarget(u);
                                setResetNewPassword("");
                              }}
                              title="Reset password"
                            >
                              <KeyRound className="h-3.5 w-3.5 text-[#0f2a4a]" />
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => openEdit(u)} title="Edit user">
                              <Edit className="h-3.5 w-3.5" />
                            </Button>
                            {u.id !== currentUser?.id ? (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => statusMutation.mutate({ id: u.id, isActive: !u.isActive })}
                              >
                                {u.isActive ? (
                                  <>
                                    <UserX className="h-3.5 w-3.5 text-red-600" />
                                    Deactivate
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="h-3.5 w-3.5 text-emerald-700" />
                                    Activate
                                  </>
                                )}
                              </Button>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              <PaginationControls meta={usersQuery.data.meta} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      {/* Create / Edit Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit User Account" : "Create User Account"}</DialogTitle>
            <DialogDescription>
              Passwords must contain at least 8 characters with uppercase, lowercase, and numeric characters.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {!editing ? (
              <>
                <div className="space-y-1">
                  <Label htmlFor="u-email">Email Address</Label>
                  <Input
                    id="u-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="u-username">Username</Label>
                  <Input
                    id="u-username"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </div>
              </>
            ) : null}
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="u-fullname">Full Name</Label>
              <Input
                id="u-fullname"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="u-title">Position / Designation</Label>
              <Input
                id="u-title"
                value={positionTitle}
                onChange={(e) => setPositionTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="u-role">Primary Role</Label>
              <Select id="u-role" value={roleId} onChange={(e) => setRoleId(e.target.value)} required>
                {(rolesQuery.data?.data ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.displayName} ({r.name})
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="u-office">Assigned DILG Office</Label>
              <Select
                id="u-office"
                value={assignedOfficeId}
                onChange={(e) => setAssignedOfficeId(e.target.value)}
              >
                <option value="">-- Provincial / Regional Pool (Unassigned) --</option>
                {(officesQuery.data?.data ?? []).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.officeCode})
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Additional Assigned Roles (Multi-Role RBAC)</Label>
              <div className="grid max-h-36 grid-cols-2 gap-1.5 overflow-y-auto rounded border border-slate-200 p-2.5 text-xs">
                {(rolesQuery.data?.data ?? [])
                  .filter((r) => r.id !== roleId)
                  .map((r) => (
                    <label key={r.id} className="flex items-center gap-2 text-slate-700">
                      <input
                        type="checkbox"
                        checked={additionalRoleIds.includes(r.id)}
                        onChange={() => toggleExtraRole(r.id)}
                      />
                      <span>{r.displayName}</span>
                    </label>
                  ))}
              </div>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="u-pass">
                {editing ? "Optional New Password (leave blank to keep existing)" : "Initial Password"}
              </Label>
              <Input
                id="u-pass"
                type="password"
                required={!editing}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {!editing ? (
              <label className="flex items-center gap-2 text-xs text-slate-700 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={isDemo}
                  onChange={(e) => setIsDemo(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Mark as demonstration account
              </label>
            ) : null}
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "Saving..." : editing ? "Save Changes" : "Create User"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dedicated Reset Password Dialog */}
      <Dialog open={Boolean(resetUserTarget)} onOpenChange={(open) => !open && setResetUserTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reset User Password</DialogTitle>
            <DialogDescription>
              Set a new password for {resetUserTarget?.fullName} (@{resetUserTarget?.username}). All active sessions will be invalidated.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              resetPwMutation.mutate();
            }}
            className="space-y-4"
          >
            <div>
              <Label htmlFor="rst-pw">New Password</Label>
              <Input
                id="rst-pw"
                type="password"
                required
                value={resetNewPassword}
                onChange={(e) => setResetNewPassword(e.target.value)}
                placeholder="Min 8 chars, upper, lower, digit"
                className="mt-1"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setResetUserTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={resetPwMutation.isPending}>
                {resetPwMutation.isPending ? "Resetting..." : "Confirm Password Reset"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
