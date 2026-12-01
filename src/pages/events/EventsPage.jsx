import { useCallback, useEffect, useState } from 'react';
import { Award, Calendar, CheckCircle2, Download, Plus, Sparkles } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { generateEventCertificatePdf, generateReportTablePdf } from '@/lib/pdfGenerator';
import { ROLES } from '@/utils/constants';
import { formatDateTime } from '@/utils/formatters';

export function EventsPage() {
  const { profile, primaryRole, hasRole } = useAuth();
  const { settings } = useSettings();
  const toast = useToast();

  const canManage = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY]);

  const [events, setEvents] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [registrations, setRegistrations] = useState([]);
  const [certificates, setCertificates] = useState([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [eventForm, setEventForm] = useState({
    title: '',
    category: 'technical',
    description: '',
    venue: '',
    start_at: '',
    end_at: '',
    max_participants: 100,
  });

  const loadEvents = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('events')
      .select('*, organizer:profiles!events_organizer_profile_id_fkey(full_name)')
      .order('start_at', { ascending: false });
    if (error) toast.error(error.message);
    else {
      setEvents(data || []);
      if (data?.[0] && !selectedEvent) setSelectedEvent(data[0]);
    }
    setLoading(false);
  }, [selectedEvent, toast]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const loadRegistrations = useCallback(async () => {
    if (!selectedEvent) return;
    const [regRes, certRes] = await Promise.all([
      supabase
        .from('event_registrations')
        .select('*, participant:profiles!event_registrations_participant_profile_id_fkey(full_name, email)')
        .eq('event_id', selectedEvent.id)
        .order('registered_at'),
      supabase
        .from('certificates')
        .select('*')
        .eq('event_id', selectedEvent.id),
    ]);
    setRegistrations(regRes.data || []);
    setCertificates(certRes.data || []);
  }, [selectedEvent]);

  useEffect(() => {
    loadRegistrations();
  }, [loadRegistrations]);

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    const { data, error } = await supabase
      .from('events')
      .insert({
        ...eventForm,
        max_participants: Number(eventForm.max_participants || 100),
        organizer_profile_id: profile?.id,
      })
      .select()
      .single();
    if (error) toast.error(error.message);
    else {
      toast.success('Event created.');
      setCreateOpen(false);
      setSelectedEvent(data);
      loadEvents();
    }
  };

  const handleRegister = async (eventId) => {
    const { error } = await supabase.from('event_registrations').insert({
      event_id: eventId,
      participant_profile_id: profile?.id,
      participant_role: primaryRole || 'student',
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Registered for event!');
      loadRegistrations();
    }
  };

  const handleToggleAttended = async (reg) => {
    await supabase
      .from('event_registrations')
      .update({ attended: !reg.attended })
      .eq('id', reg.id);
    loadRegistrations();
  };

  const handleIssueCertificate = async (reg) => {
    const certNo = `CC-CERT-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;
    const { data, error } = await supabase
      .from('certificates')
      .upsert(
        {
          event_id: selectedEvent.id,
          recipient_profile_id: reg.participant_profile_id,
          certificate_no: certNo,
          title: `Certificate of Participation — ${selectedEvent.title}`,
          issued_by: profile?.id,
        },
        { onConflict: 'event_id,recipient_profile_id' }
      )
      .select()
      .single();

    if (error) toast.error(error.message);
    else {
      toast.success(`Certificate ${data.certificate_no} issued!`);
      generateEventCertificatePdf({
        certificate: data,
        participantName: reg.participant?.full_name,
        eventTitle: selectedEvent.title,
        eventDate: selectedEvent.start_at,
        collegeInfo: settings,
      });
      loadRegistrations();
    }
  };

  const exportEventPdf = () => {
    if (!selectedEvent) return;
    generateReportTablePdf({
      title: `Event Participation Report — ${selectedEvent.title}`,
      collegeInfo: settings,
      filename: 'event_participants.pdf',
      columns: ['Participant', 'Email', 'Role', 'Attended', 'Result'],
      rows: registrations.map((r) => [
        r.participant?.full_name || '—',
        r.participant?.email || '—',
        r.participant_role,
        r.attended ? 'Yes' : 'No',
        r.result_position || '—',
      ]),
    });
  };

  const isRegistered = registrations.some((r) => r.participant_profile_id === profile?.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Campus Events & Certificates"
        description="Organize technical, cultural, sports & seminar events, manage registrations, mark attendance, and generate Certificate PDFs."
        actions={
          <div className="flex flex-wrap gap-2">
            {selectedEvent && (
              <button type="button" onClick={exportEventPdf} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
                <Download className="h-3.5 w-3.5" /> Event Report PDF
              </button>
            )}
            {canManage && (
              <button type="button" onClick={() => setCreateOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white">
                <Plus className="h-4 w-4" /> Create Event
              </button>
            )}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-500">
            <Sparkles className="h-4 w-4" /> Events ({events.length})
          </h2>
          {events.map((ev) => (
            <button
              key={ev.id}
              type="button"
              onClick={() => setSelectedEvent(ev)}
              className={`w-full rounded-xl border p-3 text-left text-xs transition ${
                selectedEvent?.id === ev.id
                  ? 'border-blue-600 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/30'
                  : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold">{ev.title}</p>
                <StatusBadge status={ev.status} />
              </div>
              <p className="mt-1 text-slate-500">
                {ev.category} • {ev.venue} • {formatDateTime(ev.start_at)}
              </p>
            </button>
          ))}
        </div>

        <div className="space-y-4 lg:col-span-2">
          {selectedEvent ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h2 className="text-base font-bold">{selectedEvent.title}</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    <Calendar className="mr-1 inline h-3.5 w-3.5" />
                    {formatDateTime(selectedEvent.start_at)} • {selectedEvent.venue}
                  </p>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{selectedEvent.description}</p>
                </div>
                {!isRegistered && (
                  <button
                    type="button"
                    onClick={() => handleRegister(selectedEvent.id)}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Register for Event
                  </button>
                )}
              </div>

              <DataTable
                loading={loading}
                data={registrations}
                totalCount={registrations.length}
                columns={[
                  { id: 'name', header: 'Participant', cell: ({ row }) => `${row.original.participant?.full_name} (${row.original.participant?.email})` },
                  { accessorKey: 'participant_role', header: 'Role' },
                  {
                    id: 'att',
                    header: 'Attendance',
                    cell: ({ row }) =>
                      canManage ? (
                        <button
                          type="button"
                          onClick={() => handleToggleAttended(row.original)}
                          className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold ${
                            row.original.attended ? 'bg-emerald-600 text-white' : 'border border-slate-300 text-slate-600'
                          }`}
                        >
                          <CheckCircle2 className="h-3 w-3" /> {row.original.attended ? 'Attended' : 'Mark Present'}
                        </button>
                      ) : (
                        <StatusBadge status={row.original.attended ? 'present' : 'pending'} label={row.original.attended ? 'Attended' : 'Registered'} />
                      ),
                  },
                  {
                    id: 'cert',
                    header: 'Certificate',
                    cell: ({ row }) => {
                      const cert = certificates.find((c) => c.recipient_profile_id === row.original.participant_profile_id);
                      if (cert) {
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              generateEventCertificatePdf({
                                certificate: cert,
                                participantName: row.original.participant?.full_name,
                                eventTitle: selectedEvent.title,
                                eventDate: selectedEvent.start_at,
                                collegeInfo: settings,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold dark:bg-slate-800"
                          >
                            <Award className="h-3.5 w-3.5 text-amber-600" /> Download PDF
                          </button>
                        );
                      }
                      if (canManage && row.original.attended) {
                        return (
                          <button
                            type="button"
                            onClick={() => handleIssueCertificate(row.original)}
                            className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            <Award className="h-3.5 w-3.5" /> Issue Certificate
                          </button>
                        );
                      }
                      return '—';
                    },
                  },
                ]}
              />
            </>
          ) : (
            <div className="rounded-xl border border-dashed p-12 text-center text-xs text-slate-400">
              Select or create an event to manage registrations and certificates.
            </div>
          )}
        </div>
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Campus Event">
        <form onSubmit={handleCreateEvent} className="space-y-4">
          <FormField label="Event Title" required><Input value={eventForm.title} onChange={(e) => setEventForm((f) => ({ ...f, title: e.target.value }))} required /></FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Category">
              <Select value={eventForm.category} onChange={(e) => setEventForm((f) => ({ ...f, category: e.target.value }))}>
                <option value="technical">Technical</option>
                <option value="academic">Academic</option>
                <option value="workshop">Workshop</option>
                <option value="seminar">Seminar</option>
                <option value="cultural">Cultural</option>
                <option value="sports">Sports</option>
              </Select>
            </FormField>
            <FormField label="Venue" required><Input value={eventForm.venue} onChange={(e) => setEventForm((f) => ({ ...f, venue: e.target.value }))} required /></FormField>
            <FormField label="Starts At" required><Input type="datetime-local" value={eventForm.start_at} onChange={(e) => setEventForm((f) => ({ ...f, start_at: e.target.value }))} required /></FormField>
            <FormField label="Ends At" required><Input type="datetime-local" value={eventForm.end_at} onChange={(e) => setEventForm((f) => ({ ...f, end_at: e.target.value }))} required /></FormField>
          </div>
          <FormField label="Description" required><Textarea rows={3} value={eventForm.description} onChange={(e) => setEventForm((f) => ({ ...f, description: e.target.value }))} required /></FormField>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button><button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Publish Event</button></div>
        </form>
      </Modal>
    </div>
  );
}
