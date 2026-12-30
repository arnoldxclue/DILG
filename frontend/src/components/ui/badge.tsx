import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/utils/cn";
import { formatEnumLabel } from "@/utils/formatters";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
  {
    variants: {
      variant: {
        neutral: "border-slate-200 bg-slate-100 text-slate-700",
        navy: "border-[#1e4b82]/30 bg-[#f3f7fc] text-[#0f2a4a]",
        info: "border-blue-200 bg-blue-50 text-blue-800",
        success: "border-emerald-200 bg-emerald-50 text-emerald-800",
        warning: "border-amber-300 bg-amber-50 text-amber-800",
        danger: "border-red-200 bg-red-50 text-red-800"
      }
    },
    defaultVariants: {
      variant: "neutral"
    }
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

const STATUS_VARIANT_MAP: Record<string, VariantProps<typeof badgeVariants>["variant"]> = {
  COMPLETED: "success",
  ACCEPTED: "success",
  REVIEWED: "success",
  VERIFIED: "success",
  ACTIVE: "success",
  APPROVED: "success",
  PROCESSING: "info",
  QUEUED: "info",
  SUBMITTED: "info",
  CORRECTED: "info",
  UNDER_REVIEW: "info",
  PENDING: "warning",
  FOR_REVIEW: "warning",
  FOR_COMPLIANCE: "warning",
  NEEDS_REVISION: "warning",
  SUGGESTED: "warning",
  IMPORTANT: "warning",
  HIGH: "warning",
  FAILED: "danger",
  REJECTED: "danger",
  URGENT: "danger",
  NOT_SUBMITTED: "danger",
  DRAFT: "neutral",
  NORMAL: "navy",
  LOW: "neutral",
  INACTIVE: "neutral",
  ARCHIVED: "neutral"
};

export function StatusBadge({ status }: { status: string }) {
  const variant = STATUS_VARIANT_MAP[status] ?? "neutral";
  return <Badge variant={variant}>{formatEnumLabel(status)}</Badge>;
}

export function DemoBadge({ label = "DEMO" }: { label?: string }) {
  return (
    <Badge variant="warning" title="Demonstration / fictional record (not official DILG office data)">
      {label}
    </Badge>
  );
}
