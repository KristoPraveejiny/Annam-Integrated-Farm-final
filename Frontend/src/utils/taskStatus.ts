// One badge vocabulary for task status, shared by the worker's task list, the
// manager's review list and the super admin's monitoring page. The statuses are
// written with different casing and spacing by different endpoints ('Pending',
// 'in_progress', 'Waiting Manager Approval'), so everything goes through
// normalizeTaskStatus first - the same normalisation the backend sweep applies.

export const normalizeTaskStatus = (status?: string | null) =>
  String(status || '').trim().toLowerCase().replace(/\s+/g, '_');

/**
 * Two statuses only the shift-end sweep can set, and neither reads as itself:
 * `work_pending_confirmation` is the grace window in which the worker can still
 * upload evidence, and `missed_shift` is a shift that closed without any.
 */
export const taskStatusLabel = (status?: string | null) => {
  const value = normalizeTaskStatus(status);
  if (value === 'work_pending_confirmation') return 'evidence due';
  return value.replace(/_/g, ' ');
};

export const taskStatusClass = (status?: string | null) => {
  const value = normalizeTaskStatus(status);
  if (['approved', 'done', 'completed'].includes(value)) {
    return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
  }
  if (value === 'in_progress') {
    return 'bg-blue-500/10 text-blue-400 border-blue-500/20';
  }
  if (value.startsWith('waiting')) {
    return 'bg-violet-500/10 text-violet-300 border-violet-500/20';
  }
  if (['missed_shift', 'rejected'].includes(value)) {
    return 'bg-rose-500/10 text-rose-400 border-rose-500/20';
  }
  // Pending, and the grace window - both mean someone still has to act.
  return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
};
