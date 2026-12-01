import { useCallback, useEffect, useState } from 'react';
import { MessageSquareWarning, Plus, Send, Star } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { getSignedUrl, uploadToBucket } from '@/services/storageService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { FileUpload } from '@/components/forms/FileUpload';
import { DataTable } from '@/components/tables/DataTable';
import { ROLES, STORAGE_BUCKETS } from '@/utils/constants';
import { formatDateTime } from '@/utils/formatters';

export function ComplaintsPage() {
  const { profile, hasRole } = useAuth();
  const toast = useToast();
  const isStaff = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD]);

  const [complaints, setComplaints] = useState([]);
  const [hostels, setHostels] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [attachFile, setAttachFile] = useState(null);
  const [form, setForm] = useState({
    category: 'academic',
    subject: '',
    description: '',
    priority: 'medium',
    hostel_id: '',
  });

  const [detailTarget, setDetailTarget] = useState(null);
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [resolutionForm, setResolutionForm] = useState({ status: 'open', assigned_to: '', resolution_notes: '', rating: 5, feedback: '' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, hRes, stRes] = await Promise.all([
        supabase
          .from('complaints')
          .select('*, complainant:profiles!complaints_complainant_profile_id_fkey(full_name, email), assignee:profiles!complaints_assigned_to_fkey(full_name), hostel:hostels(name)')
          .order('created_at', { ascending: false }),
        supabase.from('hostels').select('id, name').order('name'),
        isStaff
          ? supabase.from('profiles').select('id, full_name').eq('is_active', true).limit(100)
          : Promise.resolve({ data: [] }),
      ]);
      setComplaints(cRes.data || []);
      setHostels(hRes.data || []);
      setStaffList(stRes.data || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [isStaff, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSubmitComplaint = async (e) => {
    e.preventDefault();
    try {
      let attachmentPath = null;
      if (attachFile) {
        attachmentPath = await uploadToBucket({
          bucket: STORAGE_BUCKETS.COMPLAINT_ATTACHMENTS,
          folder: profile.id,
          file: attachFile,
        });
      }
      const { error } = await supabase.from('complaints').insert({
        complainant_profile_id: profile?.id,
        category: form.category,
        subject: form.subject,
        description: form.description,
        priority: form.priority,
        hostel_id: form.category === 'hostel' ? form.hostel_id || null : null,
        attachment_path: attachmentPath,
        status: 'open',
      });
      if (error) throw error;
      toast.success('Complaint submitted.');
      setCreateOpen(false);
      setAttachFile(null);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openDetail = async (c) => {
    setDetailTarget(c);
    setResolutionForm({
      status: c.status,
      assigned_to: c.assigned_to || '',
      resolution_notes: c.resolution_notes || '',
      rating: c.rating || 5,
      feedback: c.feedback || '',
    });
    const { data } = await supabase
      .from('complaint_comments')
      .select('*, author:profiles!complaint_comments_author_profile_id_fkey(full_name)')
      .eq('complaint_id', c.id)
      .order('created_at');
    setComments(data || []);
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!newComment.trim() || !detailTarget) return;
    const { error } = await supabase.from('complaint_comments').insert({
      complaint_id: detailTarget.id,
      author_profile_id: profile?.id,
      comment_text: newComment.trim(),
      is_internal: false,
    });
    if (error) toast.error(error.message);
    else {
      setNewComment('');
      openDetail(detailTarget);
    }
  };

  const handleUpdateComplaint = async () => {
    if (!detailTarget) return;
    const updates = isStaff
      ? {
          status: resolutionForm.status,
          assigned_to: resolutionForm.assigned_to || null,
          resolution_notes: resolutionForm.resolution_notes,
          resolved_at: resolutionForm.status === 'resolved' ? new Date().toISOString() : detailTarget.resolved_at,
        }
      : {
          rating: Number(resolutionForm.rating),
          feedback: resolutionForm.feedback,
        };

    const { error } = await supabase.from('complaints').update(updates).eq('id', detailTarget.id);
    if (error) toast.error(error.message);
    else {
      toast.success('Complaint updated.');
      setDetailTarget(null);
      loadAll();
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Complaint & Grievance Redressal"
        description="Submit academic, facility, hostel, transport or fee complaints with attachments, staff assignment, resolution notes & feedback."
        actions={
          <button
            type="button"
            onClick={() => {
              setForm({ category: 'academic', subject: '', description: '', priority: 'medium', hostel_id: '' });
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Plus className="h-4 w-4" /> Submit Complaint
          </button>
        }
      />

      <DataTable
        loading={loading}
        data={complaints}
        totalCount={complaints.length}
        columns={[
          {
            id: 'subject',
            header: 'Complaint',
            cell: ({ row }) => (
              <button type="button" onClick={() => openDetail(row.original)} className="text-left font-semibold hover:text-blue-700">
                {row.original.subject}
              </button>
            ),
          },
          { accessorKey: 'category', header: 'Category', cell: ({ row }) => <span className="capitalize">{row.original.category.replace('_', ' ')}</span> },
          { accessorKey: 'priority', header: 'Priority', cell: ({ row }) => <StatusBadge status={row.original.priority === 'urgent' || row.original.priority === 'high' ? 'absent' : 'pending'} label={row.original.priority} /> },
          { id: 'by', header: 'Complainant', cell: ({ row }) => row.original.complainant?.full_name || '—' },
          { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
          { accessorKey: 'created_at', header: 'Submitted', cell: ({ row }) => formatDateTime(row.original.created_at) },
          {
            id: 'act',
            header: 'Manage',
            cell: ({ row }) => (
              <button type="button" onClick={() => openDetail(row.original)} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold dark:border-slate-700">
                <MessageSquareWarning className="h-3.5 w-3.5" /> Open
              </button>
            ),
          },
        ]}
      />

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Submit New Complaint">
        <form onSubmit={handleSubmitComplaint} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Category">
              <Select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
                <option value="academic">Academic</option>
                <option value="facility">Campus Facility</option>
                <option value="hostel">Hostel</option>
                <option value="transport">Transport</option>
                <option value="library">Library</option>
                <option value="fee">Fee / Accounts</option>
                <option value="it_support">IT Support</option>
                <option value="other">Other</option>
              </Select>
            </FormField>
            <FormField label="Priority">
              <Select value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </FormField>
          </div>
          {form.category === 'hostel' && (
            <FormField label="Hostel">
              <Select value={form.hostel_id} onChange={(e) => setForm((f) => ({ ...f, hostel_id: e.target.value }))}>
                <option value="">Select hostel...</option>
                {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              </Select>
            </FormField>
          )}
          <FormField label="Subject" required><Input value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} required /></FormField>
          <FormField label="Description" required><Textarea rows={3} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} required /></FormField>
          <FileUpload label="Supporting Attachment (Optional)" value={attachFile} onChange={setAttachFile} />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button><button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Submit</button></div>
        </form>
      </Modal>

      <Modal open={Boolean(detailTarget)} onClose={() => setDetailTarget(null)} title={detailTarget?.subject || 'Complaint'} size="lg">
        {detailTarget && (
          <div className="space-y-5 text-xs">
            <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60">
              <p>{detailTarget.description}</p>
              {detailTarget.attachment_path && (
                <button
                  type="button"
                  onClick={async () => {
                    const url = await getSignedUrl(STORAGE_BUCKETS.COMPLAINT_ATTACHMENTS, detailTarget.attachment_path);
                    if (url) window.open(url, '_blank', 'noopener,noreferrer');
                  }}
                  className="mt-2 font-semibold text-blue-700 hover:underline"
                >
                  Open Attachment
                </button>
              )}
            </div>

            {isStaff ? (
              <div className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2 dark:border-slate-800">
                <FormField label="Status">
                  <Select value={resolutionForm.status} onChange={(e) => setResolutionForm((r) => ({ ...r, status: e.target.value }))}>
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </Select>
                </FormField>
                <FormField label="Assign To">
                  <Select value={resolutionForm.assigned_to} onChange={(e) => setResolutionForm((r) => ({ ...r, assigned_to: e.target.value }))}>
                    <option value="">Unassigned</option>
                    {staffList.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
                  </Select>
                </FormField>
                <FormField label="Resolution Notes" className="sm:col-span-2">
                  <Textarea rows={2} value={resolutionForm.resolution_notes} onChange={(e) => setResolutionForm((r) => ({ ...r, resolution_notes: e.target.value }))} />
                </FormField>
                <div className="sm:col-span-2 flex justify-end">
                  <button type="button" onClick={handleUpdateComplaint} className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white">Save Resolution</button>
                </div>
              </div>
            ) : (detailTarget.status === 'resolved' || detailTarget.status === 'closed') && detailTarget.complainant_profile_id === profile?.id ? (
              <div className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2 dark:border-slate-800">
                <FormField label="Satisfaction Rating (1-5)">
                  <Select value={resolutionForm.rating} onChange={(e) => setResolutionForm((r) => ({ ...r, rating: e.target.value }))}>
                    {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} Stars</option>)}
                  </Select>
                </FormField>
                <FormField label="Feedback">
                  <Input value={resolutionForm.feedback} onChange={(e) => setResolutionForm((r) => ({ ...r, feedback: e.target.value }))} />
                </FormField>
                <div className="sm:col-span-2 flex justify-end">
                  <button type="button" onClick={handleUpdateComplaint} className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-4 py-2 font-semibold text-white">
                    <Star className="h-3.5 w-3.5" /> Submit Feedback
                  </button>
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              <h4 className="font-semibold uppercase text-slate-500">Discussion ({comments.length})</h4>
              <div className="max-h-44 space-y-2 overflow-y-auto">
                {comments.map((cm) => (
                  <div key={cm.id} className="rounded-lg border p-2.5 dark:border-slate-800">
                    <p className="font-semibold">{cm.author?.full_name} <span className="font-normal text-slate-400">• {formatDateTime(cm.created_at)}</span></p>
                    <p className="mt-0.5">{cm.comment_text}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddComment} className="flex gap-2 pt-2">
                <Input placeholder="Write a comment..." value={newComment} onChange={(e) => setNewComment(e.target.value)} />
                <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3.5 text-white">
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
