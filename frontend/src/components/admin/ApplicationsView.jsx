import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChevronRight, Clock, Download, Inbox, Lock, Mail, Phone, Trash2, Users, X, XCircle } from 'lucide-react';
import { Button, EmptyState, IconAction, PageHeader, Panel, SearchInput, Select, StatCard } from './AdminUI';
import {
  DEFAULT_STATUS,
  STATUS_ACTION,
  allowedNextStatuses,
  exportRegistrationsCsv,
  formatDate,
  formatINR,
  holdsSeat,
  isFinalStatus,
  statusGroup,
  statusLabel,
} from './adminFormat';

const GROUP_STYLE = {
  pending: { select: 'bg-amber-50 text-amber-900 border-amber-200' },
  confirmed: { select: 'bg-emerald-50 text-emerald-900 border-emerald-200' },
  closed: { select: 'bg-red-50 text-red-800 border-red-200' },
};

const nameOf = (r) => r.full_name || r.fullName || 'Unnamed applicant';
const phoneOf = (r) => r.full_phone || r.phone || '';
const courseOf = (r) => r.interested_skill || r.course_name || '—';

/**
 * Shows the current status and offers only the allowed next steps (see adminFormat
 * lifecycle). Final statuses are shown locked. Every change is confirmed first
 * because the student is emailed about it.
 */
function StatusSelect({ value, onChange, studentName }) {
  const current = value || DEFAULT_STATUS;
  const style = current === 'Completed' ? 'bg-sky-50 text-sky-900 border-sky-200' : GROUP_STYLE[statusGroup(current)].select;
  const next = allowedNextStatuses(current);

  if (next.length === 0) {
    return (
      <span
        onClick={(e) => e.stopPropagation()}
        title="Final status. It can no longer be changed."
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${style}`}
      >
        <Lock className="h-3 w-3 opacity-70" />
        {statusLabel(current)}
      </span>
    );
  }

  const handleChange = (e) => {
    const target = e.target.value;
    if (!target) return;
    const finalNote = isFinalStatus(target) ? ' This is final and cannot be undone.' : '';
    const seatNote =
      target === 'Approved'
        ? ' This takes 1 seat.'
        : (target === 'Cancelled' || target === 'Rejected') && holdsSeat(current)
        ? ' Their seat will be released.'
        : '';
    const ok = window.confirm(
      `${STATUS_ACTION[target]} for ${studentName || 'this student'}?

Status: ${statusLabel(current)} → ${statusLabel(target)}.${seatNote} The student will be emailed.${finalNote}`
    );
    if (ok) onChange(target);
  };

  return (
    <select
      value=""
      onChange={handleChange}
      onClick={(e) => e.stopPropagation()}
      aria-label={`Application status: ${statusLabel(current)}. Choose the next step.`}
      className={`rounded-lg border py-1.5 pl-2 sm:pl-2.5 pr-6 sm:pr-7 text-[11px] sm:text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#B89555]/30 cursor-pointer max-w-full ${style}`}
    >
      <option value="" disabled>
        {statusLabel(current)}
      </option>
      {next.map((status) => (
        <option key={status} value={status}>
          → {STATUS_ACTION[status]}
        </option>
      ))}
    </select>
  );
}

function DetailRow({ label, children }) {
  if (children === undefined || children === null || children === '') return null;
  return (
    <div className="grid grid-cols-[90px_1fr] sm:grid-cols-[130px_1fr] gap-2 sm:gap-3 py-2 sm:py-2.5 text-xs sm:text-sm">
      <dt className="text-[#6B4030]">{label}</dt>
      <dd className="min-w-0 font-medium text-[#241A16] [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function ApplicationDrawer({ reg, onClose, onStatusChange, onDelete }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const location = [reg.city, reg.state, reg.country].filter(Boolean).join(', ') || reg.location;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Application details">
      <div className="absolute inset-0 bg-[#241A16]/40 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="gni-fade-up relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-[#6B4030]/10 p-5">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#B89555]">Application</p>
            <h2 className="mt-0.5 [overflow-wrap:anywhere] font-['Cormorant_Garamond'] text-2xl font-bold text-[#241A16]">{nameOf(reg)}</h2>
            {reg.application_ref && <p className="mt-0.5 font-mono text-xs text-[#6B4030]">{reg.application_ref}</p>}
          </div>
          <IconAction icon={X} label="Close" onClick={onClose} />
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusSelect value={reg.payment_status} studentName={nameOf(reg)} onChange={(v) => onStatusChange(reg.id, v)} />
            <span className="text-xs text-[#6B4030]">Applied {formatDate(reg.created_at)}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {reg.email && (
              <a href={`mailto:${reg.email}`} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#6B4030]/20 px-3 py-2 text-sm font-semibold text-[#4A2C20] hover:bg-[#FAF7F0]">
                <Mail className="h-4 w-4 text-[#B89555]" /> Email
              </a>
            )}
            {phoneOf(reg) && (
              <a href={`tel:${phoneOf(reg).replace(/\s+/g, '')}`} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#6B4030]/20 px-3 py-2 text-sm font-semibold text-[#4A2C20] hover:bg-[#FAF7F0]">
                <Phone className="h-4 w-4 text-[#B89555]" /> Call
              </a>
            )}
          </div>

          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#6B4030]">Course</h3>
            <dl className="mt-1 divide-y divide-[#6B4030]/8">
              <DetailRow label="Course">{courseOf(reg)}</DetailRow>
              <DetailRow label="Duration">{reg.course_duration}</DetailRow>
              <DetailRow label="Batch">{reg.batch}</DetailRow>
              <DetailRow label="Course fee">{reg.course_fee ? formatINR(reg.course_fee) : ''}</DetailRow>
              <DetailRow label="Total amount">{reg.total_amount ? formatINR(reg.total_amount) : ''}</DetailRow>
              <DetailRow label="Payment ref">{reg.payment_ref}</DetailRow>
            </dl>
          </section>

          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#6B4030]">Applicant</h3>
            <dl className="mt-1 divide-y divide-[#6B4030]/8">
              <DetailRow label="Email">{reg.email}</DetailRow>
              <DetailRow label="Phone">{phoneOf(reg)}</DetailRow>
              <DetailRow label="Location">{location}</DetailRow>
              <DetailRow label="Profession">{reg.profession}</DetailRow>
              <DetailRow label="Experience">{reg.experience_level}</DetailRow>
            </dl>
          </section>

          {reg.learning_purpose && (
            <section>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#6B4030]">Why they want to learn</h3>
              <p className="mt-2 whitespace-pre-line rounded-xl bg-[#FAF7F0] [overflow-wrap:anywhere] p-3.5 text-sm leading-relaxed text-[#241A16]">
                {reg.learning_purpose}
              </p>
            </section>
          )}
        </div>

        <footer className="border-t border-[#6B4030]/10 p-4">
          <Button variant="danger" icon={Trash2} onClick={() => onDelete(reg.id, nameOf(reg))} className="w-full">
            Delete application
          </Button>
        </footer>
      </aside>
    </div>
  );
}

export default function ApplicationsView({ registrations, loading, onStatusChange, onDelete }) {
  const [search, setSearch] = useState('');
  const [course, setCourse] = useState('all');
  const [group, setGroup] = useState('all');
  const [openId, setOpenId] = useState(null);

  const courseOptions = useMemo(
    () => [...new Set(registrations.map(courseOf).filter((c) => c && c !== '—'))].sort(),
    [registrations]
  );

  const counts = {
    pending: registrations.filter((r) => statusGroup(r.payment_status) === 'pending').length,
    confirmed: registrations.filter((r) => statusGroup(r.payment_status) === 'confirmed').length,
    closed: registrations.filter((r) => statusGroup(r.payment_status) === 'closed').length,
  };

  const term = search.trim().toLowerCase();
  const visible = registrations
    .filter((r) => (course === 'all' ? true : courseOf(r) === course))
    .filter((r) => (group === 'all' ? true : statusGroup(r.payment_status) === group))
    .filter((r) =>
      !term
        ? true
        : [nameOf(r), r.email, phoneOf(r), r.location, r.batch, r.application_ref].filter(Boolean).some((v) => String(v).toLowerCase().includes(term))
    )
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));

  const openReg = registrations.find((r) => r.id === openId);

  const exportCSV = () => {
    exportRegistrationsCsv(visible);
  };

  const toggleGroup = (g) => setGroup((cur) => (cur === g ? 'all' : g));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Applications"
        description="Students who applied through the website. Click a row to see every detail."
        actions={
          <Button icon={Download} onClick={exportCSV} disabled={!visible.length}>
            Export CSV ({visible.length})
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Users} label="All applications" value={registrations.length} onClick={() => setGroup('all')} active={group === 'all'} />
        <StatCard icon={Clock} tone="amber" label="Awaiting action" value={counts.pending} hint="Payment pending" onClick={() => toggleGroup('pending')} active={group === 'pending'} />
        <StatCard icon={CheckCircle2} tone="green" label="Confirmed" value={counts.confirmed} hint={`${registrations.filter((r) => r.payment_status === 'Completed').length} completed the course`} onClick={() => toggleGroup('confirmed')} active={group === 'confirmed'} />
        <StatCard icon={XCircle} tone="red" label="Cancelled / rejected" value={counts.closed} onClick={() => toggleGroup('closed')} active={group === 'closed'} />
      </div>

      <Panel>
        <div className="flex flex-col gap-3 border-b border-[#6B4030]/10 p-3 md:flex-row md:items-center md:justify-between">
          <SearchInput value={search} onChange={setSearch} placeholder="Name, email, phone or reference" />
          <div className="flex flex-wrap items-center gap-2">
            <Select value={course} onChange={setCourse} label="Filter by course">
              <option value="all">All courses</option>
              {courseOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Select value={group} onChange={setGroup} label="Filter by status">
              <option value="all">All statuses</option>
              <option value="pending">Awaiting action</option>
              <option value="confirmed">Confirmed</option>
              <option value="closed">Cancelled / rejected</option>
            </Select>
          </div>
        </div>

        {visible.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title={loading ? 'Loading applications…' : registrations.length ? 'No applications match' : 'No applications yet'}
            message={
              loading
                ? undefined
                : registrations.length
                ? 'Try clearing the search or filters.'
                : 'New applications from the website appear here automatically.'
            }
          />
        ) : (
          <>
            {/* Mobile card list with distinct spaced cards */}
            <div className="p-3 sm:p-4 space-y-3 md:hidden bg-[#FAF7F0]/40">
              {visible.map((r) => (
                <article
                  key={r.id}
                  onClick={() => setOpenId(r.id)}
                  className="rounded-2xl border border-[#6B4030]/15 bg-white p-3.5 shadow-xs space-y-2.5 transition-all hover:border-[#B89555]/50 hover:shadow-sm cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#4A2C20] text-xs font-bold text-[#E5B869]">
                        {nameOf(r).trim().charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#241A16]">{nameOf(r)}</p>
                        <p className="truncate text-[11px] text-[#6B4030]">{r.email}</p>
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px] text-[#6B4030]/70">{formatDate(r.created_at)}</span>
                  </div>

                  <div className="rounded-lg bg-[#FAF7F0] p-2.5 text-xs">
                    <p className="font-medium text-[#241A16] line-clamp-1">{courseOf(r)}</p>
                    <p className="mt-0.5 text-[#6B4030]/80">
                      {[r.course_duration, r.batch, r.course_fee ? formatINR(r.course_fee) : ''].filter(Boolean).join(' · ')}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#6B4030]/8" onClick={(e) => e.stopPropagation()}>
                    <StatusSelect value={r.payment_status} studentName={nameOf(r)} onChange={(v) => onStatusChange(r.id, v)} />
                    <button
                      type="button"
                      onClick={() => setOpenId(r.id)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#4A2C20] hover:text-[#B89555] cursor-pointer shrink-0"
                    >
                      Details <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="whitespace-nowrap border-b border-[#6B4030]/10 bg-[#FCFAF6] text-xs font-semibold uppercase tracking-wide text-[#6B4030]">
                <tr>
                  <th className="px-4 py-3">Applicant</th>
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Applied</th>
                  <th className="px-4 py-3" aria-label="Actions" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#6B4030]/8">
                {visible.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => setOpenId(r.id)}
                    className="cursor-pointer transition-colors hover:bg-[#FCFAF6]"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#4A2C20] text-sm font-bold text-[#E5B869]">
                          {nameOf(r).trim().charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[#241A16]">{nameOf(r)}</p>
                          <p className="truncate text-xs text-[#6B4030]">{r.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="max-w-[260px] px-4 py-3">
                      <p className="truncate font-medium text-[#241A16]" title={courseOf(r)}>
                        {courseOf(r)}
                      </p>
                      <p className="text-xs text-[#6B4030]">{[r.course_duration, r.batch, r.course_fee ? formatINR(r.course_fee) : ''].filter(Boolean).join(' · ')}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusSelect value={r.payment_status} studentName={nameOf(r)} onChange={(v) => onStatusChange(r.id, v)} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-[#6B4030]">{formatDate(r.created_at)}</td>
                    <td className="px-4 py-3 text-right">
                      <ChevronRight className="ml-auto h-4 w-4 text-[#6B4030]/50" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </>
        )}
      </Panel>

      {openReg && (
        <ApplicationDrawer
          reg={openReg}
          onClose={() => setOpenId(null)}
          onStatusChange={onStatusChange}
          onDelete={async (id, name) => {
            const removed = await onDelete(id, name);
            if (removed) setOpenId(null);
          }}
        />
      )}
    </div>
  );
}

