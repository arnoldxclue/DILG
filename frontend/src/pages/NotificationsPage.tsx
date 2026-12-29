import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Check, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { notificationApi } from "@/services/endpoints";
import { formatDateTime, formatEnumLabel } from "@/utils/formatters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, PaginationControls, TableSkeleton } from "@/components/ui/states";

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const query = useQuery({
    queryKey: ["notifications", { page, unreadOnly }],
    queryFn: () =>
      notificationApi.list({
        page,
        limit: 20,
        unreadOnly: unreadOnly ? "true" : undefined
      })
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => notificationApi.markRead(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
  });

  const markAllMutation = useMutation({
    mutationFn: () => notificationApi.markAllRead(),
    onSuccess: () => {
      toast.success("All notifications marked as read");
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant={!unreadOnly ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setUnreadOnly(false);
              setPage(1);
            }}
          >
            All Notifications
          </Button>
          <Button
            variant={unreadOnly ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setUnreadOnly(true);
              setPage(1);
            }}
          >
            Unread ({query.data?.unreadCount ?? 0})
          </Button>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={!query.data?.unreadCount || markAllMutation.isPending}
          onClick={() => markAllMutation.mutate()}
        >
          <CheckCheck className="h-4 w-4" />
          Mark All Read
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#0f2a4a]" />
            Notification Inbox
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {query.isLoading ? (
            <TableSkeleton rows={5} cols={2} />
          ) : query.isError ? (
            <div className="p-5">
              <ErrorState
                message={(query.error as Error)?.message ?? "Failed to load notifications"}
                onRetry={() => void query.refetch()}
              />
            </div>
          ) : !query.data?.data.length ? (
            <div className="p-5">
              <EmptyState
                title="No notifications"
                description={
                  unreadOnly
                    ? "You have read all your notifications."
                    : "System and document workflow notifications will appear here."
                }
              />
            </div>
          ) : (
            <>
              <ul className="divide-y divide-slate-100">
                {query.data.data.map((item) => (
                  <li
                    key={item.id}
                    className={`flex items-start justify-between gap-4 px-5 py-4 ${
                      item.isRead ? "bg-white" : "bg-blue-50/40"
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">{item.title}</span>
                        <Badge variant={item.isRead ? "neutral" : "info"}>
                          {formatEnumLabel(item.type)}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-600">{item.message}</p>
                      <p className="text-[11px] text-slate-400">{formatDateTime(item.createdAt)}</p>
                    </div>
                    {!item.isRead ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => markReadMutation.mutate(item.id)}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Mark Read
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
              <PaginationControls meta={query.data.meta} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
