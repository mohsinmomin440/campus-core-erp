import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, CheckCircle2, GraduationCap } from 'lucide-react';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { admissionPublicSchema } from '@/validations/academicSchemas';
import { listAcademicYears, listCourses, listDepartments } from '@/services/academicService';
import { submitPublicAdmission } from '@/services/admissionService';
import { uploadToBucket } from '@/services/storageService';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { FileUpload } from '@/components/forms/FileUpload';
import { STORAGE_BUCKETS } from '@/utils/constants';

export function PublicAdmissionPage() {
  const { universities, settings } = useSettings();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const [departments, setDepartments] = useState([]);
  const [courses, setCourses] = useState([]);
  const [years, setYears] = useState([]);
  const [marksheetFile, setMarksheetFile] = useState(null);
  const [submittedApp, setSubmittedApp] = useState(null);

  const {
    register,
    watch,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(admissionPublicSchema),
    defaultValues: { gender: 'male', university_id: '' },
  });

  const selectedUniversityId = watch('university_id');
  const selectedDept = watch('department_id');

  const activeUni = useMemo(
    () => universities.find((u) => u.id === selectedUniversityId) || universities[0] || null,
    [selectedUniversityId, universities]
  );

  useEffect(() => {
    if (universities.length === 0) return;
    const slugParam = (searchParams.get('u') || '').trim().toLowerCase();
    const matched = slugParam
      ? universities.find(
          (u) => u.slug?.toLowerCase() === slugParam || u.code?.toLowerCase() === slugParam
        )
      : null;

    if (matched && matched.id !== selectedUniversityId) {
      setValue('university_id', matched.id);
    } else if (!selectedUniversityId) {
      setValue('university_id', universities[0].id);
    }
  }, [searchParams, selectedUniversityId, setValue, universities]);

  useEffect(() => {
    if (!selectedUniversityId) {
      setDepartments([]);
      setCourses([]);
      setYears([]);
      return;
    }
    let active = true;
    setValue('department_id', '');
    setValue('course_id', '');
    setValue('academic_year_id', '');

    Promise.all([
      listDepartments({ universityId: selectedUniversityId }),
      listCourses({ universityId: selectedUniversityId }),
      listAcademicYears({ universityId: selectedUniversityId }),
    ]).then(([d, c, y]) => {
      if (!active) return;
      setDepartments(d);
      setCourses(c);
      setYears(y);
      const currYear = y.find((yr) => yr.is_current) || y[0];
      if (currYear) setValue('academic_year_id', currYear.id);
    }).catch((err) => {
      if (!active) return;
      toast.error(err?.message || 'Unable to load admission options.');
    });
    return () => {
      active = false;
    };
  }, [selectedUniversityId, setValue, toast]);

  const onSubmit = async (values) => {
    try {
      const docs = [];
      if (marksheetFile) {
        const path = await uploadToBucket({
          bucket: STORAGE_BUCKETS.ADMISSION_DOCUMENTS,
          folder: 'public-applicants',
          universityId: values.university_id,
          file: marksheetFile,
        });
        docs.push({
          document_type: 'marksheet_12',
          document_name: marksheetFile.name,
          file_path: path,
          mime_type: marksheetFile.type,
          file_size_bytes: marksheetFile.size,
        });
      }
      const created = await submitPublicAdmission(values, docs);
      setSubmittedApp(created);
      toast.success(`Application ${created.application_no} submitted successfully!`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Portal Sign In
          </Link>
          <div className="flex items-center gap-2 text-xs font-bold text-blue-900 dark:text-blue-400">
            <GraduationCap className="h-5 w-5" />
            {activeUni?.name || settings?.college_name || 'CampusCore ERP'}
          </div>
        </div>

        {submittedApp ? (
          <div className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm dark:border-emerald-900 dark:bg-slate-900">
            <CheckCircle2 className="mx-auto mb-3 h-12 w-12 text-emerald-600" />
            <h1 className="text-xl font-bold">Admission Application Submitted</h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Your application reference number is{' '}
              <strong className="text-blue-900 dark:text-blue-400">{submittedApp.application_no}</strong>.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              The Admissions Office will verify your documents and update you upon approval.
            </p>
            <Link
              to="/login"
              className="mt-6 inline-block rounded-lg bg-blue-900 px-5 py-2.5 text-xs font-semibold text-white"
            >
              Return to Sign In
            </Link>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Online Admission Application Form
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Apply for admission to {activeUni?.name || settings?.college_name || 'your chosen university'}. All submitted data is validated and stored securely.
            </p>

            <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-5">
              <FormField label="University / Institution" required error={errors.university_id?.message}>
                <Select {...register('university_id')}>
                  <option value="">Select university...</option>
                  {universities.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.code} — {u.name}
                    </option>
                  ))}
                </Select>
              </FormField>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Full Name" required error={errors.full_name?.message}>
                  <Input {...register('full_name')} />
                </FormField>
                <FormField label="Email Address" required error={errors.email?.message}>
                  <Input type="email" {...register('email')} />
                </FormField>
                <FormField label="Phone Number" required error={errors.phone?.message}>
                  <Input {...register('phone')} />
                </FormField>
                <FormField label="Date of Birth" required error={errors.date_of_birth?.message}>
                  <Input type="date" {...register('date_of_birth')} />
                </FormField>
                <FormField label="Gender" required error={errors.gender?.message}>
                  <Select {...register('gender')}>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </Select>
                </FormField>
                <FormField label="Academic Year" required error={errors.academic_year_id?.message}>
                  <Select {...register('academic_year_id')}>
                    <option value="">Select year...</option>
                    {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
                  </Select>
                </FormField>
                <FormField label="Department" required error={errors.department_id?.message}>
                  <Select {...register('department_id')}>
                    <option value="">Select department...</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </Select>
                </FormField>
                <FormField label="Course Applying For" required error={errors.course_id?.message}>
                  <Select {...register('course_id')}>
                    <option value="">Select course...</option>
                    {courses
                      .filter((c) => !selectedDept || c.department_id === selectedDept)
                      .map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
                  </Select>
                </FormField>
                <FormField label="Previous Qualification" required error={errors.previous_qualification?.message}>
                  <Input placeholder="e.g. 12th Science / HSC" {...register('previous_qualification')} />
                </FormField>
                <FormField label="Previous Percentage (%)" required error={errors.previous_percentage?.message}>
                  <Input type="number" step="0.01" {...register('previous_percentage')} />
                </FormField>
                <FormField label="Parent / Guardian Name" required error={errors.guardian_name?.message}>
                  <Input {...register('guardian_name')} />
                </FormField>
                <FormField label="Parent / Guardian Phone" required error={errors.guardian_phone?.message}>
                  <Input {...register('guardian_phone')} />
                </FormField>
              </div>

              <FormField label="Residential Address" required error={errors.address?.message}>
                <Textarea rows={2} {...register('address')} />
              </FormField>

              <FileUpload
                label="Upload Marksheet / Qualifying Document (PDF/JPG/PNG)"
                value={marksheetFile}
                onChange={setMarksheetFile}
              />

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full rounded-lg bg-blue-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
              >
                {isSubmitting ? 'Submitting Application...' : 'Submit Admission Application'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
