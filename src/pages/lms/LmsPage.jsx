import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Download, ExternalLink, FileText, Plus, Video } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { listCourses, listSemesters, listSubjects } from '@/services/academicService';
import { getSignedUrl, uploadToBucket } from '@/services/storageService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { FileUpload } from '@/components/forms/FileUpload';
import { DataTable } from '@/components/tables/DataTable';
import { ROLES, STORAGE_BUCKETS } from '@/utils/constants';
import { formatDateTime } from '@/utils/formatters';

export function LmsPage() {
  const { profile, hasRole, roleEntities } = useAuth();
  const toast = useToast();

  const canUpload = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY]);
  const isStudent = hasRole([ROLES.STUDENT]);

  const [tab, setTab] = useState('materials');
  const [materials, setMaterials] = useState([]);
  const [downloads, setDownloads] = useState([]);
  const [courses, setCourses] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [form, setForm] = useState({
    course_id: '',
    semester_id: '',
    subject_id: '',
    title: '',
    description: '',
    material_type: 'pdf',
    external_url: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [matRes, dlRes, crs, sems, subs] = await Promise.all([
        supabase
          .from('study_materials')
          .select('*, subject:subjects(code, name), course:courses(code), semester:semesters(name), faculty:faculty(profile:profiles(full_name))')
          .order('created_at', { ascending: false }),
        supabase
          .from('material_downloads')
          .select('*, material:study_materials(title), student:students(student_code, profile:profiles(full_name))')
          .order('downloaded_at', { ascending: false })
          .limit(100),
        listCourses(),
        listSemesters(),
        listSubjects(),
      ]);
      setMaterials(matRes.data || []);
      setDownloads(dlRes.data || []);
      setCourses(crs);
      setSemesters(sems);
      setSubjects(subs);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleUploadMaterial = async (e) => {
    e.preventDefault();
    try {
      let facultyId = roleEntities.faculty?.id;
      if (!facultyId) {
        const { data: facRow } = await supabase.from('faculty').select('id').limit(1).maybeSingle();
        facultyId = facRow?.id;
      }
      if (!facultyId) {
        toast.error('At least one faculty record is required to own study materials.');
        return;
      }

      let filePath = null;
      if (form.material_type !== 'video_link') {
        if (!file) {
          toast.error('Please select a PDF, PPT, or document file.');
          return;
        }
        filePath = await uploadToBucket({
          bucket: STORAGE_BUCKETS.STUDY_MATERIALS,
          folder: profile.id,
          file,
        });
      }

      const { error } = await supabase.from('study_materials').insert({
        ...form,
        faculty_id: facultyId,
        file_path: filePath,
        external_url: form.material_type === 'video_link' ? form.external_url : null,
      });

      if (error) throw error;
      toast.success('Study material published.');
      setModalOpen(false);
      setFile(null);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleAccessMaterial = async (mat) => {
    try {
      if (isStudent && roleEntities.student?.id) {
        await supabase.from('material_downloads').insert({
          material_id: mat.id,
          student_id: roleEntities.student.id,
          progress_percentage: 100,
        });
      }
      if (mat.material_type === 'video_link' && mat.external_url) {
        window.open(mat.external_url, '_blank', 'noopener,noreferrer');
      } else if (mat.file_path) {
        const url = await getSignedUrl(STORAGE_BUCKETS.STUDY_MATERIALS, mat.file_path);
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
      }
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning Management System (LMS)"
        description="Upload subject-wise PDFs, PPTs, documents, and lecture video links with student learning progress tracking."
        actions={
          canUpload && (
            <button
              type="button"
              onClick={() => {
                setForm({
                  course_id: courses[0]?.id || '',
                  semester_id: semesters[0]?.id || '',
                  subject_id: subjects[0]?.id || '',
                  title: '',
                  description: '',
                  material_type: 'pdf',
                  external_url: '',
                });
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" /> Upload Material
            </button>
          )
        }
      />

      <div className="flex gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        <button type="button" onClick={() => setTab('materials')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'materials' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
          Study Materials ({materials.length})
        </button>
        <button type="button" onClick={() => setTab('history')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'history' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
          Download & Progress Log ({downloads.length})
        </button>
      </div>

      {tab === 'materials' && (
        <DataTable
          loading={loading}
          data={materials}
          totalCount={materials.length}
          columns={[
            {
              id: 'title',
              header: 'Material',
              cell: ({ row }) => (
                <div className="flex items-center gap-2.5">
                  {row.original.material_type === 'video_link' ? (
                    <Video className="h-4 w-4 text-rose-600" />
                  ) : (
                    <FileText className="h-4 w-4 text-blue-700" />
                  )}
                  <div>
                    <p className="font-semibold">{row.original.title}</p>
                    <p className="text-[11px] text-slate-500">{row.original.description}</p>
                  </div>
                </div>
              ),
            },
            { id: 'sub', header: 'Subject', cell: ({ row }) => `${row.original.subject?.code} — ${row.original.subject?.name}` },
            { id: 'crs', header: 'Course / Sem', cell: ({ row }) => `${row.original.course?.code} • ${row.original.semester?.name}` },
            { accessorKey: 'material_type', header: 'Format', cell: ({ row }) => <StatusBadge status="issued" label={row.original.material_type.toUpperCase()} /> },
            { id: 'fac', header: 'Uploaded By', cell: ({ row }) => row.original.faculty?.profile?.full_name || '—' },
            {
              id: 'open',
              header: 'Access',
              cell: ({ row }) => (
                <button
                  type="button"
                  onClick={() => handleAccessMaterial(row.original)}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 dark:bg-blue-950 dark:text-blue-300"
                >
                  {row.original.material_type === 'video_link' ? (
                    <><ExternalLink className="h-3.5 w-3.5" /> Watch</>
                  ) : (
                    <><Download className="h-3.5 w-3.5" /> Open / Download</>
                  )}
                </button>
              ),
            },
          ]}
        />
      )}

      {tab === 'history' && (
        <DataTable
          loading={loading}
          data={downloads}
          totalCount={downloads.length}
          columns={[
            { id: 'mat', header: 'Material', cell: ({ row }) => row.original.material?.title || '—' },
            { id: 'stu', header: 'Student', cell: ({ row }) => `${row.original.student?.student_code || ''} — ${row.original.student?.profile?.full_name || ''}` },
            { accessorKey: 'progress_percentage', header: 'Progress', cell: ({ row }) => `${row.original.progress_percentage}%` },
            { accessorKey: 'downloaded_at', header: 'Accessed At', cell: ({ row }) => formatDateTime(row.original.downloaded_at) },
          ]}
        />
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Upload Study Material">
        <form onSubmit={handleUploadMaterial} className="space-y-4">
          <FormField label="Title" required><Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} required /></FormField>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="Course" required>
              <Select value={form.course_id} onChange={(e) => setForm((f) => ({ ...f, course_id: e.target.value }))}>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </Select>
            </FormField>
            <FormField label="Semester" required>
              <Select value={form.semester_id} onChange={(e) => setForm((f) => ({ ...f, semester_id: e.target.value }))}>
                {semesters.filter((s) => !form.course_id || s.course_id === form.course_id).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
            </FormField>
            <FormField label="Subject" required>
              <Select value={form.subject_id} onChange={(e) => setForm((f) => ({ ...f, subject_id: e.target.value }))}>
                {subjects.filter((s) => !form.course_id || s.course_id === form.course_id).map((s) => (
                  <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                ))}
              </Select>
            </FormField>
          </div>
          <FormField label="Material Format" required>
            <Select value={form.material_type} onChange={(e) => setForm((f) => ({ ...f, material_type: e.target.value }))}>
              <option value="pdf">PDF Document</option>
              <option value="ppt">PowerPoint Presentation (PPT/PPTX)</option>
              <option value="document">Word / Notes Document</option>
              <option value="video_link">Lecture Video Link (YouTube/Drive)</option>
            </Select>
          </FormField>
          {form.material_type === 'video_link' ? (
            <FormField label="Video URL" required>
              <Input type="url" placeholder="https://..." value={form.external_url} onChange={(e) => setForm((f) => ({ ...f, external_url: e.target.value }))} required />
            </FormField>
          ) : (
            <FileUpload label="Select File (PDF / PPT / DOC)" accept=".pdf,.ppt,.pptx,.doc,.docx" value={file} onChange={setFile} />
          )}
          <FormField label="Description">
            <Textarea rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">
              <BookOpen className="h-3.5 w-3.5" /> Publish Material
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
