import { useEffect, useState } from 'react';
import { Card } from '../ui/Card';
import { useTranslation } from 'react-i18next';
import { completeFeedSchedule, getMyFeedTasks, type FeedSchedule } from '../../api/livestock';
import { notifyError, notifySuccess } from '../../utils/notifications';

/** Compares against the local date, so a task does not look like tomorrow's. */
function isToday(value?: string | null) {
  if (!value) return false;
  const date = new Date(value);
  const now = new Date();
  return date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate();
}

type MyFeedingTasksProps = {
  /** Lets the host page refresh its own task list once a feeding is recorded. */
  onCompleted?: () => void;
};

/**
 * The worker's own feeding assignments.
 *
 * The list comes from /feed-schedules/my-tasks, which scopes by the signed-in
 * user's id server-side, so there is no worker id to pass or tamper with.
 */
export function MyFeedingTasks({ onCompleted }: MyFeedingTasksProps) {
  const { t } = useTranslation();
  const [myTasks, setMyTasks] = useState<FeedSchedule[]>([]);
  const [completingTask, setCompletingTask] = useState<FeedSchedule | null>(null);
  const [completionForm, setCompletionForm] = useState({ feedGiven: '', waterGiven: '', appetite: '', healthObservation: '', notes: '' });
  const [evidence, setEvidence] = useState<File | null>(null);
  const [evidencePreview, setEvidencePreview] = useState<string | null>(null);
  const [savingCompletion, setSavingCompletion] = useState(false);

  // Object URLs hold the file in memory until revoked, so drop the previous one
  // whenever the picked photo changes or the modal closes.
  useEffect(() => {
    if (!evidence) {
      setEvidencePreview(null);
      return;
    }
    const url = URL.createObjectURL(evidence);
    setEvidencePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [evidence]);

  const fetchMyFeedTasks = async () => {
    try {
      setMyTasks(await getMyFeedTasks());
    } catch (error) {
      console.error('Failed to fetch feeding tasks:', error);
    }
  };

  useEffect(() => {
    fetchMyFeedTasks();
  }, []);

  const openCompletion = (task: FeedSchedule) => {
    setCompletingTask(task);
    // Pre-fill with the planned amounts - the common case is feeding exactly
    // what was planned, and the worker only edits when it differed.
    setCompletionForm({
      feedGiven: task.feedAmountValue != null ? String(task.feedAmountValue) : '',
      waterGiven: task.waterAmountValue != null ? String(task.waterAmountValue) : '',
      appetite: '',
      healthObservation: '',
      notes: '',
    });
    setEvidence(null);
  };

  const closeCompletion = () => {
    setCompletingTask(null);
    setEvidence(null);
  };

  /**
   * Completion goes through POST /:id/complete and nothing else: the backend
   * writes the feed_log, flips the schedule to Completed and puts the backing
   * task into the manager's review queue, which is what earns attendance and
   * salary. There is no client-side status update to duplicate here.
   */
  const handleCompleteTask = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!completingTask) return;

    setSavingCompletion(true);
    try {
      await completeFeedSchedule(completingTask.id, {
        feedGiven: Number(completionForm.feedGiven || 0),
        waterGiven: Number(completionForm.waterGiven || 0),
        appetite: completionForm.appetite.trim() || undefined,
        healthObservation: completionForm.healthObservation.trim() || undefined,
        notes: completionForm.notes.trim() || undefined,
        image: evidence,
      });
      notifySuccess(t('Feeding recorded and sent for manager approval'));
      closeCompletion();
      await fetchMyFeedTasks();
      onCompleted?.();
    } catch (error: any) {
      notifyError(error?.message || t('Failed to record feeding'));
    } finally {
      setSavingCompletion(false);
    }
  };

  return (
    <>
      <Card title={t("My Feeding Tasks")} subtitle={t("Feedings your farm manager assigned to you")}>
        {myTasks.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">
            {t("No feeding tasks are assigned to you right now.")}
          </p>
        ) : (
          <div className="space-y-6">
            {/* Today first: it is what the worker has to act on now. Tasks with
                no date fall into "Other", never dropped. */}
            {([
              { key: 'today', label: t("Today"), items: myTasks.filter((task) => isToday(task.scheduledDate)) },
              { key: 'other', label: t("Other scheduled"), items: myTasks.filter((task) => !isToday(task.scheduledDate)) },
            ] as const).map((section) => section.items.length === 0 ? null : (
              <div key={section.key}>
                <h4 className="mb-3 text-xs font-semibold uppercase tracking-[0.22em] text-emerald-300">
                  {section.label} ({section.items.length})
                </h4>
                <div className="grid gap-4 md:grid-cols-2">
                  {section.items.map((task) => (
                    <div key={task.id} className="rounded-3xl border border-white/10 bg-slate-950/40 p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-300">
                            {task.animalTag || t("Animal")}{task.animalType ? ` • ${task.animalType}` : ''}
                          </p>
                          <h4 className="mt-2 text-lg font-bold text-white">{task.feedType}</h4>
                        </div>
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          task.status === 'Completed' ? 'bg-emerald-500/15 text-emerald-300'
                            : task.status === 'Missed' ? 'bg-rose-500/15 text-rose-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}>
                          {t(task.status)}
                        </span>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                        <div className="rounded-2xl bg-white/5 px-4 py-3 text-slate-300">
                          {t("Feed")}: <span className="font-semibold text-white">{task.feedAmount}</span>
                        </div>
                        <div className="rounded-2xl bg-white/5 px-4 py-3 text-slate-300">
                          {t("Water")}: <span className="font-semibold text-white">{task.waterRequirement}</span>
                        </div>
                        <div className="rounded-2xl bg-white/5 px-4 py-3 text-slate-300">
                          {t("Date")}: <span className="font-semibold text-white">{task.scheduledDate ? new Date(task.scheduledDate).toLocaleDateString() : '—'}</span>
                        </div>
                        <div className="rounded-2xl bg-white/5 px-4 py-3 text-slate-300">
                          {t("Shift")}: <span className="font-semibold text-white">
                            {task.shiftName ? `${task.shiftName} ${String(task.shiftStart || '').slice(0, 5)}` : task.scheduledTime}
                          </span>
                        </div>
                      </div>

                      {task.notes && <p className="mt-3 text-sm text-slate-400">{task.notes}</p>}

                      <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-3">
                        <span className="text-xs text-slate-500">
                          {t("Assigned to")}: {task.assignedWorkerName || t("you")}
                        </span>
                        {task.status === 'Planned' && (
                          <button
                            type="button"
                            onClick={() => openCompletion(task)}
                            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500"
                          >
                            {t("Mark as Completed")}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {completingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-xl font-bold text-white">{t("Record Feeding")}</h3>
            <p className="mt-1 text-sm text-slate-400">
              {completingTask.animalTag} • {completingTask.feedType} • {completingTask.shiftName || completingTask.scheduledTime}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              {t("Planned")}: {completingTask.feedAmount} / {completingTask.waterRequirement}
            </p>

            <form onSubmit={handleCompleteTask} className="mt-5 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.2em] text-emerald-200/70">{t("Feed given")}</span>
                  <input type="number" step="0.1" min="0" required className="farm-input" value={completionForm.feedGiven} onChange={(e) => setCompletionForm({ ...completionForm, feedGiven: e.target.value })} />
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.2em] text-emerald-200/70">{t("Water given")}</span>
                  <input type="number" step="0.1" min="0" required className="farm-input" value={completionForm.waterGiven} onChange={(e) => setCompletionForm({ ...completionForm, waterGiven: e.target.value })} />
                </label>
              </div>
              <label className="block">
                <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.2em] text-emerald-200/70">{t("Appetite")}</span>
                <input className="farm-input" value={completionForm.appetite} onChange={(e) => setCompletionForm({ ...completionForm, appetite: e.target.value })} placeholder={t("Good / Moderate / Poor")} />
              </label>
              <label className="block">
                <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.2em] text-emerald-200/70">{t("Health observation")}</span>
                <input className="farm-input" value={completionForm.healthObservation} onChange={(e) => setCompletionForm({ ...completionForm, healthObservation: e.target.value })} placeholder={t("Healthy / Monitor")} />
              </label>
              <label className="block">
                <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.2em] text-emerald-200/70">{t("Notes")}</span>
                <textarea className="farm-input" rows={2} value={completionForm.notes} onChange={(e) => setCompletionForm({ ...completionForm, notes: e.target.value })} />
              </label>

              {/* Evidence photo: optional, but it is what the manager looks at
                  when approving, and approval is what earns the shift's wage. */}
              <label className="block">
                <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.2em] text-emerald-200/70">
                  {t("Evidence Photo")} <span className="normal-case tracking-normal text-slate-400">({t("optional")})</span>
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => setEvidence(e.target.files?.[0] || null)}
                  className="w-full text-sm text-slate-400 file:mr-4 file:rounded-full file:border-0 file:bg-emerald-600/20 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-emerald-300 hover:file:bg-emerald-600/30"
                />
                {evidencePreview && (
                  <div className="mt-3 flex items-center gap-3">
                    <img src={evidencePreview} alt={t("Evidence preview")} className="h-16 w-16 rounded-xl object-cover" />
                    <span className="text-xs text-slate-400">{evidence?.name}</span>
                    <button type="button" onClick={() => setEvidence(null)} className="text-xs font-semibold text-rose-300 hover:underline">
                      {t("Remove")}
                    </button>
                  </div>
                )}
              </label>
              <div className="flex gap-3 pt-2">
                <button type="submit" disabled={savingCompletion} className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60">
                  {savingCompletion ? t("Saving...") : t("Confirm Feeding")}
                </button>
                <button type="button" onClick={closeCompletion} className="rounded-xl border border-white/15 px-5 py-2.5 text-sm font-semibold text-slate-300 transition hover:bg-white/5">
                  {t("Cancel")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
