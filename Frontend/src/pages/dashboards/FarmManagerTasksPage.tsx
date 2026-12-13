import { useState, useEffect } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { SectionHeading } from '../../components/ui/SectionHeading';
import { AssignTaskModal } from '../../components/tasks/AssignTaskModal';
import { FiPlus, FiAlertTriangle } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import { useNavigate, useLocation } from 'react-router-dom';
import { apiFetch } from '../../utils/apiFetch';
import { normalizeTaskStatus, taskStatusClass, taskStatusLabel } from '../../utils/taskStatus';

export default function FarmManagerTasksPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [tasks, setTasks] = useState<any[]>([]);
  const [farmers, setFarmers] = useState<any[]>([]);
  const [crops, setCrops] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [taskPrefill, setTaskPrefill] = useState<{ title?: string; description?: string; attachmentUrl?: string; attachmentName?: string; diseaseReportId?: string }>({});
  const [loading, setLoading] = useState(true);
  const [filterWorker, setFilterWorker] = useState('');
  const [filterTask, setFilterTask] = useState('');
  const [filterType, setFilterType] = useState('All');
  const [filterRisk, setFilterRisk] = useState('All');
  const [filterDate, setFilterDate] = useState('');

  const getDisplayStatus = (task: any) => {
    const status = normalizeTaskStatus(task.status);
    // Reopened by the manager and still inside the window: awaiting evidence.
    if (status === 'missed_shift' && task.evidence_reopened_until && new Date(task.evidence_reopened_until).getTime() > Date.now()) {
      return 'work_pending_confirmation';
    }
    if (status === 'approved' && (task.completion_percentage || 0) < 100) {
      return 'in_progress';
    }
    return status;
  };

  const parseEvidenceDetails = (task: any) => {
    const details = task.latest_update?.verification_score_details || {};
    return typeof details === 'string' ? JSON.parse(details || '{}') : details;
  };

  const getEvidenceScore = (task: any) => {
    const aiConfidence = task.latest_update?.ai_confidence || 0;
    const score = Number(task.verification_score || task.latest_update?.verification_score_details?.score || aiConfidence);
    return Number.isFinite(score) ? score : 0;
  };

  // working_hours is not always stamped on submission, so fall back to the real
  // start -> final-evidence window before giving up.
  const getWorkingHours = (task: any) => {
    const stored = Number(task.working_hours);
    if (Number.isFinite(stored) && stored > 0) return `${stored.toFixed(2)}h`;

    if (!task.started_at) return '-';
    const endRaw = task.completed_at || task.end_time || task.latest_update?.created_at || task.updated_at;
    if (!endRaw) return '-';

    const hours = (new Date(endRaw).getTime() - new Date(task.started_at).getTime()) / (1000 * 60 * 60);
    if (!Number.isFinite(hours) || hours <= 0) return '-';
    return `${hours.toFixed(2)}h`;
  };

  const getRiskLevel = (task: any) => {
    const score = getEvidenceScore(task);
    return score >= 90 ? 'Low Risk' : score >= 70 ? 'Medium Risk' : 'High Risk';
  };

  const fetchData = async () => {
    try {
      const [tasksRes, cropsRes, workersRes, shiftsRes] = await Promise.all([
        apiFetch('/api/tasks/manager'),
        apiFetch('/api/crops'),
        apiFetch('/api/tasks/workers'),
        apiFetch('/api/shifts')
      ]);

      if (tasksRes.ok) {
        // Livestock tasks (including the ones behind feeding schedules) are
        // reviewed here too. They used to be filtered out, which left them with
        // no review screen once the Livestock page's Task tab was removed - and
        // without approval a worker's feeding never reaches attendance or pay.
        setTasks(await tasksRes.json());
      }

      if (cropsRes.ok) {
        const cropsData = await cropsRes.json();
        setCrops(cropsData);
      }

      if (workersRes.ok) {
        const workersData = await workersRes.json();
        setFarmers(workersData);
      }

      if (shiftsRes.ok) {
        const shiftsData = await shiftsRes.json();
        setShifts(shiftsData);
      }
      
      setLoading(false);
    } catch (err) {
      console.error('Failed to fetch data:', err);
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (location.state && location.state.isNewTask && crops.length > 0) {
      setTaskPrefill({
        title: location.state.prefillTitle || '',
        description: location.state.prefillDescription || '',
        attachmentUrl: location.state.prefillAttachmentUrl || '',
        attachmentName: location.state.prefillAttachmentName || '',
        diseaseReportId: location.state.prefillDiseaseReportId || ''
      });
      setShowModal(true);

      // Clear it through the router, not window.history: replaceState leaves
      // React Router's location.state untouched, so this effect fired again on
      // every crops refresh - reopening the modal with the previous report's
      // details and attaching the wrong PDF.
      navigate(location.pathname, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state, crops]);

  /**
   * Prefill is single-use. Left in state, the next task opened from the plain
   * "Assign Task" button would inherit the previous disease report's PDF and
   * hand the worker the wrong document.
   */
  const closeTaskModal = () => {
    setShowModal(false);
    setTaskPrefill({});
  };

  /**
   * What kind of work a task is, for the type filter and the table.
   *
   * Disease wins over crop: a task raised from a disease report also carries a
   * crop_cycle_id, and the disease link is the more specific fact about it.
   */
  const getTaskType = (task: any) => {
    if (task.disease_report_id || task.disease_report) return 'Disease';
    if (task.livestock_group_id) return 'Livestock';
    if (task.crop_cycle_id) return 'Crop';
    return 'General';
  };

  const TYPE_BADGES: Record<string, string> = {
    Disease: 'bg-amber-500/15 text-amber-300',
    Livestock: 'bg-sky-500/15 text-sky-300',
    Crop: 'bg-emerald-500/15 text-emerald-300',
    General: 'bg-slate-500/15 text-slate-300',
  };

  // A worker who missed the grace window but has a valid reason: the manager
  // reopens the task so the worker can submit evidence (24h window, server side).
  const [reopenTask, setReopenTask] = useState<any>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [reopenError, setReopenError] = useState('');
  const [reopening, setReopening] = useState(false);

  const reopenMissedShift = (task: any) => {
    setReopenTask(task);
    setReopenReason('');
    setReopenError('');
  };

  const closeReopen = () => {
    if (reopening) return;
    setReopenTask(null);
  };

  const submitReopen = async () => {
    if (!reopenReason.trim()) {
      setReopenError('A reason is required to reopen a missed shift.');
      return;
    }
    setReopening(true);
    setReopenError('');
    try {
      const res = await apiFetch(`/api/tasks/${reopenTask.id}/reopen-evidence`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reopenReason.trim() }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setReopenError(data.error || 'Failed to reopen task');
        return;
      }
      setReopenTask(null);
      fetchData();
    } catch {
      setReopenError('Failed to reopen task');
    } finally {
      setReopening(false);
    }
  };

  const filteredTasks = tasks.filter(task => {
    const risk = getRiskLevel(task);
    const workerName = String(task.assigned_to_name || '').toLowerCase();
    const taskName = String(task.title || '').toLowerCase();
    const submitted = task.latest_update?.created_at;

    if (filterWorker && !workerName.includes(filterWorker.toLowerCase())) return false;
    if (filterTask && !taskName.includes(filterTask.toLowerCase())) return false;
    if (filterType !== 'All' && getTaskType(task) !== filterType) return false;

    if (filterRisk !== 'All') {
      if (filterRisk === 'High' && risk !== 'High Risk') return false;
      if (filterRisk === 'Medium' && risk !== 'Medium Risk') return false;
      if (filterRisk === 'Low' && risk !== 'Low Risk') return false;
    }

    // Every task that belongs to the chosen day, not just submitted ones. A
    // missed shift never produces a submission, so matching on the submission
    // date alone would hide exactly the rows a manager is looking for; the due
    // date and the shift window place those tasks on their day.
    if (filterDate) {
      const days = [submitted, task.completed_at, task.shift_end_time, task.due_date]
        .filter(Boolean)
        .map((value: string) => new Date(value).toLocaleDateString('en-CA'));
      if (days.length > 0 && !days.includes(filterDate)) return false;
    }

    return true;
  });

  return (
    <div className="space-y-6 pb-20">
      <SectionHeading
        eyebrow={t("Task Management")}
        title={t("Farm Tasks")}
        description={t("Assign tasks to farmers and track completion")}
        tone="light"
      />

      
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-8">
        <Card className="bg-amber-500/10 border-amber-500/20">
          <h4 className="text-amber-400 text-sm font-bold uppercase tracking-wider">Pending Evidence Reviews</h4>
          <p className="text-3xl font-black text-white mt-2">{tasks.filter(t => getDisplayStatus(t) === 'waiting_manager_approval').length}</p>
        </Card>
        <Card className="bg-red-500/10 border-red-500/20">
          <h4 className="text-red-400 text-sm font-bold uppercase tracking-wider">High Risk Evidence</h4>
          <p className="text-3xl font-black text-white mt-2">{tasks.filter(t => getRiskLevel(t).includes('High')).length}</p>
        </Card>
        <Card className="bg-emerald-500/10 border-emerald-500/20">
          <h4 className="text-emerald-400 text-sm font-bold uppercase tracking-wider">Verified Evidence</h4>
          <p className="text-3xl font-black text-white mt-2">{tasks.filter(t => getDisplayStatus(t) === 'approved' || getDisplayStatus(t) === 'completed').length}</p>
        </Card>
        <Card className="bg-orange-500/10 border-orange-500/20">
          <h4 className="text-orange-400 text-sm font-bold uppercase tracking-wider">Rework Requests</h4>
          <p className="text-3xl font-black text-white mt-2">{tasks.filter(t => getDisplayStatus(t) === 'rework_requested').length}</p>
        </Card>
        <Card className="bg-blue-500/10 border-blue-500/20">
          <h4 className="text-blue-400 text-sm font-bold uppercase tracking-wider">Avg Verification Score</h4>
          <p className="text-3xl font-black text-white mt-2">
            {Math.round(tasks.reduce((acc, t) => acc + getEvidenceScore(t), 0) / (tasks.filter(t => getEvidenceScore(t) > 0).length || 1))}%
          </p>
        </Card>
      </div>

      <Card title={t("Task Evidence Review")} subtitle={t("Manage and verify submitted task evidence")}>
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
          <div className="flex flex-wrap gap-3">
             <input type="text" placeholder="Search Worker" value={filterWorker} onChange={e => setFilterWorker(e.target.value)} className="bg-slate-900 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white focus:border-emerald-500 focus:outline-none" />
             <input type="text" placeholder="Search Task" value={filterTask} onChange={e => setFilterTask(e.target.value)} className="bg-slate-900 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white focus:border-emerald-500 focus:outline-none" />
             {/* Filter by the kind of work rather than by individual crop, so
                 livestock and disease tasks are reachable too - naming one crop
                 hid every non-crop task. */}
             <select value={filterType} onChange={e => setFilterType(e.target.value)} className="bg-slate-900 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white focus:border-emerald-500 focus:outline-none">
                <option value="All">{t("All Task Types")}</option>
                <option value="Crop">{t("Crop")}</option>
                <option value="Livestock">{t("Livestock")}</option>
                <option value="Disease">{t("Disease")}</option>
                <option value="General">{t("General")}</option>
             </select>
             <select value={filterRisk} onChange={e => setFilterRisk(e.target.value)} className="bg-slate-900 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white focus:border-emerald-500 focus:outline-none">
                <option value="All">All Risks</option>
                <option value="Low">Low Risk</option>
                <option value="Medium">Medium Risk</option>
                <option value="High">High Risk</option>
             </select>
             <input type="date" value={filterDate} onChange={e => setFilterDate(e.target.value)} title={t("Submitted date")} className="bg-slate-900 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white focus:border-emerald-500 focus:outline-none [color-scheme:dark]" />
             {filterDate && (
               <button type="button" onClick={() => setFilterDate('')} className="rounded-lg px-2 text-sm font-semibold text-slate-400 transition hover:text-white">
                 {t("Clear date")}
               </button>
             )}
          </div>
          <Button onClick={() => { setTaskPrefill({}); setShowModal(true); }} className="flex items-center gap-2 whitespace-nowrap">
            <FiPlus className="text-lg" /> {t("Assign Task")}
          </Button>
        </div>
        <div className="overflow-x-auto rounded-2xl border border-white/10 shadow-xl">
          <table className="min-w-full text-left text-sm text-slate-300">
            <thead className="bg-slate-900/90 text-white font-semibold">
              <tr>
                <th className="px-4 py-3">{t("Worker")}</th>
                <th className="px-4 py-3">{t("Task")}</th>
                <th className="px-4 py-3">{t("Type")}</th>
                <th className="px-4 py-3">{t("Shift")}</th>
                <th className="px-4 py-3">{t("Submitted Date")}</th>
                <th className="px-4 py-3">{t("Working Hours")}</th>
                <th className="px-4 py-3 text-center">{t("Verification Score")}</th>
                <th className="px-4 py-3 text-center">{t("Risk Level")}</th>
                <th className="px-4 py-3 text-center">{t("Review Status")}</th>
                <th className="px-4 py-3 text-right">{t("Actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 bg-slate-950/60">
               {loading ? (
                 <tr><td colSpan={10} className="px-4 py-4 text-center text-slate-500">Loading tasks...</td></tr>
               ) : filteredTasks.length === 0 ? (
                 <tr><td colSpan={10} className="px-4 py-4 text-center text-slate-500">{t("No tasks found")}</td></tr>
               ) : (
                filteredTasks.map(task => {
                  const riskLevel = getRiskLevel(task);
                  const isHighRisk = riskLevel.includes('High');
                  const score = getEvidenceScore(task);
                  
                  return (
                  <tr key={task.id} className="hover:bg-white/5 transition-colors">
                    <td className="px-4 py-3 font-medium text-white">{task.assigned_to_name || 'Unassigned'}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-white max-w-[150px] truncate" title={task.title}>{task.title}</span>
                        {(task.needs_manager_review || getDisplayStatus(task) === 'waiting_manager_approval' || getDisplayStatus(task) === 'late_submission') && (
                          <FiAlertTriangle className="text-amber-500 shrink-0" title="Needs Manager Review" />
                        )}
                      </div>
                      {task.disease_report && (
                        <span
                          className="mt-1 inline-block rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300"
                          title={`From disease report: ${task.disease_report.title || ''}`}
                        >
                          Disease Report
                        </span>
                      )}
                    </td>
                    {/* Was crop-only, so every livestock task read 'N/A'. Shows
                        the kind of work and what it is against. */}
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${TYPE_BADGES[getTaskType(task)]}`}>
                        {t(getTaskType(task))}
                      </span>
                      <span className="mt-1 block text-xs text-slate-400">
                        {task.crop_name || task.livestock_name || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3 capitalize">{task.session || 'morning'}</td>
                    <td className="px-4 py-3">{task.latest_update?.created_at ? new Date(task.latest_update.created_at).toLocaleString() : 'N/A'}</td>
                    <td className="px-4 py-3">{getWorkingHours(task)}</td>
                    <td className="px-4 py-3 text-center">
                       <span className={`px-2 py-1 rounded text-xs font-bold ${score >= 90 ? 'bg-emerald-500/20 text-emerald-400' : score >= 50 ? 'bg-amber-500/20 text-amber-400' : 'bg-red-500/20 text-red-400'}`}>
                         {score}%
                       </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                       <span className={`px-2 py-1 rounded text-xs font-bold ${isHighRisk ? 'bg-red-500/20 text-red-400' : riskLevel.includes('Medium') ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-400'}`}>
                         {riskLevel}
                       </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border ${taskStatusClass(getDisplayStatus(task))}`}>
                        {t(taskStatusLabel(getDisplayStatus(task)))}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {getDisplayStatus(task) !== 'missed_shift' && (task.latest_update || getDisplayStatus(task) === 'waiting_manager_approval' || getDisplayStatus(task) === 'waiting_for_manager_approval' || getDisplayStatus(task) === 'completed' || getDisplayStatus(task) === 'approved' || getDisplayStatus(task) === 'rejected' || task.total_updates > 0) ? (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            const status = getDisplayStatus(task);
                            if (status === 'completed' || status === 'approved' || status === 'done' || status === 'rejected' || status === 'invalid' || status === 'failed') {
                              navigate('/dashboard/farm-manager/recent-updates', { state: { taskId: task.id } });
                            } else {
                              navigate(`/dashboard/farm-manager/tasks/${task.id}/review`);
                            }
                          }}
                          className="!px-3 !py-1 text-slate-200 hover:text-white text-xs whitespace-nowrap"
                        >
                          View Evidence
                        </Button>
                      ) : getDisplayStatus(task) === 'missed_shift' ? (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => reopenMissedShift(task)}
                          className="!px-3 !py-1 text-amber-300 hover:text-white text-xs whitespace-nowrap"
                        >
                          {t("Reopen for Evidence")}
                        </Button>
                      ) : (
                        <span className="text-slate-500 text-sm">-</span>
                      )}
                    </td>
                  </tr>
                )})
              )}
            </tbody>
          </table>
        </div>
      </Card>


      {reopenTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={closeReopen}>
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white">{t("Reopen for Evidence")}</h3>
            <p className="mt-1 text-sm text-slate-400">
              <span className="font-semibold text-slate-200">{reopenTask.title}</span> · {reopenTask.assigned_to_name || t("Unassigned")}
            </p>
            <p className="mt-3 text-xs text-amber-300/90">
              {t("The worker will have 24 hours to submit evidence for this missed shift.")}
            </p>
            <label className="mt-4 block text-sm font-semibold text-slate-300">{t("Reason")}</label>
            <textarea
              autoFocus
              rows={3}
              value={reopenReason}
              onChange={e => { setReopenReason(e.target.value); setReopenError(''); }}
              placeholder={t("e.g. Worker was sick and brought a medical note")}
              className="mt-1 w-full resize-none rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
            {reopenError && <p className="mt-2 text-sm text-red-400">{reopenError}</p>}
            <div className="mt-5 flex justify-end gap-3">
              <Button type="button" variant="ghost" onClick={closeReopen} disabled={reopening}>{t("Cancel")}</Button>
              <Button type="button" onClick={submitReopen} disabled={reopening}>
                {reopening ? t("Reopening...") : t("Reopen")}
              </Button>
            </div>
          </div>
        </div>
      )}

      <AssignTaskModal
        mode="crop"
        open={showModal}
        onClose={closeTaskModal}
        onCreated={() => { closeTaskModal(); fetchData(); }}
        farmers={farmers}
        shifts={shifts}
        relatedOptions={crops}
        prefill={taskPrefill}
      />
    </div>
  );
}
