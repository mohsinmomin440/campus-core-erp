import { useState } from 'react';
import { Bell, CheckCheck, Send } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useNotifications } from '@/contexts/NotificationContext';
import { useToast } from '@/contexts/ToastContext';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { ALL_ROLES, ROLE_LABELS, ROLES } from '@/utils/constants';
import { formatDateTime } from '@/utils/formatters';

export function NotificationsPage() {
  const { hasRole } = useAuth();
  const { notifications, unreadCount, markAsRead, markAllAsRead, fetchNotifications } = useNotifications();
  const toast = useToast();

  const canBroadcast = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.ACCOUNTANT]);
  const [filter, setFilter] = useState('all');
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [form, setForm] = useState({ target_role: 'student', title: '', message: '', notification_type: 'general' });

  const filtered = notifications.filter((n) => {
    if (filter === 'unread') return !n.is_read;
    if (filter === 'read') return n.is_read;
    return true;
  });

  const handleBroadcast = async (e) => {
    e.preventDefault();
    try {
      const { data: users, error: uErr } = await supabase
        .from('user_roles')
        .select('user_id')
        .eq('role', form.target_role);
      if (uErr) throw uErr;

      const uniqueIds = [...new Set((users || []).map((u) => u.user_id))];
      if (uniqueIds.length === 0) {
        toast.warning(`No active users found with role ${ROLE_LABELS[form.target_role]}.`);
        return;
      }

      const { error } = await supabase.from('notifications').insert(
        uniqueIds.map((uid) => ({
          recipient_profile_id: uid,
          title: form.title,
          message: form.message,
          notification_type: form.notification_type,
        }))
      );
      if (error) throw error;
      toast.success(`Realtime notification sent to ${uniqueIds.length} recipient(s).`);
      setBroadcastOpen(false);
      setForm({ target_role: 'student', title: '', message: '', notification_type: 'general' });
      fetchNotifications();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification Center"
        description="Real-time in-app alerts powered by Supabase Realtime — fee dues, attendance warnings, exam results & notices."
        actions={
          <div className="flex flex-wrap gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllAsRead}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
              >
                <CheckCheck className="h-4 w-4 text-emerald-600" /> Mark All Read ({unreadCount})
              </button>
            )}
            {canBroadcast && (
              <button
                type="button"
                onClick={() => setBroadcastOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Send className="h-3.5 w-3.5" /> Send Role Alert
              </button>
            )}
          </div>
        }
      />

      <div className="flex gap-2">
        {['all', 'unread', 'read'].map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize ${
              filter === f ? 'bg-blue-900 text-white' : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-xs dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            <Bell className="mx-auto mb-2 h-6 w-6 opacity-50" />
            No notifications in this view.
          </div>
        ) : (
          filtered.map((n) => (
            <div
              key={n.id}
              className={`flex items-start justify-between gap-4 p-4 ${!n.is_read ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''}`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold">{n.title}</p>
                  <StatusBadge status="issued" label={n.notification_type.replace('_', ' ')} />
                  {!n.is_read && <StatusBadge status="pending" label="Unread" />}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{n.message}</p>
                <p className="text-[11px] text-slate-400">{formatDateTime(n.created_at)}</p>
              </div>
              {!n.is_read && (
                <button
                  type="button"
                  onClick={() => markAsRead(n.id)}
                  className="shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700"
                >
                  Mark Read
                </button>
              )}
            </div>
          ))
        )}
      </div>

      <Modal open={broadcastOpen} onClose={() => setBroadcastOpen(false)} title="Send Role-Based In-App Notification">
        <form onSubmit={handleBroadcast} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Target Role">
              <Select value={form.target_role} onChange={(e) => setForm((f) => ({ ...f, target_role: e.target.value }))}>
                {ALL_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </Select>
            </FormField>
            <FormField label="Alert Category">
              <Select value={form.notification_type} onChange={(e) => setForm((f) => ({ ...f, notification_type: e.target.value }))}>
                <option value="general">General</option>
                <option value="fee_due">Fee Due</option>
                <option value="attendance_alert">Attendance Alert</option>
                <option value="exam">Examination</option>
                <option value="assignment">Assignment Reminder</option>
                <option value="notice">Notice</option>
              </Select>
            </FormField>
          </div>
          <FormField label="Title" required><Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} required /></FormField>
          <FormField label="Message" required><Textarea rows={3} value={form.message} onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))} required /></FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBroadcastOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Dispatch Realtime Alert</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
