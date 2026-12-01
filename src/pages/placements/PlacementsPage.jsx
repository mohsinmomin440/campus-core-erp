import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Briefcase, Building, CheckCircle2, Download, Plus, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { listAcademicYears, listCourses } from '@/services/academicService';
import { getSignedUrl, uploadToBucket } from '@/services/storageService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { FileUpload } from '@/components/forms/FileUpload';
import { DataTable } from '@/components/tables/DataTable';
import { exportToExcel } from '@/lib/excelUtils';
import { FILE_LIMITS, ROLES, STORAGE_BUCKETS } from '@/utils/constants';
import { formatDate, formatDateTime } from '@/utils/formatters';

export function PlacementsPage() {
  const { profile, hasRole, roleEntities } = useAuth();
  const { currentAcademicYear } = useSettings();
  const toast = useToast();

  const canManage = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);
  const isStudent = hasRole([ROLES.STUDENT]);

  const [tab, setTab] = useState('drives');
  const [companies, setCompanies] = useState([]);
  const [drives, setDrives] = useState([]);
  const [applications, setApplications] = useState([]);
  const [internships, setInternships] = useState([]);
  const [courses, setCourses] = useState([]);
  const [years, setYears] = useState([]);
  const [loading, setLoading] = useState(true);

  const [companyOpen, setCompanyOpen] = useState(false);
  const [compForm, setCompForm] = useState({ name: '', industry: '', website: '', hr_name: '', hr_email: '', hr_phone: '', city: '' });

  const [driveOpen, setDriveOpen] = useState(false);
  const [driveForm, setDriveForm] = useState({
    company_id: '',
    academic_year_id: '',
    job_title: '',
    job_type: 'full_time',
    package_ctc: '',
    location: '',
    min_cgpa: 6.0,
    max_backlogs: 0,
    drive_date: '',
    application_deadline: '',
    description: '',
  });

  const [applyTarget, setApplyTarget] = useState(null);
  const [resumeFile, setResumeFile] = useState(null);
  const [coverNote, setCoverNote] = useState('');

  const [internOpen, setInternOpen] = useState(false);
  const [internForm, setInternForm] = useState({ company_name: '', role_title: '', start_date: '', end_date: '', stipend_monthly: 10000 });

  const [interviewTarget, setInterviewTarget] = useState(null);
  const [interviewForm, setInterviewForm] = useState({ status: 'shortlisted', interview_at: '', interview_mode: 'Virtual', interview_notes: '' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, dRes, aRes, iRes, crs, yrs] = await Promise.all([
        supabase.from('companies').select('*').order('name'),
        supabase.from('placement_drives').select('*, company:companies(name, industry)').order('drive_date', { ascending: false }),
        supabase
          .from('job_applications')
          .select('*, drive:placement_drives(job_title, company:companies(name)), student:students(student_code, profile:profiles(full_name))')
          .order('applied_at', { ascending: false }),
        supabase
          .from('internships')
          .select('*, student:students(student_code, profile:profiles(full_name))')
          .order('start_date', { ascending: false }),
        listCourses(),
        listAcademicYears(),
      ]);
      setCompanies(cRes.data || []);
      setDrives(dRes.data || []);
      setApplications(aRes.data || []);
      setInternships(iRes.data || []);
      setCourses(crs);
      setYears(yrs);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveCompany = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('companies').insert(compForm);
    if (error) toast.error(error.message);
    else {
      toast.success('Company registered.');
      setCompanyOpen(false);
      loadAll();
    }
  };

  const handleSaveDrive = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('placement_drives').insert({
      ...driveForm,
      min_cgpa: Number(driveForm.min_cgpa),
      max_backlogs: Number(driveForm.max_backlogs),
      eligible_course_ids: courses.map((c) => c.id),
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Placement drive published.');
      setDriveOpen(false);
      loadAll();
    }
  };

  const handleApplyDrive = async (e) => {
    e.preventDefault();
    if (!applyTarget || !roleEntities.student?.id || !resumeFile) {
      toast.error('Please upload your PDF resume.');
      return;
    }
    try {
      const resumePath = await uploadToBucket({
        bucket: STORAGE_BUCKETS.RESUMES,
        folder: profile.id,
        file: resumeFile,
        allowedTypes: FILE_LIMITS.RESUME_TYPES,
        maxBytes: 5 * 1024 * 1024,
      });

      const { error } = await supabase.from('job_applications').insert({
        drive_id: applyTarget.id,
        student_id: roleEntities.student.id,
        resume_path: resumePath,
        cover_note: coverNote,
        status: 'applied',
      });
      if (error) throw error;
      toast.success('Applied to placement drive!');
      setApplyTarget(null);
      setResumeFile(null);
      setCoverNote('');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleUpdateInterview = async (e) => {
    e.preventDefault();
    if (!interviewTarget) return;
    const { error } = await supabase
      .from('job_applications')
      .update({
        status: interviewForm.status,
        interview_at: interviewForm.interview_at || null,
        interview_mode: interviewForm.interview_mode,
        interview_notes: interviewForm.interview_notes,
      })
      .eq('id', interviewTarget.id);
    if (error) toast.error(error.message);
    else {
      toast.success('Application status & interview updated.');
      setInterviewTarget(null);
      loadAll();
    }
  };

  const handleSaveInternship = async (e) => {
    e.preventDefault();
    if (!roleEntities.student?.id) {
      toast.error('Student profile required to log personal internship.');
      return;
    }
    const { error } = await supabase.from('internships').insert({
      student_id: roleEntities.student.id,
      ...internForm,
      stipend_monthly: Number(internForm.stipend_monthly || 0),
      end_date: internForm.end_date || null,
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Internship recorded.');
      setInternOpen(false);
      loadAll();
    }
  };

  const analyticsChart = useMemo(() => {
    const counts = { applied: 0, shortlisted: 0, interview_scheduled: 0, selected: 0, rejected: 0 };
    applications.forEach((a) => {
      counts[a.status] = (counts[a.status] || 0) + 1;
    });
    return Object.entries(counts).map(([stage, count]) => ({ stage: stage.replace('_', ' '), count }));
  }, [applications]);

  const exportPlacementsExcel = () => {
    exportToExcel({
      sheetName: 'Placements',
      filename: 'campuscore_placements.xlsx',
      columns: [
        { header: 'Student ID', key: 'code', width: 16 },
        { header: 'Name', key: 'name', width: 24 },
        { header: 'Company', key: 'comp', width: 22 },
        { header: 'Role', key: 'role', width: 22 },
        { header: 'Status', key: 'status', width: 16 },
      ],
      rows: applications.map((a) => ({
        code: a.student?.student_code || '',
        name: a.student?.profile?.full_name || '',
        comp: a.drive?.company?.name || '',
        role: a.drive?.job_title || '',
        status: a.status,
      })),
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Placement & Internship Cell"
        description="Company registration, eligibility-filtered placement drives, resume uploads, interview scheduling, internships & analytics."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportPlacementsExcel} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
              <Download className="h-3.5 w-3.5" /> Export Excel
            </button>
            {isStudent && (
              <button type="button" onClick={() => setInternOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
                <Plus className="h-3.5 w-3.5" /> Log Internship
              </button>
            )}
            {canManage && (
              <>
                <button type="button" onClick={() => setCompanyOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
                  <Building className="h-3.5 w-3.5" /> Add Company
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDriveForm({
                      company_id: companies[0]?.id || '',
                      academic_year_id: currentAcademicYear?.id || years[0]?.id || '',
                      job_title: '',
                      job_type: 'full_time',
                      package_ctc: '6 LPA',
                      location: '',
                      min_cgpa: 6.0,
                      max_backlogs: 0,
                      drive_date: '',
                      application_deadline: '',
                      description: '',
                    });
                    setDriveOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
                >
                  <Briefcase className="h-4 w-4" /> Create Drive
                </button>
              </>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        {[
          { id: 'drives', label: `Placement Drives (${drives.length})` },
          { id: 'applications', label: `Applications & Interviews (${applications.length})` },
          { id: 'companies', label: `Companies (${companies.length})` },
          { id: 'internships', label: `Internships (${internships.length})` },
          { id: 'analytics', label: 'Placement Analytics' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
              tab === t.id ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'drives' && (
        <DataTable
          loading={loading}
          data={drives}
          totalCount={drives.length}
          columns={[
            { id: 'comp', header: 'Company & Role', cell: ({ row }) => <div><p className="font-semibold">{row.original.company?.name}</p><p className="text-[11px] text-slate-500">{row.original.job_title} ({row.original.job_type.replace('_', ' ')})</p></div> },
            { accessorKey: 'package_ctc', header: 'CTC / Stipend' },
            { id: 'elig', header: 'Eligibility', cell: ({ row }) => `CGPA >= ${row.original.min_cgpa} • Max Backlogs ${row.original.max_backlogs}` },
            { accessorKey: 'drive_date', header: 'Drive Date', cell: ({ row }) => formatDate(row.original.drive_date) },
            { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
            {
              id: 'apply',
              header: 'Action',
              cell: ({ row }) =>
                isStudent && row.original.status === 'open' ? (
                  <button
                    type="button"
                    onClick={() => setApplyTarget(row.original)}
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3 py-1 text-[11px] font-semibold text-white"
                  >
                    <Upload className="h-3 w-3" /> Apply
                  </button>
                ) : (
                  '—'
                ),
            },
          ]}
        />
      )}

      {tab === 'applications' && (
        <DataTable
          loading={loading}
          data={applications}
          totalCount={applications.length}
          columns={[
            { id: 'stu', header: 'Candidate', cell: ({ row }) => `${row.original.student?.student_code} — ${row.original.student?.profile?.full_name}` },
            { id: 'job', header: 'Company / Role', cell: ({ row }) => `${row.original.drive?.company?.name} — ${row.original.drive?.job_title}` },
            {
              id: 'res',
              header: 'Resume',
              cell: ({ row }) => (
                <button
                  type="button"
                  onClick={async () => {
                    const url = await getSignedUrl(STORAGE_BUCKETS.RESUMES, row.original.resume_path);
                    if (url) window.open(url, '_blank', 'noopener,noreferrer');
                  }}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Open PDF
                </button>
              ),
            },
            { accessorKey: 'interview_at', header: 'Interview', cell: ({ row }) => formatDateTime(row.original.interview_at) },
            { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
            ...(canManage
              ? [
                  {
                    id: 'act',
                    header: 'Update',
                    cell: ({ row }) => (
                      <button
                        type="button"
                        onClick={() => {
                          setInterviewTarget(row.original);
                          setInterviewForm({
                            status: row.original.status,
                            interview_at: row.original.interview_at ? row.original.interview_at.slice(0, 16) : '',
                            interview_mode: row.original.interview_mode || 'Virtual',
                            interview_notes: row.original.interview_notes || '',
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold dark:border-slate-700"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Schedule / Result
                      </button>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}

      {tab === 'companies' && (
        <DataTable
          loading={loading}
          data={companies}
          totalCount={companies.length}
          columns={[
            { accessorKey: 'name', header: 'Company' },
            { accessorKey: 'industry', header: 'Industry' },
            { accessorKey: 'city', header: 'City' },
            { id: 'hr', header: 'HR Contact', cell: ({ row }) => `${row.original.hr_name} (${row.original.hr_email})` },
          ]}
        />
      )}

      {tab === 'internships' && (
        <DataTable
          loading={loading}
          data={internships}
          totalCount={internships.length}
          columns={[
            { id: 'stu', header: 'Student', cell: ({ row }) => `${row.original.student?.student_code} — ${row.original.student?.profile?.full_name}` },
            { accessorKey: 'company_name', header: 'Company' },
            { accessorKey: 'role_title', header: 'Role' },
            { id: 'dates', header: 'Period', cell: ({ row }) => `${formatDate(row.original.start_date)} – ${formatDate(row.original.end_date)}` },
            { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
          ]}
        />
      )}

      {tab === 'analytics' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-4 text-sm font-semibold">Placement Funnel Overview</h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analyticsChart}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="stage" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#1e3a8a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <Modal open={companyOpen} onClose={() => setCompanyOpen(false)} title="Register Partner Company">
        <form onSubmit={handleSaveCompany} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Company Name" required><Input value={compForm.name} onChange={(e) => setCompForm((f) => ({ ...f, name: e.target.value }))} required /></FormField>
            <FormField label="Industry" required><Input value={compForm.industry} onChange={(e) => setCompForm((f) => ({ ...f, industry: e.target.value }))} required /></FormField>
            <FormField label="HR Name" required><Input value={compForm.hr_name} onChange={(e) => setCompForm((f) => ({ ...f, hr_name: e.target.value }))} required /></FormField>
            <FormField label="HR Email" required><Input type="email" value={compForm.hr_email} onChange={(e) => setCompForm((f) => ({ ...f, hr_email: e.target.value }))} required /></FormField>
            <FormField label="HR Phone"><Input value={compForm.hr_phone} onChange={(e) => setCompForm((f) => ({ ...f, hr_phone: e.target.value }))} /></FormField>
            <FormField label="City"><Input value={compForm.city} onChange={(e) => setCompForm((f) => ({ ...f, city: e.target.value }))} /></FormField>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setCompanyOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button><button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Register</button></div>
        </form>
      </Modal>

      <Modal open={driveOpen} onClose={() => setDriveOpen(false)} title="Create Placement Drive" size="lg">
        <form onSubmit={handleSaveDrive} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Company" required><Select value={driveForm.company_id} onChange={(e) => setDriveForm((f) => ({ ...f, company_id: e.target.value }))}>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></FormField>
            <FormField label="Job Title" required><Input value={driveForm.job_title} onChange={(e) => setDriveForm((f) => ({ ...f, job_title: e.target.value }))} required /></FormField>
            <FormField label="Type"><Select value={driveForm.job_type} onChange={(e) => setDriveForm((f) => ({ ...f, job_type: e.target.value }))}><option value="full_time">Full Time</option><option value="internship">Internship</option><option value="ppo">PPO</option></Select></FormField>
            <FormField label="Package / CTC"><Input value={driveForm.package_ctc} onChange={(e) => setDriveForm((f) => ({ ...f, package_ctc: e.target.value }))} /></FormField>
            <FormField label="Min CGPA"><Input type="number" step="0.1" value={driveForm.min_cgpa} onChange={(e) => setDriveForm((f) => ({ ...f, min_cgpa: e.target.value }))} /></FormField>
            <FormField label="Max Backlogs"><Input type="number" value={driveForm.max_backlogs} onChange={(e) => setDriveForm((f) => ({ ...f, max_backlogs: e.target.value }))} /></FormField>
            <FormField label="Drive Date" required><Input type="date" value={driveForm.drive_date} onChange={(e) => setDriveForm((f) => ({ ...f, drive_date: e.target.value }))} required /></FormField>
            <FormField label="Deadline" required><Input type="datetime-local" value={driveForm.application_deadline} onChange={(e) => setDriveForm((f) => ({ ...f, application_deadline: e.target.value }))} required /></FormField>
          </div>
          <FormField label="Job Description"><Textarea rows={2} value={driveForm.description} onChange={(e) => setDriveForm((f) => ({ ...f, description: e.target.value }))} /></FormField>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setDriveOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button><button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Publish Drive</button></div>
        </form>
      </Modal>

      <Modal open={Boolean(applyTarget)} onClose={() => setApplyTarget(null)} title={`Apply: ${applyTarget?.job_title || ''}`}>
        <form onSubmit={handleApplyDrive} className="space-y-4">
          <FileUpload label="Upload Resume (PDF only)" accept=".pdf" allowedMimeTypes={FILE_LIMITS.RESUME_TYPES} value={resumeFile} onChange={setResumeFile} />
          <FormField label="Cover Note"><Textarea rows={3} value={coverNote} onChange={(e) => setCoverNote(e.target.value)} /></FormField>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setApplyTarget(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button><button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Submit Application</button></div>
        </form>
      </Modal>

      <Modal open={Boolean(interviewTarget)} onClose={() => setInterviewTarget(null)} title="Interview & Placement Decision">
        <form onSubmit={handleUpdateInterview} className="space-y-4">
          <FormField label="Stage / Outcome">
            <Select value={interviewForm.status} onChange={(e) => setInterviewForm((f) => ({ ...f, status: e.target.value }))}>
              <option value="applied">Applied</option>
              <option value="shortlisted">Shortlisted</option>
              <option value="interview_scheduled">Interview Scheduled</option>
              <option value="selected">Selected / Placed</option>
              <option value="rejected">Rejected</option>
            </Select>
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Interview Date & Time"><Input type="datetime-local" value={interviewForm.interview_at} onChange={(e) => setInterviewForm((f) => ({ ...f, interview_at: e.target.value }))} /></FormField>
            <FormField label="Mode / Venue"><Input value={interviewForm.interview_mode} onChange={(e) => setInterviewForm((f) => ({ ...f, interview_mode: e.target.value }))} /></FormField>
          </div>
          <FormField label="Notes"><Textarea rows={2} value={interviewForm.interview_notes} onChange={(e) => setInterviewForm((f) => ({ ...f, interview_notes: e.target.value }))} /></FormField>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setInterviewTarget(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button><button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Save Update</button></div>
        </form>
      </Modal>

      <Modal open={internOpen} onClose={() => setInternOpen(false)} title="Record Internship">
        <form onSubmit={handleSaveInternship} className="space-y-4">
          <FormField label="Company Name" required><Input value={internForm.company_name} onChange={(e) => setInternForm((f) => ({ ...f, company_name: e.target.value }))} required /></FormField>
          <FormField label="Role Title" required><Input value={internForm.role_title} onChange={(e) => setInternForm((f) => ({ ...f, role_title: e.target.value }))} required /></FormField>
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Start Date" required><Input type="date" value={internForm.start_date} onChange={(e) => setInternForm((f) => ({ ...f, start_date: e.target.value }))} required /></FormField>
            <FormField label="End Date"><Input type="date" value={internForm.end_date} onChange={(e) => setInternForm((f) => ({ ...f, end_date: e.target.value }))} /></FormField>
            <FormField label="Stipend / mo"><Input type="number" value={internForm.stipend_monthly} onChange={(e) => setInternForm((f) => ({ ...f, stipend_monthly: e.target.value }))} /></FormField>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setInternOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button><button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Save</button></div>
        </form>
      </Modal>
    </div>
  );
}
