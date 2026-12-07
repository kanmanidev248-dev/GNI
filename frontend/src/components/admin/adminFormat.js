/** Formatting and status helpers shared by the admin views. */

export const formatINR = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN')}`;

export const formatDate = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

export const DEFAULT_STATUS = 'Pending Offline Payment at Campus';

/*
 * Application status lifecycle (mirrors backend/models/registrationStatus.js):
 *   Pending → Approved → Confirmed → Completed, one step at a time.
 *   Rejected only while pending; Cancelled from any active step.
 *   Completed / Cancelled / Rejected are final.
 */
export const PENDING_STATUSES = ['Pending Offline Payment at Campus', 'Pending Verification', 'Pending'];
export const FINAL_STATUSES = ['Completed', 'Cancelled', 'Rejected'];

const NEXT = {
  pending: ['Approved', 'Rejected', 'Cancelled'],
  Approved: ['Confirmed', 'Cancelled'],
  Confirmed: ['Completed', 'Cancelled'],
};

export function allowedNextStatuses(current) {
  const status = current || DEFAULT_STATUS;
  if (FINAL_STATUSES.includes(status)) return [];
  if (PENDING_STATUSES.includes(status)) return NEXT.pending;
  return NEXT[status] || [];
}

export const isFinalStatus = (status) => FINAL_STATUSES.includes(status);

/** Approved, Confirmed and Completed applications hold a seat (mirrors SEAT_HOLDING_STATUSES on the server). */
export const SEAT_HOLDING_STATUSES = ['Approved', 'Confirmed', 'Completed'];
export const holdsSeat = (status) => SEAT_HOLDING_STATUSES.includes(status);

/** How each status reads in the admin. */
export const STATUS_LABEL = {
  'Pending Offline Payment at Campus': 'Pending payment',
  'Pending Verification': 'Pending verification',
  Pending: 'Pending',
  Approved: 'Approved',
  Confirmed: 'Confirmed',
  Completed: 'Completed course',
  Cancelled: 'Cancelled',
  Rejected: 'Rejected',
};

/** The action an admin picks to move an application into each status. */
export const STATUS_ACTION = {
  Approved: 'Approve application',
  Confirmed: 'Confirm payment',
  Completed: 'Mark course completed',
  Rejected: 'Reject application',
  Cancelled: 'Cancel application',
};

export const statusLabel = (status) => STATUS_LABEL[status || DEFAULT_STATUS] || status;

/** 'pending' | 'confirmed' | 'closed' */
export function statusGroup(status) {
  const s = status || DEFAULT_STATUS;
  if (s === 'Confirmed' || s === 'Approved' || s === 'Completed') return 'confirmed';
  if (s === 'Cancelled' || s === 'Rejected') return 'closed';
  return 'pending';
}

/** Tailwind classes for admin text inputs (red when the field has an error). */
const inputBase =
  'w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-[#241A16] placeholder:text-[#6B4030]/40 transition-colors focus:outline-none focus:ring-2 cursor-text select-text';
const inputOk = 'border-[#6B4030]/20 focus:border-[#B89555] focus:ring-[#B89555]/20';
const inputBad = 'border-red-500 bg-red-50 focus:border-red-600 focus:ring-red-200';

export function inputClass(error, extra = '') {
  return `${inputBase} ${error ? inputBad : inputOk} ${extra}`;
}

/* ------------------------------------------------------------------ */
/* CSV export helpers (Applications view + dashboard)                  */
/* ------------------------------------------------------------------ */

/** Columns exported for an application row. Keep in sync with the drawer fields. */
export const registrationCsvColumns = [
  ['Reference', (r) => r.application_ref],
  ['Full name', (r) => r.full_name || r.fullName],
  ['Email', (r) => r.email],
  ['Phone', (r) => r.full_phone || r.phone],
  ['Location', (r) => r.location],
  ['Profession', (r) => r.profession],
  ['Course', (r) => r.interested_skill || r.course_name],
  ['Duration', (r) => r.course_duration],
  ['Batch', (r) => r.batch || '—'],
  ['Fee', (r) => r.course_fee],
  ['Total payable', (r) => r.total_amount],
  ['Payment reference', (r) => r.payment_ref],
  ['Status', (r) => statusLabel(r.payment_status)],
  ['Experience', (r) => r.experience_level],
  ['Applied on', (r) => r.created_at],
];

const csvCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;

/** Build a CSV string (no BOM) from application rows. */
export function buildRegistrationsCsv(rows, columns = registrationCsvColumns) {
  const header = columns.map(([label]) => csvCell(label)).join(',');
  const body = rows.map((row) => columns.map(([, get]) => csvCell(get(row))).join(','));
  return [header, ...body].join('\r\n');
}

/** Trigger a browser download for a CSV string (adds the Excel-friendly BOM). */
export function downloadCsv(filename, csv) {
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Download application rows as a dated CSV file. */
export function exportRegistrationsCsv(rows, prefix = 'gni-applications') {
  if (!Array.isArray(rows) || rows.length === 0) return false;
  downloadCsv(`${prefix}-${new Date().toISOString().slice(0, 10)}.csv`, buildRegistrationsCsv(rows));
  return true;
}
