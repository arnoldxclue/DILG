import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Megaphone, Pin, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge, DemoBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { EmptyState, ErrorState, PaginationControls, TableSkeleton } from "@/components/ui/states";
import { useAuth } from "@/hooks/useAuth";
import { ApiClientError } from "@/services/apiClient";
import { announcementApi, geographyApi } from "@/services/endpoints";
import { AnnouncementPriority, AnnouncementRecord } from "@/types/api";
import { formatDateTime } from "@/utils/formatters";

export function CommunicationsPage() {
  const { hasPermission, hasRole } = useAuth();
  const canManage = hasPermission("communications.manage") || hasRole("ADMIN", "REVIEWER");
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState("true");
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Advisory");
  const [priority, setPriority] = useState<AnnouncementPriority>("NORMAL");
  const [targetRegionId, setTargetRegionId] = useState("");
  const [content, setContent] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [isDemo, setIsDemo] = useState(false);

  const announcementsQuery = useQuery({
    queryKey: ["announcements", { page, search, priorityFilter, activeFilter }],
    queryFn: () =>
      announcementApi.list({
        page,
        limit: 12,
        search: search || undefined,
        priority: priorityFilter || undefined,
        isActive: activeFilter || undefined
      })
  });

  const regionsQuery = useQuery({
    queryKey: ["geography", "regions"],
    queryFn: () => geographyApi.regions()
  });

  const createMutation = useMutation({
    mutationFn: () =>
      announcementApi.create({
        title: title.trim(),
        content: content.trim(),
        category: category.trim(),
        priority,
        targetRegionId: targetRegionId || null,
        isPinned,
        isActive: true,
        isDemo
      }),
    onSuccess: (res) => {
      toast.success(res.message);
      setModalOpen(false);
      setTitle("");
      setContent("");
      setIsPinned(false);
      void queryClient.invalidateQueries({ queryKey: ["announcements"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to publish announcement")
  });

  const togglePinMutation = useMutation({
    mutationFn: (item: AnnouncementRecord) =>
      announcementApi.update(item.id, { isPinned: !item.isPinned }),
    onSuccess: (res) => {
      toast.success(res.message);
      void queryClient.invalidateQueries({ queryKey: ["announcements"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Update failed")
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => announcementApi.archive(id),
    onSuccess: (res) => {
      toast.success(res.message);
      void queryClient.invalidateQueries({ queryKey: ["announcements"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Archive failed")
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Institutional advisories, compliance deadlines, and field operations communications.
        </p>
        {canManage ? (
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Publish Announcement
          </Button>
        ) : null}
      </div>

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 pt-5 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-8"
              placeholder="Search advisories, content..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Priorities</option>
            <option value="NORMAL">Normal</option>
            <option value="IMPORTANT">Important</option>
            <option value="URGENT">Urgent</option>
          </Select>
          <Select
            value={activeFilter}
            onChange={(e) => {
              setActiveFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="true">Active Bulletins</option>
            <option value="false">Archived Bulletins</option>
            <option value="">All Bulletins</option>
          </Select>
        </CardContent>
      </Card>

      {announcementsQuery.isLoading ? (
        <TableSkeleton rows={4} cols={3} />
      ) : announcementsQuery.isError ? (
        <ErrorState
          message={
            announcementsQuery.error instanceof Error
              ? announcementsQuery.error.message
              : "Failed to load announcements"
          }
          onRetry={() => void announcementsQuery.refetch()}
        />
      ) : !announcementsQuery.data?.data.length ? (
        <EmptyState title="No announcements available" description="No bulletins match the active filters." />
      ) : (
        <div className="space-y-4">
          {announcementsQuery.data.data.map((ann) => (
            <Card key={ann.id} className={ann.isPinned ? "border-l-4 border-l-[#0f2a4a]" : undefined}>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Megaphone className="h-4 w-4 text-[#0f2a4a]" />
                    <StatusBadge status={ann.priority} />
                    <Badge variant="navy">{ann.category}</Badge>
                    {ann.isPinned ? <Badge variant="info">Pinned</Badge> : null}
                    {ann.isDemo ? <DemoBadge /> : null}
                    {!ann.isActive ? <Badge variant="neutral">Archived</Badge> : null}
                  </div>
                  <CardTitle className="pt-1 text-base">{ann.title}</CardTitle>
                </div>

                {canManage && ann.isActive ? (
                  <div className="flex shrink-0 gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => togglePinMutation.mutate(ann)}
                      title={ann.isPinned ? "Unpin" : "Pin to top"}
                    >
                      <Pin className="h-3.5 w-3.5" />
                      {ann.isPinned ? "Unpin" : "Pin"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => archiveMutation.mutate(ann.id)}
                      title="Archive bulletin"
                    >
                      <Archive className="h-3.5 w-3.5 text-red-600" />
                    </Button>
                  </div>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-slate-700">
                <p className="whitespace-pre-line leading-relaxed">{ann.content}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                  <span>
                    Published by <strong className="text-slate-700">{ann.publishedBy.fullName}</strong>
                    {ann.targetRegion ? ` • Scope: ${ann.targetRegion.name}` : " • Scope: All Regions"}
                  </span>
                  <span>{formatDateTime(ann.publishedAt)}</span>
                </div>
              </CardContent>
            </Card>
          ))}
          <PaginationControls meta={announcementsQuery.data.meta} onPageChange={setPage} />
        </div>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Publish Institutional Advisory</DialogTitle>
            <DialogDescription>
              Broadcasts an advisory bulletin to DILG-AID personnel and notifies active users.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
            className="space-y-4"
          >
            <div>
              <Label htmlFor="ann-title">Title</Label>
              <Input
                id="ann-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="ann-cat">Category</Label>
                <Input
                  id="ann-cat"
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="ann-prio">Priority</Label>
                <Select
                  id="ann-prio"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as AnnouncementPriority)}
                  className="mt-1"
                >
                  <option value="NORMAL">Normal</option>
                  <option value="IMPORTANT">Important</option>
                  <option value="URGENT">Urgent</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="ann-reg">Target Region</Label>
                <Select
                  id="ann-reg"
                  value={targetRegionId}
                  onChange={(e) => setTargetRegionId(e.target.value)}
                  className="mt-1"
                >
                  <option value="">All Regions</option>
                  {(regionsQuery.data?.data ?? []).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="ann-content">Message Body</Label>
              <Textarea
                id="ann-content"
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className="mt-1 min-h-[120px]"
              />
            </div>
            <div className="flex flex-wrap gap-5">
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => setIsPinned(e.target.checked)}
                />
                Pin to dashboard announcement feed
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isDemo}
                  onChange={(e) => setIsDemo(e.target.checked)}
                />
                Mark as [DEMO] advisory
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Publishing..." : "Publish Bulletin"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
