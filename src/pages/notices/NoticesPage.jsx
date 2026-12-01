import { useCallback, useEffect, useState } from 'react';
import { Download, Edit2, Megaphone, Pin, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { listDepartments } from '@/services/academicService';
import { getSignedUrl, uploadToBucket } from '@/services/storageService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { FileUpload } from '@/components/forms/FileUpload';
import { ALL_ROLES, ROLE_LABELS, ROLES, STORAGE_BUCKETS } from '@/utils/constants';
import { formatDateTime } from '@/utils/formatters';

export function NoticesPage() {
  const { profile, hasRole } = useAuth();
  const toast = useToast();
  const canManage = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD]);

  const [notices, setNotices] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [attachFile, setAttachFile] = useState(null);
  const [form, setForm] = useState({
    title: '',
    content: '',
    category: 'general',
    target_roles: ['student', 'faculty', 'parent'],
    target_department_id: '',
    expires_at: '',
    is_pinned: false,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      let q = supabase
        .from('notices')
        .select('*, department:departments(code, name), creator:profiles!notices_created_by_fkey(full_name)')
        .order('is_pinned', { ascending: false })
        .order('publish_at', { ascending: false });

      if (categoryFilter) q = q.eq('category', categoryFilter);

      const [nRes, dRes] = await Promise.all([q, listDepartments()]);
      if (nRes.error) throw nRes.error;
      setNotices(nRes.data || []);
      setDepartments(dRes);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      let attachmentPath = editing?.attachment_path || null;
      if (attachFile) {
        attachmentPath = await uploadToBucket({
          bucket: STORAGE_BUCKETS.NOTICE_ATTACHMENTS,
          folder: profile.id,
          file: attachFile,
        });
      }

      const payload = {
        title: form.title,
        content: form.content,
        category: form.category,
        target_roles: form.target_roles.length ? form.target_roles : ALL_ROLES,
        target_department_id: form.target_department_id || null,
        expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
        is_pinned: Boolean(form.is_pinned),
        attachment_path: attachmentPath,
        created_by: profile?.id,
      };

      const { error } = editing
        ? await supabase.from('notices').update(payload).eq('id', editing.id)
        : await supabase.from('notices').insert(payload);

      if (error) throw error;
      toast.success(editing ? 'Notice updated.' : 'Notice published.');
      setModalOpen(false);
      setEditing(null);
      setAttachFile(null);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const toggleRole = (role) => {
    setForm((f) => ({
      ...f,
      target_roles: f.target_roles.includes(role)
        ? f.target_roles.filter((r) => r !== role)
        : [...f.target_roles, role],
    }));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notice Board & Announcements"
        description="Targeted academic, examination, holiday, fee & departmental notices with attachments and expiry."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">All Categories</option>
              {['general', 'academic', 'examination', 'holiday', 'fee', 'placement', 'event', 'urgent'].map((c) => (
                <option key={c} value={c}>{c.toUpperCase()}</option>
              ))}
            </select>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setForm({
                    title: '',
                    content: '',
                    category: 'general',
                    target_roles: ['student', 'faculty', 'parent'],
                    target_department_id: '',
                    expires_at: '',
                    is_pinned: false,
                  });
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" /> Publish Notice
              </button>
            )}
          </div>
        }
      />

      {loading ? (
        <p className="py-10 text-center text-xs text-slate-400">Loading notices...</p>
      ) : notices.length === 0 ? (
        <div className="rounded-xl border border-dashed p-12 text-center text-xs text-slate-400">
          No active notices matching this filter.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {notices.map((n) => (
            <div key={n.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  {n.is_pinned ? <Pin className="h-4 w-4 text-blue-700" /> : <Megaphone className="h-4 w-4 text-slate-400" />}
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">{n.title}</h3>
                </div>
                <StatusBadge status={n.category === 'urgent' ? 'rejected' : 'issued'} label={n.category} />
              </div>
              <p className="mt-2 whitespace-pre-line text-xs text-slate-600 dark:text-slate-300">{n.content}</p>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[11px] text-slate-500 dark:border-slate-800">
                <span>
                  By {n.creator?.full_name || 'Admin'} • {formatDateTime(n.publish_at)}
                  {n.department ? ` • ${n.department.code}` : ''}
                </span>
                <div className="flex items-center gap-2">
                  {n.attachment_path && (
                    <button
                      type="button"
                      onClick={async () => {
                        const url = await getSignedUrl(STORAGE_BUCKETS.NOTICE_ATTACHMENTS, n.attachment_path);
                        if (url) window.open(url, '_blank', 'noopener,noreferrer');
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                    >
                      <Download className="h-3 w-3" /> Attachment
                    </button>
                  )}
                  {canManage && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(n);
                          setForm({
                            title: n.title,
                            content: n.content,
                            category: n.category,
                            target_roles: n.target_roles || [],
                            target_department_id: n.target_department_id || '',
                            expires_at: n.expires_at ? n.expires_at.slice(0, 16) : '',
                            is_pinned: n.is_pinned,
                          });
                          setModalOpen(true);
                        }}
                        className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await supabase.from('notices').delete().eq('id', n.id);
                          toast.success('Notice deleted.');
                          loadData();
                        }}
                        className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Notice' : 'Publish Notice'} size="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <FormField label="Notice Title" required><Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} required /></FormField>
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Category">
              <Select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
                <option value="general">General</option>
                <option value="academic">Academic</option>
                <option value="examination">Examination</option>
                <option value="holiday">Holiday</option>
                <option value="fee">Fee</option>
                <option value="placement">Placement</option>
                <option value="event">Event</option>
                <option value="urgent">Urgent</option>
              </Select>
            </FormField>
            <FormField label="Department (Optional)">
              <Select value={form.target_department_id} onChange={(e) => setForm((f) => ({ ...f, target_department_id: e.target.value }))}>
                <option value="">All Departments</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Expires At (Optional)">
              <Input type="datetime-local" value={form.expires_at} onChange={(e) => setForm((f) => ({ ...f, expires_at: e.target.value }))} />
            </FormField>
          </div>
          <FormField label="Content" required><Textarea rows={4} value={form.content} onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))} required /></FormField>
          <div>
            <span className="mb-1.5 block text-xs font-semibold">Target Roles</span>
            <div className="flex flex-wrap gap-2">
              {ALL_ROLES.map((r) => (
                <label key={r} className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs dark:border-slate-700">
                  <input type="checkbox" checked={form.target_roles.includes(r)} onChange={() => toggleRole(r)} />
                  {ROLE_LABELS[r]}
                </label>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={form.is_pinned} onChange={(e) => setForm((f) => ({ ...f, is_pinned: e.target.checked }))} />
            Pin notice to top
          </label>
          <FileUpload label="Attachment (Optional)" value={attachFile} onChange={setAttachFile} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Save Notice</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
