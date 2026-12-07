import React, { useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  IndianRupee,
  Inbox,
  Layers,
  Loader2,
  RefreshCw,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import { Badge, Button, EmptyState, PageHeader, Panel, StatCard } from './AdminUI';
import {
  formatDate,
  formatINR,
  statusGroup,
  statusLabel,
} from './adminFormat';

const GROUP_BAR = {
  pending: 'bg-[#D9A441]',
  confirmed: 'bg-emerald-600',
  closed: 'bg-[#C2453F]',
};

const GROUP_BADGE = {
  pending: 'amber',
  confirmed: 'green',
  closed: 'red',
};

const GROUP_LABEL = {
  pending: 'Awaiting action',
  confirmed: 'Confirmed / enrolled',
  closed: 'Cancelled / rejected',
};

function KpiSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="h-[76px] animate-pulse rounded-2xl border border-[#6B4030]/10 bg-white" />
      ))}
    </div>
  );
}

function ChartSkeleton({ height = 180 }) {
  return <div className="animate-pulse rounded-xl bg-[#FAF7F0]" style={{ height }} />;
}

function StatusBreakdown({ statusBreakdown, total }) {
  if (!statusBreakdown.length) {
    return <EmptyState icon={Inbox} title="No applications yet" message="Status breakdown appears once students apply." />;
  }

  const groups = { pending: 0, confirmed: 0, closed: 0 };
  statusBreakdown.forEach((row) => {
    groups[row.group] = (groups[row.group] || 0) + row.count;
  });

  return (
    <div className="space-y-4 p-4 sm:p-5">
      {['pending', 'confirmed', 'closed'].map((group) => {
        const count = groups[group] || 0;
        const share = total > 0 ? Math.round((count / total) * 100) : 0;
        return (
          <div key={group}>
            <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#241A16]">{GROUP_LABEL[group]}</span>
              <span className="tabular-nums text-[#6B4030]">
                {count} · {share}%
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-[#6B4030]/10">
              <div
                className={`h-full rounded-full transition-all ${GROUP_BAR[group]}`}
                style={{ width: `${share}%` }}
              />
            </div>
          </div>
        );
      })}

      <div className="divide-y divide-[#6B4030]/8 border-t border-[#6B4030]/8 pt-2">
        {statusBreakdown.slice(0, 6).map((row) => (
          <div key={row.status} className="flex items-center justify-between gap-2 py-1.5 text-xs">
            <Badge tone={GROUP_BADGE[row.group] || 'gray'}>{statusLabel(row.status)}</Badge>
            <span className="font-semibold tabular-nums text-[#241A16]">{row.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function MonthlyTrend({ monthlyTrend }) {
  if (!monthlyTrend.length) {
    return <EmptyState icon={CalendarDays} title="No trend data" message="Monthly applications will appear here." />;
  }

  const max = Math.max(...monthlyTrend.map((m) => m.total), 1);

  return (
    <div className="p-4 sm:p-5">
      <div className="flex items-end gap-2 sm:gap-3">
        {monthlyTrend.map((month) => {
          const heightPct = Math.max(month.total > 0 ? 8 : 2, Math.round((month.total / max) * 100));
          const activePct = month.total > 0 ? Math.round((month.active / month.total) * 100) : 0;
          return (
            <div key={month.month} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
              <span className="text-[11px] font-semibold tabular-nums text-[#4A2C20]">{month.total}</span>
              <div className="flex h-32 w-full items-end justify-center sm:h-36">
                <div
                  className="relative w-full max-w-[46px] overflow-hidden rounded-lg bg-[#6B4030]/12"
                  style={{ height: `${heightPct}%`, minHeight: 8 }}
                  title={`${month.label}: ${month.total} applications, ${month.active} active`}
                >
                  <div
                    className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#B89555] to-[#E5B869]"
                    style={{ height: `${activePct}%` }}
                  />
                </div>
              </div>
              <span className="text-[10px] font-medium text-[#6B4030]">{month.label}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-3 flex items-center gap-3 text-[11px] text-[#6B4030]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-gradient-to-t from-[#B89555] to-[#E5B869]" /> Active
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#6B4030]/12" /> Other
        </span>
      </p>
    </div>
  );
}

function CourseBreakdown({ courseBreakdown }) {
  if (!courseBreakdown.length) {
    return <EmptyState icon={Layers} title="No course data" message="Course popularity appears once applications arrive." />;
  }

  return (
    <div className="divide-y divide-[#6B4030]/8">
      {courseBreakdown.map((row) => (
        <div key={row.course} className="px-4 py-3 sm:px-5">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="min-w-0 truncate font-semibold text-[#241A16]" title={row.course}>
              {row.course}
            </span>
            <span className="shrink-0 tabular-nums text-[#6B4030]">
              {row.total} · {row.share}%
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#6B4030]/10">
            <div className="h-full rounded-full bg-[#4A2C20]" style={{ width: `${Math.max(row.share, 3)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function RecentApplications({ recentApplications, onOpenApplications }) {
  if (!recentApplications.length) {
    return (
      <EmptyState
        icon={Inbox}
        title="No applications yet"
        message="New applications will show up here in real time."
      />
    );
  }

  return (
    <div>
      <ul className="divide-y divide-[#6B4030]/8">
        {recentApplications.map((app) => (
          <li key={app.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FAF7F0] text-sm font-bold text-[#8C6832]">
              {String(app.fullName || '?').trim().charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[#241A16]">{app.fullName}</p>
              <p className="truncate text-[11px] text-[#6B4030]">
                {app.course} · {formatDate(app.createdAt)}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <Badge tone={GROUP_BADGE[statusGroup(app.status)] || 'gray'}>{statusLabel(app.status)}</Badge>
              {app.amount !== null && (
                <span className="text-[11px] tabular-nums text-[#6B4030]">{formatINR(app.amount)}</span>
              )}
            </div>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={onOpenApplications}
        className="flex w-full items-center justify-center gap-1.5 border-t border-[#6B4030]/8 px-4 py-2.5 text-xs font-semibold text-[#4A2C20] hover:bg-[#FAF7F0] transition-colors cursor-pointer"
      >
        View all applications <ArrowRight className="h-3.5 w-3.5 text-[#B89555]" />
      </button>
    </div>
  );
}

export default function DashboardView({
  analytics,
  loading,
  error,
  onRefresh,
  onExportCsv,
  onOpenApplications,
}) {
  const [exporting, setExporting] = useState(false);
  const totals = analytics?.totals || {};
  const total = totals.total || 0;

  const handleExport = async () => {
    if (!onExportCsv || exporting) return;
    setExporting(true);
    try {
      await onExportCsv();
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="A live snapshot of applications, enrolment and revenue across the institute."
        actions={
          <>
            <Button icon={RefreshCw} onClick={onRefresh} disabled={loading}>
              {loading ? 'Refreshing…' : 'Refresh'}
            </Button>
            <Button variant="primary" icon={Download} onClick={handleExport} disabled={exporting || !total}>
              {exporting ? 'Exporting…' : 'Export CSV'}
            </Button>
          </>
        }
      />

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !analytics ? (
        <KpiSkeleton />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
          <StatCard icon={Users} label="Applications" value={total} hint="All time" />
          <StatCard
            icon={Clock}
            tone="amber"
            label="Awaiting action"
            value={totals.pending || 0}
            hint={`${totals.pendingRate || 0}% of applications`}
          />
          <StatCard
            icon={CheckCircle2}
            tone="green"
            label="Confirmed"
            value={totals.confirmed || 0}
            hint={`${totals.completed || 0} completed`}
          />
          <StatCard
            icon={TrendingUp}
            label="Conversion"
            value={`${totals.conversionRate || 0}%`}
            hint="Confirmed of total"
          />
          <StatCard
            icon={IndianRupee}
            tone="green"
            label="Revenue confirmed"
            value={formatINR(totals.revenueConfirmed || 0)}
            hint="Confirmed & completed"
          />
          <StatCard
            icon={CalendarDays}
            label="This month"
            value={totals.thisMonth || 0}
            hint={
              totals.lastMonth
                ? `${totals.monthGrowth >= 0 ? '+' : ''}${totals.monthGrowth}% vs last month`
                : `Today: ${totals.today || 0}`
            }
          />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <div className="flex items-center justify-between gap-2 border-b border-[#6B4030]/10 px-4 py-3 sm:px-5">
            <div>
              <h2 className="text-sm font-semibold text-[#241A16]">Application status</h2>
              <p className="text-[11px] text-[#6B4030]">Where every application currently stands</p>
            </div>
            <Badge tone="brown">{total} total</Badge>
          </div>
          {loading && !analytics ? (
            <div className="p-4 sm:p-5">
              <ChartSkeleton />
            </div>
          ) : (
            <StatusBreakdown statusBreakdown={analytics?.statusBreakdown || []} total={total} />
          )}
        </Panel>

        <Panel>
          <div className="flex items-center justify-between gap-2 border-b border-[#6B4030]/10 px-4 py-3 sm:px-5">
            <div>
              <h2 className="text-sm font-semibold text-[#241A16]">Monthly applications</h2>
              <p className="text-[11px] text-[#6B4030]">Last 6 months</p>
            </div>
            <Badge tone="brown">Newest last</Badge>
          </div>
          {loading && !analytics ? (
            <div className="p-4 sm:p-5">
              <ChartSkeleton height={176} />
            </div>
          ) : (
            <MonthlyTrend monthlyTrend={analytics?.monthlyTrend || []} />
          )}
        </Panel>

        <Panel>
          <div className="flex items-center justify-between gap-2 border-b border-[#6B4030]/10 px-4 py-3 sm:px-5">
            <div>
              <h2 className="text-sm font-semibold text-[#241A16]">Popular courses</h2>
              <p className="text-[11px] text-[#6B4030]">Applications per programme</p>
            </div>
            <Layers className="h-4 w-4 text-[#B89555]" />
          </div>
          {loading && !analytics ? (
            <div className="p-4 sm:p-5">
              <ChartSkeleton height={160} />
            </div>
          ) : (
            <CourseBreakdown courseBreakdown={analytics?.courseBreakdown || []} />
          )}
        </Panel>

        <Panel>
          <div className="flex items-center justify-between gap-2 border-b border-[#6B4030]/10 px-4 py-3 sm:px-5">
            <div>
              <h2 className="text-sm font-semibold text-[#241A16]">Recent applications</h2>
              <p className="text-[11px] text-[#6B4030]">Latest {analytics?.recentApplications?.length || 0} submissions</p>
            </div>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-[#B89555]" />}
          </div>
          {loading && !analytics ? (
            <div className="p-4 sm:p-5">
              <ChartSkeleton height={160} />
            </div>
          ) : (
            <RecentApplications
              recentApplications={analytics?.recentApplications || []}
              onOpenApplications={onOpenApplications}
            />
          )}
        </Panel>
      </div>

      {analytics?.generatedAt && (
        <p className="text-right text-[11px] text-[#6B4030]/70">
          Updated {new Date(analytics.generatedAt).toLocaleTimeString()}
        </p>
      )}
    </div>
  );
}
