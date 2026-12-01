import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Building2, CheckCircle2, GraduationCap } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { invokeAdminFunction } from '@/services/studentService';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';

const INITIAL_STATE = {
  university_name: '',
  university_code: '',
  university_type: 'university',
  university_email: '',
  university_phone: '',
  university_address: '',
  admin_name: '',
  admin_email: '',
  admin_password: '',
};

export function RegisterUniversityPage() {
  const { signIn } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState(INITIAL_STATE);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await invokeAdminFunction({
        action: 'register_university',
        ...form,
        university_code: form.university_code.trim().toUpperCase(),
      });
      setCreated(res);
      toast.success(`University ${res.university?.code || form.university_code} registered! Signing you in...`);
      await signIn(form.admin_email.trim().toLowerCase(), form.admin_password);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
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
            <ArrowLeft className="h-4 w-4" /> Back to Sign In
          </Link>
          <div className="flex items-center gap-2 text-xs font-bold text-blue-900 dark:text-blue-400">
            <GraduationCap className="h-5 w-5" />
            CampusCore Multi-University Cloud
          </div>
        </div>

        {created ? (
          <div className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm dark:border-emerald-900 dark:bg-slate-900">
            <CheckCircle2 className="mx-auto mb-3 h-12 w-12 text-emerald-600" />
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              University Workspace Provisioned
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              <strong>{created.university?.name}</strong> ({created.university?.code}) is live with isolated database tenancy, default academic year, grading scale, and admin account.
            </p>
            <Link
              to="/login"
              className="mt-6 inline-block rounded-lg bg-blue-900 px-5 py-2.5 text-xs font-semibold text-white"
            >
              Sign In as University Admin
            </Link>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-900 text-white dark:bg-blue-600">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                  Register Your University / College
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Launch a dedicated, isolated CampusCore ERP workspace for your institution in seconds.
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="University / Institution Name" required>
                  <Input
                    required
                    placeholder="e.g. Horizon State University"
                    value={form.university_name}
                    onChange={(e) => setForm({ ...form, university_name: e.target.value })}
                  />
                </FormField>
                <FormField label="Short Code" required>
                  <Input
                    required
                    placeholder="e.g. HSU"
                    value={form.university_code}
                    onChange={(e) => setForm({ ...form, university_code: e.target.value.toUpperCase() })}
                  />
                </FormField>
                <FormField label="Institution Type" required>
                  <Select
                    value={form.university_type}
                    onChange={(e) => setForm({ ...form, university_type: e.target.value })}
                  >
                    <option value="university">University</option>
                    <option value="autonomous_college">Autonomous College</option>
                    <option value="institute">Technical Institute</option>
                    <option value="polytechnic">Polytechnic</option>
                  </Select>
                </FormField>
                <FormField label="Official Institution Email" required>
                  <Input
                    type="email"
                    required
                    placeholder="registrar@hsu.edu"
                    value={form.university_email}
                    onChange={(e) => setForm({ ...form, university_email: e.target.value })}
                  />
                </FormField>
                <FormField label="Phone Number">
                  <Input
                    placeholder="+91-79-26500100"
                    value={form.university_phone}
                    onChange={(e) => setForm({ ...form, university_phone: e.target.value })}
                  />
                </FormField>
                <FormField label="Campus Address">
                  <Textarea
                    rows={1}
                    placeholder="City, State"
                    value={form.university_address}
                    onChange={(e) => setForm({ ...form, university_address: e.target.value })}
                  />
                </FormField>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Primary University Administrator Account
                </p>
                <div className="grid gap-4 sm:grid-cols-3">
                  <FormField label="Admin Full Name" required>
                    <Input
                      required
                      placeholder="Dr. Rajesh Patel"
                      value={form.admin_name}
                      onChange={(e) => setForm({ ...form, admin_name: e.target.value })}
                    />
                  </FormField>
                  <FormField label="Admin Login Email" required>
                    <Input
                      type="email"
                      required
                      placeholder="admin@hsu.edu"
                      value={form.admin_email}
                      onChange={(e) => setForm({ ...form, admin_email: e.target.value })}
                    />
                  </FormField>
                  <FormField label="Password (min 8 chars)" required>
                    <Input
                      type="password"
                      required
                      minLength={8}
                      placeholder="Strong password"
                      value={form.admin_password}
                      onChange={(e) => setForm({ ...form, admin_password: e.target.value })}
                    />
                  </FormField>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-blue-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
              >
                {submitting ? 'Provisioning University Workspace...' : 'Create University ERP Workspace'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
