import React, { useState, useEffect } from 'react';
import { Card } from '../ui/Card';
import { createFeedLog, getFeedLogs, getTodayFeedSummary, type FeedLog, type FeedLogSummary } from '../../api/livestock';

interface FeedRequirement {
  id: string;
  animalType: string;
  breedOrVariety: string;
  feedType: string;
  dailyFeedAmount: string;
  dailyWaterRequirement: string;
  unit: string;
  isDefault: boolean;
}

interface FeedSchedule {
  id: string;
  livestockId: string;
  animalTag?: string;
  feedType: string;
  feedAmount: string;
  waterRequirement: string;
  scheduledTime: string;
  status: string;
}

interface Animal {
  id: string;
  tag_code: string;
  animal_type: string;
}

function getStoredUserRole() {
  const stored = localStorage.getItem('user');
  if (!stored) return '';
  try {
    const parsed = JSON.parse(stored);
    return String(parsed?.role || '').trim().toLowerCase();
  } catch {
    return '';
  }
}

export function FeedManagement() {
  const [requirements, setRequirements] = useState<FeedRequirement[]>([]);
  const [schedules, setSchedules] = useState<FeedSchedule[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [feedLogs, setFeedLogs] = useState<FeedLog[]>([]);
  const [dailySummary, setDailySummary] = useState<FeedLogSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [userRole, setUserRole] = useState('');
  const isManager = ['farm_manager', 'super_admin'].includes(userRole);

  // Form states
  const [showReqForm, setShowReqForm] = useState(false);
  const [reqForm, setReqForm] = useState<Partial<FeedRequirement>>({});
  
  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [scheduleForm, setScheduleForm] = useState<Partial<FeedSchedule>>({
    status: 'Planned'
  });

  const [showLogForm, setShowLogForm] = useState(false);
  const [logForm, setLogForm] = useState({
    livestockId: '',
    feedType: 'Manual feeding',
    feedRequired: '',
    feedGiven: '',
    waterRequired: '',
    waterGiven: '',
    scheduledTime: '',
    notes: '',
    appetite: '',
    healthObservation: '',
    status: 'Completed',
  });

  const fetchData = async () => {
    try {
      const token = localStorage.getItem('token');
      const headers = { 'Authorization': `Bearer ${token}` };
      const role = getStoredUserRole();
      setUserRole(role);
      const [reqRes, schedRes, animRes] = await Promise.all([
        fetch('/api/livestock/feed-requirements', { headers }),
        fetch('/api/livestock/feed-schedules', { headers }),
        fetch('/api/livestock', { headers })
      ]);

      if (reqRes.ok) setRequirements(await reqRes.json());
      if (schedRes.ok) setSchedules(await schedRes.json());
      if (animRes.ok) setAnimals(await animRes.json());

      if (['farm_manager', 'super_admin'].includes(role)) {
        const [logRes, summaryRes] = await Promise.all([
          getFeedLogs(),
          getTodayFeedSummary(),
        ]);
        setFeedLogs(logRes);
        setDailySummary(summaryRes);
      }
    } catch (error) {
      console.error('Failed to fetch feed data:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleSaveRequirement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem('token');
      const url = reqForm.id 
        ? `/api/livestock/feed-requirements/${reqForm.id}`
        : '/api/livestock/feed-requirements';
      
      const res = await fetch(url, {
        method: reqForm.id ? 'PUT' : 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(reqForm)
      });
      
      if (res.ok) {
        setShowReqForm(false);
        setReqForm({});
        fetchData();
      }
    } catch (err) {
      console.error('Failed to save requirement', err);
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/livestock/feed-schedules', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(scheduleForm)
      });
      
      if (res.ok) {
        setShowScheduleForm(false);
        setScheduleForm({ status: 'Planned' });
        fetchData();
      }
    } catch (err) {
      console.error('Failed to save schedule', err);
    }
  };

  const updateScheduleStatus = async (id: string, status: string) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/livestock/feed-schedules/${id}/status`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ status })
      });
      
      if (res.ok) fetchData();
    } catch (err) {
      console.error('Failed to update status', err);
    }
  };

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        livestockId: logForm.livestockId,
        feedType: logForm.feedType || 'Manual feeding',
        feedRequired: logForm.feedRequired || '0',
        feedGiven: Number(logForm.feedGiven || 0),
        waterRequired: logForm.waterRequired || '0',
        waterGiven: Number(logForm.waterGiven || 0),
        scheduledTime: logForm.scheduledTime || new Date().toTimeString().slice(0, 5),
        notes: logForm.notes,
        appetite: logForm.appetite,
        healthObservation: logForm.healthObservation,
        status: logForm.status || 'Completed',
      };

      await createFeedLog(payload);
      setShowLogForm(false);
      setLogForm({
        livestockId: '',
        feedType: 'Manual feeding',
        feedRequired: '',
        feedGiven: '',
        waterRequired: '',
        waterGiven: '',
        scheduledTime: '',
        notes: '',
        appetite: '',
        healthObservation: '',
        status: 'Completed',
      });
      fetchData();
    } catch (error) {
      console.error('Failed to save feed log:', error);
    }
  };

  if (loading) return <div className="py-8 text-center text-slate-500">Loading feed data...</div>;

  return (
    <div className="space-y-8">
      {/* Feed Requirements */}
      <div>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-800">Feeding Requirements</h2>
          <button 
            onClick={() => { setReqForm({}); setShowReqForm(true); }}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700"
          >
            Add Requirement
          </button>
        </div>
        
        {showReqForm && (
          <Card className="mb-6 p-4">
            <h3 className="mb-4 font-semibold">{reqForm.id ? 'Edit' : 'New'} Requirement</h3>
            <form onSubmit={handleSaveRequirement} className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Animal Type</label>
                <input required className="w-full rounded-lg border border-slate-300 px-3 py-2" value={reqForm.animalType || ''} onChange={e => setReqForm({...reqForm, animalType: e.target.value})} placeholder="e.g. Cow, Hen" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Breed / Variety</label>
                <input required className="w-full rounded-lg border border-slate-300 px-3 py-2" value={reqForm.breedOrVariety || ''} onChange={e => setReqForm({...reqForm, breedOrVariety: e.target.value})} placeholder="e.g. Broiler, Layer" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Feed Type</label>
                <input required className="w-full rounded-lg border border-slate-300 px-3 py-2" value={reqForm.feedType || ''} onChange={e => setReqForm({...reqForm, feedType: e.target.value})} placeholder="e.g. Broiler feed" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Daily Feed Amount</label>
                <input required className="w-full rounded-lg border border-slate-300 px-3 py-2" value={reqForm.dailyFeedAmount || ''} onChange={e => setReqForm({...reqForm, dailyFeedAmount: e.target.value})} placeholder="e.g. 35 kg/day" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Daily Water Requirement</label>
                <input required className="w-full rounded-lg border border-slate-300 px-3 py-2" value={reqForm.dailyWaterRequirement || ''} onChange={e => setReqForm({...reqForm, dailyWaterRequirement: e.target.value})} placeholder="e.g. 15 liters/day" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Unit</label>
                <input required className="w-full rounded-lg border border-slate-300 px-3 py-2" value={reqForm.unit || 'kg/day'} onChange={e => setReqForm({...reqForm, unit: e.target.value})} />
              </div>
              <div className="col-span-full flex gap-3">
                <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white">Save</button>
                <button type="button" onClick={() => setShowReqForm(false)} className="rounded-lg bg-slate-100 px-4 py-2 font-semibold text-slate-700">Cancel</button>
              </div>
            </form>
          </Card>
        )}

        <div className="grid gap-4 md:grid-cols-3">
          {requirements.map(req => (
            <Card key={req.id} className="flex flex-col justify-between p-4">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-bold text-slate-800">{req.animalType} - {req.breedOrVariety}</span>
                  {req.isDefault && <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700">Default</span>}
                </div>
                <div className="space-y-1 text-sm text-slate-600">
                  <p><span className="font-medium text-slate-900">Feed:</span> {req.feedType}</p>
                  <p><span className="font-medium text-slate-900">Amount:</span> {req.dailyFeedAmount}</p>
                  <p><span className="font-medium text-slate-900">Water:</span> {req.dailyWaterRequirement}</p>
                </div>
              </div>
              <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3">
                <button onClick={() => { setReqForm(req); setShowReqForm(true); }} className="text-sm font-semibold text-emerald-600 hover:text-emerald-700">Edit</button>
              </div>
            </Card>
          ))}
          {requirements.length === 0 && <p className="text-sm text-slate-500">No feed requirements found.</p>}
        </div>
      </div>

      {isManager && (
        <div>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-bold text-slate-800">Daily Feed Log</h2>
            <button
              onClick={() => setShowLogForm(true)}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700"
            >
              Add Feed Log
            </button>
          </div>

          {dailySummary && (
            <div className="mb-6 grid gap-4 md:grid-cols-4">
              <Card className="p-4">
                <p className="text-sm text-slate-500">Animals fed today</p>
                <p className="mt-2 text-3xl font-black text-slate-900">{dailySummary.animalsFedToday}</p>
              </Card>
              <Card className="p-4">
                <p className="text-sm text-slate-500">Feed given</p>
                <p className="mt-2 text-3xl font-black text-slate-900">{dailySummary.totalFeedGiven.toFixed(1)}</p>
              </Card>
              <Card className="p-4">
                <p className="text-sm text-slate-500">Water given</p>
                <p className="mt-2 text-3xl font-black text-slate-900">{dailySummary.totalWaterGiven.toFixed(1)}</p>
              </Card>
              <Card className="p-4">
                <p className="text-sm text-slate-500">Today completion</p>
                <p className="mt-2 text-3xl font-black text-slate-900">{dailySummary.completionPercentage}%</p>
              </Card>
            </div>
          )}

          {showLogForm && (
            <Card className="mb-6 p-4">
              <h3 className="mb-4 font-semibold">Manual Feed Entry</h3>
              <form onSubmit={handleSaveLog} className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Select Animal</label>
                  <select required className="w-full rounded-lg border border-slate-300 px-3 py-2" value={logForm.livestockId} onChange={e => setLogForm({ ...logForm, livestockId: e.target.value })}>
                    <option value="">Select an animal</option>
                    {animals.map(a => (
                      <option key={a.id} value={a.id}>{a.tag_code} ({a.animal_type})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Feed type</label>
                  <input className="w-full rounded-lg border border-slate-300 px-3 py-2" value={logForm.feedType} onChange={e => setLogForm({ ...logForm, feedType: e.target.value })} placeholder="e.g. Mixed feed" />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Required feed</label>
                  <input type="number" step="0.1" className="w-full rounded-lg border border-slate-300 px-3 py-2" value={logForm.feedRequired} onChange={e => setLogForm({ ...logForm, feedRequired: e.target.value })} placeholder="0" />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Feed given</label>
                  <input type="number" step="0.1" required className="w-full rounded-lg border border-slate-300 px-3 py-2" value={logForm.feedGiven} onChange={e => setLogForm({ ...logForm, feedGiven: e.target.value })} placeholder="0" />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Required water</label>
                  <input type="number" step="0.1" className="w-full rounded-lg border border-slate-300 px-3 py-2" value={logForm.waterRequired} onChange={e => setLogForm({ ...logForm, waterRequired: e.target.value })} placeholder="0" />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Water given</label>
                  <input type="number" step="0.1" required className="w-full rounded-lg border border-slate-300 px-3 py-2" value={logForm.waterGiven} onChange={e => setLogForm({ ...logForm, waterGiven: e.target.value })} placeholder="0" />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Time</label>
                  <input type="time" className="w-full rounded-lg border border-slate-300 px-3 py-2" value={logForm.scheduledTime} onChange={e => setLogForm({ ...logForm, scheduledTime: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Status</label>
                  <select className="w-full rounded-lg border border-slate-300 px-3 py-2" value={logForm.status} onChange={e => setLogForm({ ...logForm, status: e.target.value })}>
                    <option value="Completed">Completed</option>
                    <option value="Partial">Partial</option>
                    <option value="Missed">Missed</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-sm font-medium text-slate-700">Appetite</label>
                  <input className="w-full rounded-lg border border-slate-300 px-3 py-2" value={logForm.appetite} onChange={e => setLogForm({ ...logForm, appetite: e.target.value })} placeholder="Good / Moderate / Poor" />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-sm font-medium text-slate-700">Health observation</label>
                  <input className="w-full rounded-lg border border-slate-300 px-3 py-2" value={logForm.healthObservation} onChange={e => setLogForm({ ...logForm, healthObservation: e.target.value })} placeholder="Healthy / Mild stress / Monitor" />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-sm font-medium text-slate-700">Notes</label>
                  <textarea className="w-full rounded-lg border border-slate-300 px-3 py-2" rows={3} value={logForm.notes} onChange={e => setLogForm({ ...logForm, notes: e.target.value })} placeholder="Any feed remarks or daily note" />
                </div>
                <div className="md:col-span-2 flex gap-3">
                  <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white">Save Feed Log</button>
                  <button type="button" onClick={() => setShowLogForm(false)} className="rounded-lg bg-slate-100 px-4 py-2 font-semibold text-slate-700">Cancel</button>
                </div>
              </form>
            </Card>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Animal</th>
                  <th className="px-4 py-3 font-medium">Time</th>
                  <th className="px-4 py-3 font-medium">Feed</th>
                  <th className="px-4 py-3 font-medium">Water</th>
                  <th className="px-4 py-3 font-medium">Notes</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {feedLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{log.animalTag || 'Unknown'}</td>
                    <td className="px-4 py-3">{log.scheduled_time || log.completion_time?.slice(11, 16) || '—'}</td>
                    <td className="px-4 py-3">{log.feed_given} / {log.feed_required || 0}</td>
                    <td className="px-4 py-3">{log.water_given} / {log.water_required || 0}</td>
                    <td className="px-4 py-3 text-slate-600">{log.notes || '—'}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        log.status === 'Completed' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                      }`}>
                        {log.status || 'Completed'}
                      </span>
                    </td>
                  </tr>
                ))}
                {feedLogs.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No feed log entries for today yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Feeding Schedules */}
      <div>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-800">Feeding Schedules</h2>
          <button 
            onClick={() => { setScheduleForm({ status: 'Planned' }); setShowScheduleForm(true); }}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700"
          >
            Create Schedule
          </button>
        </div>

        {showScheduleForm && (
          <Card className="mb-6 p-4">
            <h3 className="mb-4 font-semibold">New Feeding Schedule</h3>
            <form onSubmit={handleSaveSchedule} className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Select Animal</label>
                <select required className="w-full rounded-lg border border-slate-300 px-3 py-2" value={scheduleForm.livestockId || ''} onChange={e => setScheduleForm({...scheduleForm, livestockId: e.target.value})}>
                  <option value="">Select an animal</option>
                  {animals.map(a => (
                    <option key={a.id} value={a.id}>{a.tag_code} ({a.animal_type})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Scheduled Time</label>
                <input required type="time" className="w-full rounded-lg border border-slate-300 px-3 py-2" value={scheduleForm.scheduledTime || ''} onChange={e => setScheduleForm({...scheduleForm, scheduledTime: e.target.value})} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Feed Type</label>
                <input required className="w-full rounded-lg border border-slate-300 px-3 py-2" value={scheduleForm.feedType || ''} onChange={e => setScheduleForm({...scheduleForm, feedType: e.target.value})} placeholder="e.g. Mixed Grain" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Feed Amount</label>
                <input required className="w-full rounded-lg border border-slate-300 px-3 py-2" value={scheduleForm.feedAmount || ''} onChange={e => setScheduleForm({...scheduleForm, feedAmount: e.target.value})} placeholder="e.g. 5 kg" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Water Requirement</label>
                <input required className="w-full rounded-lg border border-slate-300 px-3 py-2" value={scheduleForm.waterRequirement || ''} onChange={e => setScheduleForm({...scheduleForm, waterRequirement: e.target.value})} placeholder="e.g. 2 liters" />
              </div>
              <div className="col-span-full flex gap-3">
                <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white">Save Schedule</button>
                <button type="button" onClick={() => setShowScheduleForm(false)} className="rounded-lg bg-slate-100 px-4 py-2 font-semibold text-slate-700">Cancel</button>
              </div>
            </form>
          </Card>
        )}

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Animal</th>
                <th className="px-4 py-3 font-medium">Time</th>
                <th className="px-4 py-3 font-medium">Feed & Amount</th>
                <th className="px-4 py-3 font-medium">Water</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {schedules.map(schedule => (
                <tr key={schedule.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">{schedule.animalTag || 'Unknown'}</td>
                  <td className="px-4 py-3">{schedule.scheduledTime}</td>
                  <td className="px-4 py-3">{schedule.feedType} - {schedule.feedAmount}</td>
                  <td className="px-4 py-3">{schedule.waterRequirement}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      schedule.status === 'Completed' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                    }`}>
                      {schedule.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {schedule.status === 'Planned' && (
                      <button 
                        onClick={() => updateScheduleStatus(schedule.id, 'Completed')}
                        className="text-sm font-medium text-emerald-600 hover:text-emerald-700"
                      >
                        Mark Complete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {schedules.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No schedules found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
