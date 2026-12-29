import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, Lock, Search } from "lucide-react";
import { auditApi } from "@/services/endpoints";
import { formatDateTime, formatEnumLabel } from "@/utils/formatters";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, PaginationControls, TableSkeleton } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function AuditLogsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [entityType, setEntityType] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const query = useQuery({
    queryKey: ["audit-logs", { page, search, entityType, dateFrom, dateTo }],
    queryFn: () =>
      auditApi.list({
        page,
        limit: 25,
        search: search || undefined,
        entityType: entityType || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined
      })
  });

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-700">
        <Lock className="h-4 w-4 text-[#0f2a4a]" />
        <span>
          <strong>Append-Only Security Trail:</strong> Audit records are immutable and accessible only to authorized System Administrators.
        </span>
      </div>

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 pt-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-8"
              placeholder="Search action or entity ID..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Entity Types</option>
            <option value="user">User / Auth</option>
            <option value="document">Document</option>
            <option value="lgu">LGU</option>
            <option value="document_category">Category</option>
            <option value="ai_analysis">AI Analysis</option>
            <option value="requirement">Requirement</option>
            <option value="review">Review</option>
            <option value="system_setting">Settings</option>
          </Select>
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
          />
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#0f2a4a]" />
            System Audit Trail
          </CardTitle>
          <CardDescription>Chronological record of authentication, file access, reviews, and administrative actions</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {query.isLoading ? (
            <TableSkeleton rows={6} cols={5} />
          ) : query.isError ? (
            <div className="p-5">
              <ErrorState
                message={(query.error as Error)?.message ?? "Failed to load audit logs"}
                onRetry={() => void query.refetch()}
              />
            </div>
          ) : !query.data?.data.length ? (
            <div className="p-5">
              <EmptyState title="No audit events found" description="Try adjusting the date or entity filter." />
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Timestamp</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Entity</TableHead>
                    <TableHead>Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {query.data.data.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="whitespace-nowrap text-xs text-slate-600">
                        {formatDateTime(log.createdAt)}
                      </TableCell>
                      <TableCell className="text-xs">
                        <p className="font-medium text-slate-900">{log.user?.fullName ?? "System"}</p>
                        <p className="text-slate-500">{log.user ? formatEnumLabel(log.user.role.name) : "—"}</p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="navy">{log.action}</Badge>
                      </TableCell>
                      <TableCell className="text-xs">
                        <p className="font-medium text-slate-800">{log.entityType}</p>
                        <p className="font-mono text-[11px] text-slate-400">{log.entityId ?? "—"}</p>
                      </TableCell>
                      <TableCell className="max-w-xs truncate font-mono text-[11px] text-slate-600">
                        {log.detailsJson ? JSON.stringify(log.detailsJson) : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <PaginationControls meta={query.data.meta} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
