import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { KeyRound, Shield, UserCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabaseClient';
import { PageHeader } from '@/components/common/PageHeader';
import { FormField, Input, Textarea } from '@/components/forms/FormFields';
import { ROLE_BADGE_COLORS, ROLE_LABELS } from '@/utils/constants';
import { formatDateTime } from '@/utils/formatters';

const profileSchema = z.object({
  full_name: z.string().min(2, 'Name is required'),
  phone: z.string().optional(),
  address: z.string().optional(),
});

const passwordSchema = z
  .object({
    password: z.string().min(8, 'New password must be at least 8 characters'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export function ProfilePage() {
  const { profile, roles, roleEntities, updatePassword, refreshProfile } = useAuth();
  const toast = useToast();

  const profileForm = useForm({
    resolver: zodResolver(profileSchema),
    values: {
      full_name: profile?.full_name || '',
      phone: profile?.phone || '',
      address: profile?.address || '',
    },
  });

  const passwordForm = useForm({
    resolver: zodResolver(passwordSchema),
  });

  const handleProfileSave = async (values) => {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: values.full_name,
          phone: values.phone || null,
          address: values.address || null,
        })
        .eq('id', profile.id);

      if (error) throw error;
      await refreshProfile();
      toast.success('Profile updated successfully.');
    } catch (err) {
      toast.error(err.message || 'Failed to update profile.');
    }
  };

  const handlePasswordChange = async (values) => {
    try {
      await updatePassword(values.password);
      passwordForm.reset();
      toast.success('Password changed successfully.');
    } catch (err) {
      toast.error(err.message || 'Failed to change password.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Profile & Account Security"
        description="Manage your personal contact information, assigned ERP roles, and login credentials."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
              <UserCheck className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {profile?.full_name}
              </h2>
              <p className="text-xs text-slate-500">{profile?.email}</p>
            </div>
          </div>

          <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 text-xs dark:border-slate-800">
            <div>
              <span className="font-semibold text-slate-500">Assigned Roles:</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {roles.map((r) => (
                  <span
                    key={r}
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${ROLE_BADGE_COLORS[r] || ''}`}
                  >
                    {ROLE_LABELS[r] || r}
                  </span>
                ))}
              </div>
            </div>
            {roleEntities.student && (
              <p>
                <span className="font-semibold text-slate-500">Student ID:</span>{' '}
                {roleEntities.student.student_code} ({roleEntities.student.course?.code})
              </p>
            )}
            {roleEntities.faculty && (
              <p>
                <span className="font-semibold text-slate-500">Employee ID:</span>{' '}
                {roleEntities.faculty.employee_code} ({roleEntities.faculty.department?.name})
              </p>
            )}
            <p>
              <span className="font-semibold text-slate-500">Last Login:</span>{' '}
              {formatDateTime(profile?.last_login_at)}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-2">
            <Shield className="h-4 w-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">Contact Details</h2>
          </div>
          <form onSubmit={profileForm.handleSubmit(handleProfileSave)} className="space-y-4">
            <FormField label="Full Name" required error={profileForm.formState.errors.full_name?.message}>
              <Input {...profileForm.register('full_name')} />
            </FormField>
            <FormField label="Phone Number" error={profileForm.formState.errors.phone?.message}>
              <Input {...profileForm.register('phone')} />
            </FormField>
            <FormField label="Address" error={profileForm.formState.errors.address?.message}>
              <Textarea rows={3} {...profileForm.register('address')} />
            </FormField>
            <button
              type="submit"
              disabled={profileForm.formState.isSubmitting}
              className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
            >
              {profileForm.formState.isSubmitting ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">Change Password</h2>
          </div>
          <form onSubmit={passwordForm.handleSubmit(handlePasswordChange)} className="space-y-4">
            <FormField
              label="New Password"
              required
              error={passwordForm.formState.errors.password?.message}
            >
              <Input type="password" {...passwordForm.register('password')} />
            </FormField>
            <FormField
              label="Confirm New Password"
              required
              error={passwordForm.formState.errors.confirmPassword?.message}
            >
              <Input type="password" {...passwordForm.register('confirmPassword')} />
            </FormField>
            <button
              type="submit"
              disabled={passwordForm.formState.isSubmitting}
              className="rounded-lg border border-slate-300 bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-700"
            >
              {passwordForm.formState.isSubmitting ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
