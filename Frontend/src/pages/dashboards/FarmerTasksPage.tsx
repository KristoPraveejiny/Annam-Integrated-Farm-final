import { useState, useEffect } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { SectionHeading } from '../../components/ui/SectionHeading';
import { FiCheckCircle, FiClock, FiMessageSquare } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import { notifyError, notifySuccess } from '../../utils/notifications';
import { normalizeTaskStatus, taskStatusClass, taskStatusLabel } from '../../utils/taskStatus';

import { useNavigate } from 'react-router-dom';
import { DiseaseReportPanel } from '../../components/tasks/DiseaseReportPanel';

export default function FarmerTasksPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Crop update modal state
  const [showCropModal, setShowCropModal] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedCropCycleId, setSelectedCropCycleId] = useState<string | null>(null);
  const [cropFormData, setCropFormData] = useState({
    growthStage: '',
    healthScore: '',
    moistureScore: '',
    pestRisk: '',
    notes: ''
  });

  const [notifications, setNotifications] = useState<any[]>([]);

  const [filterTask, setFilterTask] = useState('');
  const [filterType, setFilterType] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterDate, setFilterDate] = useState('');

  const fetchTasks = async () => {
    try {
      const tokenRaw = localStorage.getItem('token');
      const token = tokenRaw && tokenRaw.startsWith('"') ? tokenRaw.slice(1, -1) : tokenRaw;
      
      const [tasksRes, notifRes] = await Promise.all([
        fetch('/api/tasks/farmer', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/notifications', { headers: { Authorization: `Bearer ${token}` } })
      ]);

      if (tasksRes.ok) {
        const data = await tasksRes.json();
        setTasks(data.filter((t: any) => !t.livestock_group_id));
      }
      
      if (notifRes.ok) {
        const notifData = await notifRes.json();
        setNotifications(notifData);
      }

      setLoading(false);
    } catch (err) {
      console.error('Failed to fetch tasks:', err);
      setLoading(false);
    }
  };

  const markNotificationRead = async (id: string) => {
    try {
      const tokenRaw = localStorage.getItem('token');
      const token = tokenRaw && tokenRaw.startsWith('"') ? tokenRaw.slice(1, -1) : tokenRaw;
      await fetch(`/api/notifications/${id}/read`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` }
      });
      setNotifications(notifications.map(n => n.id === id ? { ...n, is_read: true } : n));
    } catch (err) {
      console.error('Error marking as read', err);
    }
  };

  useEffect(() => {
    fetchTasks();
  }, []);

  // The manager reopened a missed shift: evidence is accepted until this passes.
  const isReopened = (task: any) =>
    !!task.evidence_reopened_until && new Date(task.evidence_reopened_until).getTime() > Date.now();

  const getDisplayStatus = (task: any) => {
    const status = normalizeTaskStatus(task.status);
    if (status === 'missed_shift' && isReopened(task)) return 'work_pending_confirmation';
    if (status === 'approved' && (task.completion_percentage || 0) < 100) {
      return 'in_progress';
    }
    return status;
  };

  /**
   * What kind of work a task is. Disease wins over crop, because a task raised
   * from a disease report also carries a crop_cycle_id and the disease link is
   * the more specific fact. Livestock tasks are not listed on this page - they
   * have their own Livestock Updates screen.
   */
  const getTaskType = (task: any) => {
    if (task.disease_report_id || task.disease_report) return 'Disease';
    if (task.crop_cycle_id) return 'Crop';
    return 'General';
  };

  const visibleTasks = tasks.filter((task) => {
    if (filterTask) {
      const haystack = `${task.title || ''} ${task.description || ''} ${task.crop_name || ''}`.toLowerCase();
      if (!haystack.includes(filterTask.toLowerCase())) return false;
    }
    if (filterType !== 'All' && getTaskType(task) !== filterType) return false;
    if (filterStatus !== 'All' && getDisplayStatus(task) !== filterStatus) return false;

    // Every task belonging to the chosen day, not only submitted ones - a
    // missed shift never gets submitted, and its due date is what places it.
    if (filterDate) {
      const days = [task.completed_at, task.shift_end_time, task.due_date]
        .filter(Boolean)
        .map((value: string) => new Date(value).toLocaleDateString('en-CA'));
      if (days.length > 0 && !days.includes(filterDate)) return false;
    }
    return true;
  });

  // Built from the tasks actually assigned, so the dropdown never offers a
  // status that would return an empty table.
  const availableStatuses = Array.from(new Set(tasks.map((task) => getDisplayStatus(task)))).sort();

  const updateTaskStatus = async (taskId: string, status: string, cropCycleId?: string) => {
    try {
      const tokenRaw = localStorage.getItem('token');
      const token = tokenRaw && tokenRaw.startsWith('"') ? tokenRaw.slice(1, -1) : tokenRaw;

      if (status === 'in_progress') {
        const res = await fetch(`/api/tasks/${taskId}/start`, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`
          }
        });

        if (res.ok) {
          fetchTasks();
          notifySuccess('Task started successfully.');
        } else {
          notifyError('Failed to start task');
        }
        return;
      }

      if (status === 'done' || status === 'update') {
        navigate(`/dashboard/farmer-worker/tasks/${taskId}/activity`, { state: { isFinal: status === 'done' } });
        return;
      }

      notifyError('Unsupported task action');
    } catch (err) {
      console.error('Update status error:', err);
      notifyError('Error updating task');
    }
  };

  const handleCropSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const tokenRaw = localStorage.getItem('token');
      const token = tokenRaw && tokenRaw.startsWith('"') ? tokenRaw.slice(1, -1) : tokenRaw;
      
      const res = await fetch('/api/crop-observations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          cropCycleId: selectedCropCycleId,
          ...cropFormData
        })
      });

      if (res.ok) {
        setShowCropModal(false);
        setCropFormData({ growthStage: '', healthScore: '', moistureScore: '', pestRisk: '', notes: '' });
        notifySuccess('Crop observation submitted successfully!');
        fetchTasks();
      } else {
        const errorData = await res.json();
        notifyError(errorData.error || 'Failed to submit crop observation');
      }
    } catch (err) {
      console.error('Submit crop error:', err);
      notifyError('Error submitting observation');
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <SectionHeading eyebrow={t("My Tasks")} title={t("Assigned Tasks")} description={t("View and update your daily farm operations.")} tone="light" />



      <Card title={t("Task List")} subtitle={t("Manage your ongoing tasks")}>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <input
            type="text"
            placeholder={t("Search Task")}
            value={filterTask}
            onChange={(e) => setFilterTask(e.target.value)}
            className="rounded-lg border border-white/10 bg-slate-900 px-3 py-1.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
          />
          <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="rounded-lg border border-white/10 bg-slate-900 px-3 py-1.5 text-sm text-white focus:border-emerald-500 focus:outline-none">
            <option value="All">{t("All Task Types")}</option>
            <option value="Crop">{t("Crop")}</option>
            <option value="Disease">{t("Disease")}</option>
            <option value="General">{t("General")}</option>
          </select>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="rounded-lg border border-white/10 bg-slate-900 px-3 py-1.5 text-sm capitalize text-white focus:border-emerald-500 focus:outline-none">
            <option value="All">{t("All Statuses")}</option>
            {availableStatuses.map((status) => (
              <option key={status} value={status}>{String(status).replace(/_/g, ' ')}</option>
            ))}
          </select>
          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            title={t("Due date")}
            className="rounded-lg border border-white/10 bg-slate-900 px-3 py-1.5 text-sm text-white [color-scheme:dark] focus:border-emerald-500 focus:outline-none"
          />
          {(filterTask || filterType !== 'All' || filterStatus !== 'All' || filterDate) && (
            <button
              type="button"
              onClick={() => { setFilterTask(''); setFilterType('All'); setFilterStatus('All'); setFilterDate(''); }}
              className="rounded-lg px-2 text-sm font-semibold text-slate-400 transition hover:text-white"
            >
              {t("Clear filters")}
            </button>
          )}
          <span className="ml-auto text-xs text-slate-400">
            {visibleTasks.length} / {tasks.length} {t("tasks")}
          </span>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-white/10 shadow-xl mt-4">
          <table className="min-w-full text-left text-sm text-slate-300">
            <thead className="bg-slate-900/90 text-white font-semibold">
              <tr>
                <th className="px-6 py-4">{t("Task Name")}</th>
                <th className="px-6 py-4">{t("Crop")}</th>
                <th className="px-6 py-4">{t("Priority")}</th>
                <th className="px-6 py-4">{t("Due Date")}</th>
                <th className="px-6 py-4">{t("Status")}</th>
                <th className="px-6 py-4 text-right">{t("Actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 bg-slate-950/60">
              {loading ? (
                <tr><td colSpan={6} className="px-6 py-4 text-center">{t("Loading tasks...")}</td></tr>
              ) : visibleTasks.length === 0 ? (
                <tr><td colSpan={6} className="px-6 py-4 text-center">
                  {tasks.length === 0 ? t("No tasks assigned.") : t("No tasks match these filters.")}
                </td></tr>
              ) : (
                visibleTasks.map(task => (
                  <tr key={task.id} className="hover:bg-white/5 transition-colors">
                    <td className="px-6 py-4 font-bold text-white">
                      {t(task.title)}
                      {task.description && <p className="text-xs text-slate-400 font-normal mt-1">{task.description}</p>}
                      {task.disease_report && <DiseaseReportPanel report={task.disease_report} attachmentUrl={task.attachment_url} attachmentName={task.attachment_name} />}
                      {!task.disease_report && task.attachment_url && (
                        <a
                          href={task.attachment_url.startsWith('http') ? task.attachment_url : `http://localhost:5000${task.attachment_url}`}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                        >
                          {task.attachment_name || t('Open attached report')}
                        </a>
                      )}
                      <div className="mt-2 flex items-center gap-2">
                        <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-500" style={{ width: `${task.completion_percentage || 0}%` }} />
                        </div>
                        <span className="text-xs text-slate-400">{task.completion_percentage || 0}%</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">{task.crop_name || t('N/A')}</td>
                    <td className="px-6 py-4 capitalize">{t(task.priority)}</td>
                    <td className="px-6 py-4">{task.due_date ? new Date(task.due_date).toLocaleDateString() : t('N/A')}</td>
                    <td className="px-6 py-4">
                      <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border ${taskStatusClass(getDisplayStatus(task))}`}>
                        {t(taskStatusLabel(getDisplayStatus(task)))}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right space-x-2 whitespace-nowrap">
                      {getDisplayStatus(task) === 'pending' && (
                        <Button variant="ghost" onClick={() => updateTaskStatus(task.id, 'in_progress')} className="!p-2 text-blue-400 hover:text-blue-300" title="Start Task">
                          <FiClock className="mr-1 inline" /> {t("Start Work")}
                        </Button>
                      )}
                      {/* The shift is over but the grace window is not: the only
                          thing left to send is the finished work, so Complete is
                          offered on its own. */}
                      {getDisplayStatus(task) === 'work_pending_confirmation' && (
                        <Button
                          variant="ghost"
                          onClick={() => updateTaskStatus(task.id, 'done')}
                          className="!p-2 text-amber-300 hover:text-amber-200"
                          title={isReopened(task)
                            ? `Reopened by manager - upload before ${new Date(task.evidence_reopened_until).toLocaleString()}`
                            : 'Upload evidence before the grace period ends'}
                        >
                          <FiCheckCircle className="mr-1 inline" /> {t("Upload evidence")}
                        </Button>
                      )}
                      {getDisplayStatus(task) === 'missed_shift' && (
                        <span className="text-xs text-slate-500">{t('Shift closed without evidence')}</span>
                      )}
                      {(getDisplayStatus(task) === 'in_progress' || (getDisplayStatus(task) === 'approved' && (task.completion_percentage || 0) < 100)) && (
                        <>
                          <Button variant="ghost" onClick={() => updateTaskStatus(task.id, 'update')} className="!p-2 text-blue-400 hover:text-blue-300" title="Update Progress">
                            <FiCheckCircle className="mr-1 inline" /> {t("Update")}
                          </Button>
                          <Button variant="ghost" onClick={() => updateTaskStatus(task.id, 'done')} className="!p-2 text-emerald-400 hover:text-emerald-300" title="Mark Complete">
                            <FiCheckCircle className="mr-1 inline" /> {t("Complete")}
                          </Button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Crop Observation Modal */}
      {showCropModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-white/10 rounded-3xl p-6 w-full max-w-lg shadow-2xl overflow-y-auto max-h-[90vh]">
            <h3 className="text-2xl font-bold text-white mb-6">{t("Task Completed! Update Crop Status?")}</h3>
            <p className="text-slate-300 mb-4 text-sm">{t("Since this task is related to a crop, you can log an observation now.")}</p>
            <form onSubmit={handleCropSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">{t("Growth Stage")}</label>
                <input
                  type="text"
                  value={cropFormData.growthStage}
                  onChange={e => setCropFormData({...cropFormData, growthStage: e.target.value})}
                  className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-2 text-white focus:border-emerald-500 focus:outline-none"
                  placeholder="e.g. Vegetative, Flowering"
                />
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">{t("Health (1-10)")}</label>
                  <input
                    type="number"
                    min="1" max="10"
                    value={cropFormData.healthScore}
                    onChange={e => setCropFormData({...cropFormData, healthScore: e.target.value})}
                    className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-2 text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">{t("Moisture (1-10)")}</label>
                  <input
                    type="number"
                    min="1" max="10"
                    value={cropFormData.moistureScore}
                    onChange={e => setCropFormData({...cropFormData, moistureScore: e.target.value})}
                    className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-2 text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">{t("Pest Risk (1-10)")}</label>
                  <input
                    type="number"
                    min="1" max="10"
                    value={cropFormData.pestRisk}
                    onChange={e => setCropFormData({...cropFormData, pestRisk: e.target.value})}
                    className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-2 text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">{t("Notes")}</label>
                <textarea
                  rows={3}
                  value={cropFormData.notes}
                  onChange={e => setCropFormData({...cropFormData, notes: e.target.value})}
                  className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-2 text-white focus:border-emerald-500 focus:outline-none"
                  placeholder={t("Any signs of disease, pests, or issues?")}
                />
              </div>

              <div className="flex justify-end gap-3 mt-8 pt-4 border-t border-white/10">
                <Button variant="ghost" type="button" onClick={() => {
                  setShowCropModal(false);
                  fetchTasks(); // refresh to show as completed
                }}>{t("Skip")}</Button>
                <Button type="submit">{t("Save Observation")}</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
