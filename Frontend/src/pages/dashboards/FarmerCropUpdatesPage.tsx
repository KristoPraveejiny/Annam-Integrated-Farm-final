import { useState, useEffect, useCallback } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { SectionHeading } from '../../components/ui/SectionHeading';
import { FiCheckCircle, FiUploadCloud, FiSearch, FiLayers, FiDroplet, FiFileText } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import { notifyError, notifySuccess, notifyWarning } from '../../utils/notifications';

const activitiesFallback = ['Irrigation', 'Fertilizer Application', 'Pesticide Application', 'Weeding', 'Pruning', 'Harvesting'];

export default function FarmerCropUpdatesPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('activities');
  const [tasks, setTasks] = useState<any[]>([]);
  const [updatesLoading, setUpdatesLoading] = useState(true);
  const [taskDetails, setTaskDetails] = useState<Record<string, { evidence: any; reviews: any[] }>>({});

  // Crop Stage form states
  const [activeCrops, setActiveCrops] = useState<any[]>([]);

  const [diseaseImagePreview, setDiseaseImagePreview] = useState<string | null>(null);
  const [diseaseImage, setDiseaseImage] = useState<File | null>(null);

  // Disease Form states
  const [fields, setFields] = useState<any[]>([]);
  const [selectedDiseaseField, setSelectedDiseaseField] = useState('');
  const [diseaseCrops, setDiseaseCrops] = useState<any[]>([]);
  const [selectedDiseaseCrop, setSelectedDiseaseCrop] = useState('');
  const [diseaseTitle, setDiseaseTitle] = useState('');
  const [diseaseDescription, setDiseaseDescription] = useState('');
  const [diseaseSeverity, setDiseaseSeverity] = useState('Low');
  const [affectedPlants, setAffectedPlants] = useState('');
  const [pastReports, setPastReports] = useState<any[]>([]);

  /**
   * The three lists the Disease Reporting tab needs. Kept apart from the task
   * fetching below so it can be re-run cheaply when the tab is opened - the task
   * evidence/review fan-out is expensive and irrelevant here.
   *
   * Each response is checked on its own: a failure in one must not blank the
   * others, and it has to be reported rather than swallowed. Silently skipping a
   * failed /api/crops is what makes an empty crop dropdown look like bad data
   * instead of a broken request.
   */
  const loadDiseaseFormData = useCallback(async () => {
    const tokenRaw = localStorage.getItem('token');
    const token = tokenRaw && tokenRaw.startsWith('"') ? tokenRaw.slice(1, -1) : tokenRaw;
    const auth = { headers: { Authorization: `Bearer ${token}` } };

    try {
      const cropsRes = await fetch('/api/crops', auth);
      if (cropsRes.ok) {
        const cropsData = await cropsRes.json();
        // crop_cycles.status is a lowercase Postgres enum ('growing', 'harvested',
        // ...), so comparing against 'Harvested' never matched and nothing was
        // ever filtered out. is_historical marks back-filled past seasons.
        const active = cropsData.filter((c: any) =>
          String(c.status || '').trim().toLowerCase() !== 'harvested' && !c.is_historical
        );
        setActiveCrops(active);
      } else {
        notifyError(t('Could not load crops. Please try again.'));
      }
    } catch (err) {
      console.error('Failed to fetch crops', err);
      notifyError(t('Could not load crops. Please try again.'));
    }

    try {
      const fieldsRes = await fetch('/api/fields/farm/default', auth);
      if (fieldsRes.ok) {
        setFields(await fieldsRes.json());
      } else {
        notifyError(t('Could not load fields. Please try again.'));
      }
    } catch (err) {
      console.error('Failed to fetch fields', err);
      notifyError(t('Could not load fields. Please try again.'));
    }

    try {
      const reportsRes = await fetch('/api/disease-reports', auth);
      if (reportsRes.ok) setPastReports(await reportsRes.json());
    } catch (err) {
      console.error('Failed to fetch disease reports', err);
    }
  }, [t]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const tokenRaw = localStorage.getItem('token');
        const token = tokenRaw && tokenRaw.startsWith('"') ? tokenRaw.slice(1, -1) : tokenRaw;
        
        // Fetch tasks the farmer has already worked on
        const tasksRes = await fetch('/api/tasks/farmer', { headers: { Authorization: `Bearer ${token}` } });
        if (tasksRes.ok) {
          const data = await tasksRes.json();
          const submittedTasks = data.filter((t: any) => {
            const status = String(t.status || '').trim().toLowerCase().replace(/\s+/g, '_');
            return !['assigned', 'accepted', 'todo', 'pending'].includes(status);
          });
          setTasks(submittedTasks);

          const detailEntries = await Promise.all(
            submittedTasks.map(async (task: any) => {
              try {
                const [evidenceRes, reviewsRes] = await Promise.all([
                  fetch(`/api/tasks/${task.id}/evidence`, { headers: { Authorization: `Bearer ${token}` } }),
                  fetch(`/api/tasks/${task.id}/reviews`, { headers: { Authorization: `Bearer ${token}` } }),
                ]);
                const evidence = evidenceRes.ok ? await evidenceRes.json() : null;
                const reviews = reviewsRes.ok ? await reviewsRes.json() : [];
                return [task.id, { evidence, reviews: Array.isArray(reviews) ? reviews : [] }] as const;
              } catch {
                return [task.id, { evidence: null, reviews: [] }] as const;
              }
            })
          );
          setTaskDetails(Object.fromEntries(detailEntries));
        }
        setUpdatesLoading(false);
      } catch (err) {
        console.error('Failed to fetch data', err);
        setUpdatesLoading(false);
      }
    };
    fetchData();
    loadDiseaseFormData();
  }, [loadDiseaseFormData]);

  // Re-run whenever the Disease tab is opened, so a crop the manager added after
  // this page loaded shows up without the farmer having to reload the browser.
  useEffect(() => {
    if (activeTab === 'disease') loadDiseaseFormData();
  }, [activeTab, loadDiseaseFormData]);

  useEffect(() => {
    if (selectedDiseaseField) {
       const filtered = activeCrops.filter(c => c.field_id === selectedDiseaseField);
       setDiseaseCrops(filtered);
       if (filtered.length > 0) setSelectedDiseaseCrop(filtered[0].id);
       else setSelectedDiseaseCrop('');
    } else {
       setDiseaseCrops([]);
       setSelectedDiseaseCrop('');
    }
  }, [selectedDiseaseField, activeCrops]);

  const parseImages = (value: any): any[] => {
    if (!value) return [];
    let parsed = value;
    if (typeof parsed === 'string') {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        return [parsed];
      }
    }
    if (!Array.isArray(parsed)) return [];
    return parsed;
  };

  const imageUrl = (item: any) => (typeof item === 'string' ? item : item?.url || item?.path || '');

  const fmtWhen = (value?: string | null) => {
    if (!value) return 'N/A';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'N/A' : date.toLocaleString();
  };

  const handleDiseaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDiseaseCrop || !selectedDiseaseField) return notifyWarning('Please select a Field and a Crop');
    if (!diseaseTitle || !diseaseDescription) return notifyWarning('Please provide a title and description');

    const tokenRaw = localStorage.getItem('token');
    const token = tokenRaw && tokenRaw.startsWith('"') ? tokenRaw.slice(1, -1) : tokenRaw;

    try {
      const formData = new FormData();
      formData.append('field_id', selectedDiseaseField);
      formData.append('crop_id', selectedDiseaseCrop);
      formData.append('title', diseaseTitle);
      formData.append('description', diseaseDescription);
      formData.append('severity', diseaseSeverity);
      if (affectedPlants) formData.append('affected_plants', affectedPlants);
      
      if (diseaseImage) {
        formData.append('image', diseaseImage);
      }

      const res = await fetch('/api/disease-reports', {
        method: 'POST',
        headers: { 
          Authorization: `Bearer ${token}` 
        },
        body: formData
      });
      if (res.ok) {
         notifySuccess('Disease report submitted successfully! The Farm Manager will review it shortly.');
         setDiseaseTitle('');
         setDiseaseDescription('');
         setAffectedPlants('');
         setDiseaseImagePreview(null);
         setDiseaseImage(null);
         
         const reportRes = await fetch('/api/disease-reports', { headers: { Authorization: `Bearer ${token}` } });
         if (reportRes.ok) setPastReports(await reportRes.json());
      } else {
         notifyError('Failed to submit disease report.');
      }
    } catch(err) {
      notifyError('Error submitting disease report');
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <SectionHeading eyebrow={t("Crop Updates")} title={t("Crop Management")} description={t("Track your task updates and report diseases.")} tone="light" />

      {/* Tabs */}
      <div className="flex space-x-3 border-b border-white/10 pb-4 overflow-x-auto">
        {['activities', 'disease'].map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-5 py-2 rounded-xl text-sm font-semibold capitalize transition-all whitespace-nowrap ${activeTab === tab ? 'bg-emerald-600 text-white shadow-[0_4px_20px_rgba(16,185,129,0.3)]' : 'bg-slate-900/50 text-slate-300 hover:bg-slate-800 border border-white/5'}`}
          >
            {tab === 'disease' ? t('Disease Reporting') : t('My Updates of Task')}
          </button>
        ))}
      </div>

      {activeTab === 'activities' && (
        <Card title={t("My Updates of Task")} subtitle={t("Evidence you submitted and the manager's review notes")}>
          {updatesLoading ? (
            <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-8 text-center text-sm text-white/50">{t("Loading your task updates...")}</div>
          ) : tasks.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-white/10 bg-black/20 p-8 text-center text-sm text-white/50">{t("You have not submitted any task updates yet.")}</div>
          ) : (
            <div className="mt-4 space-y-4">
              {tasks.map(task => {
                const detail = taskDetails[task.id] || { evidence: null, reviews: [] };
                const evidence = detail.evidence;
                const images = parseImages(evidence?.images);
                const managerNotes = detail.reviews.filter((r: any) => String(r.comments || r.reason || '').trim());
                return (
                  <div key={task.id} className="rounded-xl border border-white/10 bg-black/20 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h4 className="text-base font-semibold text-white">{task.title}</h4>
                        <p className="mt-1 text-xs text-white/45">
                          {task.crop_name || task.livestock_name || t('General')} · {t('Submitted')} {fmtWhen(evidence?.created_at || task.submission_time || task.updated_at)}
                        </p>
                      </div>
                      <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                        {String(task.status || '').replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-white/45">{t("My Notes")}</div>
                        <p className="mt-2 text-sm leading-relaxed text-white/70">{evidence?.notes || t('No notes submitted.')}</p>
                        {evidence?.progress_percentage != null && (
                          <p className="mt-2 text-xs text-white/45">{t("Progress reported")}: {evidence.progress_percentage}%</p>
                        )}
                      </div>
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-white/45">{t("Evidence")}</div>
                        {images.length === 0 ? (
                          <p className="mt-2 text-sm text-white/45">{t('No evidence images uploaded.')}</p>
                        ) : (
                          <div className="mt-2 grid grid-cols-3 gap-2">
                            {images.map((item: any, index: number) => (
                              <a
                                key={index}
                                href={imageUrl(item)}
                                target="_blank"
                                rel="noreferrer"
                                className="block overflow-hidden rounded-lg border border-white/10 transition hover:border-emerald-500/40"
                              >
                                <img src={imageUrl(item)} alt={t('Evidence')} className="h-24 w-full object-cover" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 rounded-lg border border-white/10 bg-white/[0.02] p-4">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">{t("Manager Review Notes")}</div>
                      {managerNotes.length === 0 && !evidence?.manager_comment ? (
                        <p className="mt-2 text-sm text-white/45">{t('No review notes from the manager yet.')}</p>
                      ) : (
                        <div className="mt-2 space-y-3">
                          {evidence?.manager_comment ? (
                            <p className="text-sm leading-relaxed text-white/75">{evidence.manager_comment}</p>
                          ) : null}
                          {managerNotes.map((review: any, index: number) => (
                            <div key={review.id || index} className="border-l-2 border-emerald-500/30 pl-3">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-white/45">
                                <span className="font-medium text-white/70">{review.manager_name || t('Manager')}</span>
                                <span>{fmtWhen(review.created_at)}</span>
                              </div>
                              <p className="mt-1 text-sm leading-relaxed text-white/75">{review.comments || review.reason}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {activeTab === 'disease' && (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card title={t("Report Disease")} subtitle={t("Upload leaf images for AI analysis")}>
            <form onSubmit={handleDiseaseSubmit} className="space-y-6 mt-4">
              <div className="grid gap-6 md:grid-cols-2">
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-white/80">{t("Select Field")}</span>
                  <select 
                    className="farm-input w-full appearance-none"
                    value={selectedDiseaseField}
                    onChange={e => setSelectedDiseaseField(e.target.value)}
                  >
                    <option value="">{t("Select a field")}</option>
                    {fields.map(f => (
                      <option key={f.id} value={f.id}>{f.field_name}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-white/80">{t("Select Crop")}</span>
                  <select 
                    className="farm-input w-full appearance-none"
                    value={selectedDiseaseCrop}
                    onChange={e => setSelectedDiseaseCrop(e.target.value)}
                    disabled={!selectedDiseaseField}
                  >
                    <option value="">{t("Select a crop")}</option>
                    {diseaseCrops.map(c => (
                      <option key={c.id} value={c.id}>{c.crop_name}</option>
                    ))}
                  </select>
                  {selectedDiseaseField && diseaseCrops.length === 0 && (
                    <span className="mt-2 block text-xs text-amber-400">
                      {t("No active crops in this field. Ask your farm manager to assign a crop to it.")}
                    </span>
                  )}
                </label>
              </div>
              
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-white/80">{t("Problem Title")}</span>
                <input 
                  type="text" 
                  className="farm-input w-full" 
                  placeholder={t("e.g. Yellowing spots on leaves")} 
                  value={diseaseTitle}
                  onChange={e => setDiseaseTitle(e.target.value)}
                  required
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-white/80">{t("Problem Description")}</span>
                <textarea 
                  className="farm-input w-full min-h-24" 
                  placeholder={t("Provide more details...")} 
                  value={diseaseDescription}
                  onChange={e => setDiseaseDescription(e.target.value)}
                  required
                />
              </label>

              <div className="grid gap-6 md:grid-cols-2">
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-white/80">{t("Severity Level")}</span>
                  <select 
                    className="farm-input w-full appearance-none"
                    value={diseaseSeverity}
                    onChange={e => setDiseaseSeverity(e.target.value)}
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Emergency">Emergency</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-white/80">{t("Affected Plants (Optional)")}</span>
                  <input 
                    type="number" 
                    className="farm-input w-full" 
                    placeholder="e.g. 15" 
                    value={affectedPlants}
                    onChange={e => setAffectedPlants(e.target.value)}
                  />
                </label>
              </div>

              <label className="block cursor-pointer">
                <span className="mb-2 block text-sm font-semibold text-white/80">{t("Upload Images (Max 6)")}</span>
                <div className="grid place-items-center rounded-2xl border-2 border-dashed border-emerald-500/50 bg-emerald-500/10 p-10 text-center hover:bg-emerald-500/20 transition-colors relative overflow-hidden">
                  {diseaseImagePreview ? (
                    <img src={diseaseImagePreview} alt="Leaf Preview" className="max-h-64 object-contain rounded-lg" />
                  ) : (
                    <>
                      <FiUploadCloud className="text-6xl text-emerald-500" />
                      <p className="mt-4 text-lg font-bold text-white">{t("Upload leaf photo")}</p>
                      <p className="mt-2 text-sm text-slate-400">{t("Supported formats: JPG, PNG")}</p>
                      <Button type="button" className="mt-6 pointer-events-none">{t("Choose File")}</Button>
                    </>
                  )}
                  <input 
                    type="file" 
                    accept="image/jpeg, image/png" 
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        setDiseaseImagePreview(URL.createObjectURL(e.target.files[0]));
                        setDiseaseImage(e.target.files[0]);
                      }
                    }}
                  />
                </div>
              </label>

              <Button type="submit" className="w-full">{t("Submit Disease Report")}</Button>
            </form>
          </Card>
          
          <div className="space-y-6">
            <h3 className="text-xl font-bold text-white">{t("Disease Reports History")}</h3>
            <div className="space-y-4 max-h-[800px] overflow-y-auto pr-2">
              {pastReports.length === 0 ? (
                <div className="text-center p-8 bg-white/5 rounded-2xl border border-white/10">
                  <p className="text-slate-400">{t("No past disease reports found.")}</p>
                </div>
              ) : (
                pastReports.map(report => (
                  <div key={report.id} className="bg-slate-900/80 border border-white/10 p-5 rounded-2xl">
                    <div className="flex justify-between items-start mb-2">
                      <h4 className="text-white font-semibold">{report.title}</h4>
                      <span className={`px-2 py-1 rounded text-xs font-semibold
                        ${report.status === 'Submitted' ? 'bg-blue-500/20 text-blue-400' :
                          report.status === 'Under Review' ? 'bg-amber-500/20 text-amber-400' :
                          report.status === 'Treatment Saved' ? 'bg-purple-500/20 text-purple-400' :
                          'bg-emerald-500/20 text-emerald-400'
                        }
                      `}>
                        {report.status}
                      </span>
                    </div>
                    <p className="text-sm text-slate-400 mb-2">{report.crop_name} | {report.field_name}</p>
                    <p className="text-sm text-slate-300 line-clamp-2 mb-3">{report.description}</p>
                    {report.manager_notes && (
                      <div className="bg-emerald-900/30 border border-emerald-500/30 p-3 rounded-lg mb-2">
                        <p className="text-xs text-emerald-400 font-semibold mb-1">Manager Feedback & AI Results:</p>
                        <p className="text-sm text-slate-300 whitespace-pre-line">{report.manager_notes}</p>
                      </div>
                    )}
                    {/* Gated on its own, not on manager_notes: the manager can attach a
                        PDF without typing notes, and that report must still show the link.
                        The path is relative so it works over the LAN too - /uploads is
                        proxied to the Node backend. */}
                    {report.report_pdf_url && (
                      <div className="bg-emerald-900/30 border border-emerald-500/30 p-3 rounded-lg mb-2">
                        <p className="text-xs text-emerald-400 font-semibold mb-1">{t("AI Detection Report")}</p>
                        <a
                          href={report.report_pdf_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-400 hover:underline"
                        >
                          <FiFileText /> {report.report_pdf_name || t("Open AI detection report")}
                        </a>
                      </div>
                    )}
                    <div className="text-xs text-slate-500 text-right">
                      {new Date(report.reported_at).toLocaleDateString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
