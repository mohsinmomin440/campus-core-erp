import { useCallback, useEffect, useState } from 'react';
import { Plus, Save, Settings, Shield, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { PageHeader } from '@/components/common/PageHeader';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { ROLES } from '@/utils/constants';

export function SettingsPage() {
  const { hasRole } = useAuth();
  const { settings, academicYears, gradingScales, refreshSettings } = useSettings();
  const { theme, setTheme } = useTheme();
  const toast = useToast();

  const isSuperAdmin = hasRole([ROLES.SUPER_ADMIN]);

  const [form, setForm] = useState({
    college_name: '',
    college_short_name: '',
    college_address: '',
    college_email: '',
    college_phone: '',
    college_website: '',
    active_academic_year_id: '',
    min_attendance_percentage: 75,
    sgpa_formula: 'credit_weighted',
    rounding_mode: 'standard',
    max_atkt_backlogs: 2,
    default_passing_percentage: 40,
    percentage_to_gpa_divisor: 10,
    late_fine_per_day: 50,
    grace_period_days: 5,
    receipt_prefix: 'CC-REC',
    low_attendance_alert: true,
    fee_due_reminder: true,
    exam_publish_alert: true,
  });

  const [newScale, setNewScale] = useState({
    grade_letter: '',
    min_percentage: 0,
    max_percentage: 100,
    grade_point: 0,
    is_pass: true,
    description: '',
  });

  const [permissions, setPermissions] = useState([]);

  const syncFromSettings = useCallback(() => {
    if (!settings) return;
    setForm({
      college_name: settings.college_name || '',
      college_short_name: settings.college_short_name || '',
      college_address: settings.college_address || '',
      college_email: settings.college_email || '',
      college_phone: settings.college_phone || '',
      college_website: settings.college_website || '',
      active_academic_year_id: settings.active_academic_year_id || '',
      min_attendance_percentage: settings.min_attendance_percentage ?? 75,
      sgpa_formula: settings.grading_config?.sgpa_formula || 'credit_weighted',
      rounding_mode: settings.grading_config?.rounding_mode || 'standard',
      max_atkt_backlogs: settings.grading_config?.max_atkt_backlogs ?? 2,
      default_passing_percentage: settings.grading_config?.default_passing_percentage ?? 40,
      percentage_to_gpa_divisor: settings.grading_config?.percentage_to_gpa_divisor ?? 10,
      late_fine_per_day: settings.fee_config?.late_fine_per_day ?? 50,
      grace_period_days: settings.fee_config?.grace_period_days ?? 5,
      receipt_prefix: settings.fee_config?.receipt_prefix || 'CC-REC',
      low_attendance_alert: settings.notification_config?.low_attendance_alert ?? true,
      fee_due_reminder: settings.notification_config?.fee_due_reminder ?? true,
      exam_publish_alert: settings.notification_config?.exam_publish_alert ?? true,
    });
  }, [settings]);

  useEffect(() => {
    syncFromSettings();
    supabase.from('permissions').select('*').order('module').then(({ data }) => {
      setPermissions(data || []);
    });
  }, [syncFromSettings]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      toast.error('Only Super Admin can modify institutional system settings.');
      return;
    }

    const payload = {
      college_name: form.college_name,
      college_short_name: form.college_short_name,
      college_address: form.college_address,
      college_email: form.college_email,
      college_phone: form.college_phone,
      college_website: form.college_website || null,
      active_academic_year_id: form.active_academic_year_id || null,
      min_attendance_percentage: Number(form.min_attendance_percentage),
      grading_config: {
        sgpa_formula: form.sgpa_formula,
        rounding_mode: form.rounding_mode,
        max_atkt_backlogs: Number(form.max_atkt_backlogs),
        default_passing_percentage: Number(form.default_passing_percentage),
        percentage_to_gpa_divisor: Number(form.percentage_to_gpa_divisor),
      },
      fee_config: {
        currency: 'INR',
        late_fine_per_day: Number(form.late_fine_per_day),
        grace_period_days: Number(form.grace_period_days),
        receipt_prefix: form.receipt_prefix,
      },
      notification_config: {
        low_attendance_alert: form.low_attendance_alert,
        fee_due_reminder: form.fee_due_reminder,
        exam_publish_alert: form.exam_publish_alert,
      },
      theme_default: theme,
    };

    const { error } = settings?.id
      ? await supabase.from('system_settings').update(payload).eq('id', settings.id)
      : await supabase.from('system_settings').insert(payload);

    if (error) toast.error(error.message);
    else {
      toast.success('System configuration saved.');
      refreshSettings();
    }
  };

  const handleAddGradingScale = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('grading_scales').insert({
      academic_year_id: form.active_academic_year_id || academicYears[0]?.id || null,
      grade_letter: newScale.grade_letter.toUpperCase(),
      min_percentage: Number(newScale.min_percentage),
      max_percentage: Number(newScale.max_percentage),
      grade_point: Number(newScale.grade_point),
      is_pass: Boolean(newScale.is_pass),
      description: newScale.description,
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Grading rule added.');
      setNewScale({ grade_letter: '', min_percentage: 0, max_percentage: 100, grade_point: 0, is_pass: true, description: '' });
      refreshSettings();
    }
  };

  const handleDeleteScale = async (id) => {
    await supabase.from('grading_scales').delete().eq('id', id);
    refreshSettings();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings & Academic Rules"
        description="Configure college identity, academic year, configurable SGPA/CGPA grading formula, attendance threshold, fees & appearance."
      />

      <form onSubmit={handleSaveSettings} className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-2">
          {/* College Branding */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Settings className="h-4 w-4 text-blue-700" /> College Profile & Theme
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="College Name" required><Input value={form.college_name} onChange={(e) => setForm((f) => ({ ...f, college_name: e.target.value }))} /></FormField>
              <FormField label="Short Code" required><Input value={form.college_short_name} onChange={(e) => setForm((f) => ({ ...f, college_short_name: e.target.value }))} /></FormField>
              <FormField label="Official Email"><Input type="email" value={form.college_email} onChange={(e) => setForm((f) => ({ ...f, college_email: e.target.value }))} /></FormField>
              <FormField label="Phone"><Input value={form.college_phone} onChange={(e) => setForm((f) => ({ ...f, college_phone: e.target.value }))} /></FormField>
              <FormField label="Active Academic Year">
                <Select value={form.active_academic_year_id} onChange={(e) => setForm((f) => ({ ...f, active_academic_year_id: e.target.value }))}>
                  {academicYears.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
                </Select>
              </FormField>
              <FormField label="Interface Theme">
                <Select value={theme} onChange={(e) => setTheme(e.target.value)}>
                  <option value="light">Light Theme</option>
                  <option value="dark">Dark Theme</option>
                </Select>
              </FormField>
            </div>
            <FormField label="Campus Address"><Textarea rows={2} value={form.college_address} onChange={(e) => setForm((f) => ({ ...f, college_address: e.target.value }))} /></FormField>
          </div>

          {/* Configurable Academic, Grading & Fee Rules */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold">Grading, Attendance & Fee Configuration</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="SGPA / CGPA Formula">
                <Select value={form.sgpa_formula} onChange={(e) => setForm((f) => ({ ...f, sgpa_formula: e.target.value }))}>
                  <option value="credit_weighted">Credit-Weighted GPA</option>
                  <option value="simple_average">Simple Average Grade Point</option>
                  <option value="percentage_divisor">Percentage / Divisor</option>
                </Select>
              </FormField>
              <FormField label="Percentage Rounding">
                <Select value={form.rounding_mode} onChange={(e) => setForm((f) => ({ ...f, rounding_mode: e.target.value }))}>
                  <option value="standard">Standard (2 Decimals)</option>
                  <option value="ceil">Ceiling (Round Up)</option>
                  <option value="floor">Floor (Round Down)</option>
                </Select>
              </FormField>
              <FormField label="Min Attendance (%)"><Input type="number" value={form.min_attendance_percentage} onChange={(e) => setForm((f) => ({ ...f, min_attendance_percentage: e.target.value }))} /></FormField>
              <FormField label="Max ATKT Backlogs Allowed"><Input type="number" value={form.max_atkt_backlogs} onChange={(e) => setForm((f) => ({ ...f, max_atkt_backlogs: e.target.value }))} /></FormField>
              <FormField label="Late Fee Fine / Day (INR)"><Input type="number" value={form.late_fine_per_day} onChange={(e) => setForm((f) => ({ ...f, late_fine_per_day: e.target.value }))} /></FormField>
              <FormField label="Receipt Prefix"><Input value={form.receipt_prefix} onChange={(e) => setForm((f) => ({ ...f, receipt_prefix: e.target.value }))} /></FormField>
            </div>

            <div className="space-y-2 pt-2 text-xs">
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.low_attendance_alert} onChange={(e) => setForm((f) => ({ ...f, low_attendance_alert: e.target.checked }))} /> Enable Low Attendance Alerts</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.fee_due_reminder} onChange={(e) => setForm((f) => ({ ...f, fee_due_reminder: e.target.checked }))} /> Enable Fee Due Reminders</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.exam_publish_alert} onChange={(e) => setForm((f) => ({ ...f, exam_publish_alert: e.target.checked }))} /> Enable Exam Result Notifications</label>
            </div>
          </div>
        </div>

        {isSuperAdmin && (
          <div className="flex justify-end">
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800">
              <Save className="h-4 w-4" /> Save System Settings
            </button>
          </div>
        )}
      </form>

      {/* Configurable Grading Scale Rules */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 text-sm font-semibold">Configurable College Grading Scale</h3>
        <div className="mb-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b bg-slate-50 dark:border-slate-800 dark:bg-slate-800/50">
                <th className="p-2.5">Grade</th>
                <th className="p-2.5">Min %</th>
                <th className="p-2.5">Max %</th>
                <th className="p-2.5">Grade Point</th>
                <th className="p-2.5">Pass?</th>
                <th className="p-2.5">Description</th>
                {isSuperAdmin && <th className="p-2.5">Remove</th>}
              </tr>
            </thead>
            <tbody className="divide-y dark:divide-slate-800">
              {gradingScales.map((gs) => (
                <tr key={gs.id}>
                  <td className="p-2.5 font-bold">{gs.grade_letter}</td>
                  <td className="p-2.5">{gs.min_percentage}%</td>
                  <td className="p-2.5">{gs.max_percentage}%</td>
                  <td className="p-2.5">{gs.grade_point}</td>
                  <td className="p-2.5">{gs.is_pass ? 'Pass' : 'Fail'}</td>
                  <td className="p-2.5">{gs.description}</td>
                  {isSuperAdmin && (
                    <td className="p-2.5">
                      <button type="button" onClick={() => handleDeleteScale(gs.id)} className="text-rose-600 hover:underline">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {isSuperAdmin && (
          <form onSubmit={handleAddGradingScale} className="grid gap-2 border-t pt-4 sm:grid-cols-6 dark:border-slate-800">
            <Input placeholder="Grade (e.g. A+)" value={newScale.grade_letter} onChange={(e) => setNewScale((s) => ({ ...s, grade_letter: e.target.value }))} required />
            <Input type="number" step="0.01" placeholder="Min %" value={newScale.min_percentage} onChange={(e) => setNewScale((s) => ({ ...s, min_percentage: e.target.value }))} required />
            <Input type="number" step="0.01" placeholder="Max %" value={newScale.max_percentage} onChange={(e) => setNewScale((s) => ({ ...s, max_percentage: e.target.value }))} required />
            <Input type="number" step="0.1" placeholder="Points" value={newScale.grade_point} onChange={(e) => setNewScale((s) => ({ ...s, grade_point: e.target.value }))} required />
            <Input placeholder="Description" value={newScale.description} onChange={(e) => setNewScale((s) => ({ ...s, description: e.target.value }))} />
            <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-900 px-3 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Add Rule
            </button>
          </form>
        )}
      </div>

      {/* Role Permissions Catalog */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <Shield className="h-4 w-4 text-blue-700" /> System Permission Catalog ({permissions.length})
        </h3>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {permissions.map((p) => (
            <div key={p.id} className="rounded-lg border p-3 text-xs dark:border-slate-800">
              <p className="font-mono font-semibold text-blue-800 dark:text-blue-400">{p.permission_key}</p>
              <p className="mt-0.5 text-slate-500">{p.description}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
