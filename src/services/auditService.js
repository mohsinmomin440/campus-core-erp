import { supabase } from '@/lib/supabaseClient';
import { sanitizeErrorMessage } from '@/utils/formatters';

export async function logAuditEvent({
  action,
  tableName,
  recordId = null,
  oldData = null,
  newData = null,
  status = 'success',
}) {
  try {
    const { error } = await supabase.rpc('record_audit_event', {
      p_action: action,
      p_table_name: tableName,
      p_record_id: recordId,
      p_old_data: oldData,
      p_new_data: newData,
      p_status: status,
    });
    if (error) {
      // Don't expose internal RPC errors to client
      console.warn('Audit log skipped:', error.message);
    }
  } catch (err) {
    console.warn('Audit log failed:', err?.message);
  }
}

export async function fetchAuditLogs({
  from = 0,
  to = 14,
  action = '',
  tableName = '',
  search = '',
  universityId = '',
} = {}) {
  let query = supabase
    .from('audit_logs')
    .select('*, actor:profiles!audit_logs_actor_profile_id_fkey(full_name, email)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (universityId) query = query.eq('university_id', universityId);
  if (action) query = query.eq('action', action);
  if (tableName) query = query.eq('table_name', tableName);
  if (search) {
    query = query.or(`action.ilike.%${search}%,table_name.ilike.%${search}%,actor_role.ilike.%${search}%`);
  }

  const { data, count, error } = await query;
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to load audit logs.'));
  return { data: data || [], count: count || 0 };
}
