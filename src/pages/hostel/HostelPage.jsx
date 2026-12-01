import { useCallback, useEffect, useState } from 'react';
import { BedDouble, Download, LogOut, Plus, UserCheck } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { listAcademicYears } from '@/services/academicService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { exportToExcel } from '@/lib/excelUtils';
import { generateReportTablePdf } from '@/lib/pdfGenerator';
import { ROLES } from '@/utils/constants';
import { formatCurrency, formatDate, formatDateTime } from '@/utils/formatters';

export function HostelPage() {
  const { profile, hasRole } = useAuth();
  const { settings, currentAcademicYear } = useSettings();
  const toast = useToast();

  const canManage = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);

  const [tab, setTab] = useState('rooms');
  const [hostels, setHostels] = useState([]);
  const [blocks, setBlocks] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [visitors, setVisitors] = useState([]);
  const [students, setStudents] = useState([]);
  const [years, setYears] = useState([]);
  const [loading, setLoading] = useState(true);

  const [hostelOpen, setHostelOpen] = useState(false);
  const [hostelForm, setHostelForm] = useState({ name: '', hostel_type: 'boys', warden_name: '', warden_phone: '', address: '' });

  const [blockOpen, setBlockOpen] = useState(false);
  const [blockForm, setBlockForm] = useState({ hostel_id: '', block_name: 'Block A', floors: 3 });

  const [roomOpen, setRoomOpen] = useState(false);
  const [roomForm, setRoomForm] = useState({ hostel_id: '', block_id: '', room_number: '', floor_number: 1, room_type: 'shared', capacity: 2, semester_fee: 18000 });

  const [allocOpen, setAllocOpen] = useState(false);
  const [allocForm, setAllocForm] = useState({ student_id: '', room_id: '', academic_year_id: '', payment_status: 'unpaid' });

  const [visitorOpen, setVisitorOpen] = useState(false);
  const [visitorForm, setVisitorForm] = useState({ hostel_id: '', student_id: '', visitor_name: '', relation: 'Parent', visitor_phone: '', id_proof_no: '' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [hRes, bRes, rRes, aRes, vRes, yrs, stuRes] = await Promise.all([
        supabase.from('hostels').select('*').order('name'),
        supabase.from('hostel_blocks').select('*, hostel:hostels(name)').order('block_name'),
        supabase.from('hostel_rooms').select('*, hostel:hostels(name), block:hostel_blocks(block_name)').order('room_number'),
        supabase
          .from('hostel_allocations')
          .select('*, student:students(student_code, profile:profiles(full_name)), hostel:hostels(name), room:hostel_rooms(room_number)')
          .order('created_at', { ascending: false }),
        supabase
          .from('hostel_visitors')
          .select('*, hostel:hostels(name), student:students(student_code, profile:profiles(full_name))')
          .order('check_in_at', { ascending: false })
          .limit(100),
        listAcademicYears(),
        canManage
          ? supabase.from('students').select('id, student_code, profile:profiles(full_name)').is('deleted_at', null).limit(300)
          : Promise.resolve({ data: [] }),
      ]);

      setHostels(hRes.data || []);
      setBlocks(bRes.data || []);
      setRooms(rRes.data || []);
      setAllocations(aRes.data || []);
      setVisitors(vRes.data || []);
      setYears(yrs);
      setStudents(stuRes.data || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [canManage, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveHostel = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('hostels').insert(hostelForm);
    if (error) toast.error(error.message);
    else {
      toast.success('Hostel added.');
      setHostelOpen(false);
      loadAll();
    }
  };

  const handleSaveBlock = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('hostel_blocks').insert({ ...blockForm, floors: Number(blockForm.floors) });
    if (error) toast.error(error.message);
    else {
      toast.success('Hostel block added.');
      setBlockOpen(false);
      loadAll();
    }
  };

  const handleSaveRoom = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('hostel_rooms').insert({
      ...roomForm,
      block_id: roomForm.block_id || null,
      floor_number: Number(roomForm.floor_number),
      capacity: Number(roomForm.capacity),
      semester_fee: Number(roomForm.semester_fee),
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Hostel room created.');
      setRoomOpen(false);
      loadAll();
    }
  };

  const handleAllocateRoom = async (e) => {
    e.preventDefault();
    const room = rooms.find((r) => r.id === allocForm.room_id);
    if (!room) return;
    if (room.occupied_count >= room.capacity) {
      toast.error('Selected room is already at full capacity.');
      return;
    }

    const { error } = await supabase.from('hostel_allocations').insert({
      student_id: allocForm.student_id,
      hostel_id: room.hostel_id,
      room_id: room.id,
      academic_year_id: allocForm.academic_year_id,
      fee_amount: room.semester_fee,
      payment_status: allocForm.payment_status,
      status: 'active',
    });

    if (error) {
      toast.error(error.message);
      return;
    }

    await supabase
      .from('hostel_rooms')
      .update({ occupied_count: room.occupied_count + 1 })
      .eq('id', room.id);

    toast.success('Room allocated to student.');
    setAllocOpen(false);
    loadAll();
  };

  const handleLogVisitor = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('hostel_visitors').insert({
      ...visitorForm,
      recorded_by: profile?.id,
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Visitor check-in logged.');
      setVisitorOpen(false);
      loadAll();
    }
  };

  const handleCheckOutVisitor = async (id) => {
    await supabase.from('hostel_visitors').update({ check_out_at: new Date().toISOString() }).eq('id', id);
    toast.success('Visitor checked out.');
    loadAll();
  };

  const exportHostelReport = (type) => {
    if (type === 'excel') {
      exportToExcel({
        sheetName: 'Hostel Allocations',
        filename: 'campuscore_hostel.xlsx',
        columns: [
          { header: 'Student ID', key: 'code', width: 16 },
          { header: 'Student Name', key: 'name', width: 24 },
          { header: 'Hostel', key: 'hostel', width: 20 },
          { header: 'Room', key: 'room', width: 12 },
          { header: 'Fee', key: 'fee', width: 14 },
          { header: 'Payment', key: 'pay', width: 14 },
        ],
        rows: allocations.map((a) => ({
          code: a.student?.student_code || '',
          name: a.student?.profile?.full_name || '',
          hostel: a.hostel?.name || '',
          room: a.room?.room_number || '',
          fee: a.fee_amount,
          pay: a.payment_status,
        })),
      });
    } else {
      generateReportTablePdf({
        title: 'Hostel Occupancy & Allocation Report',
        collegeInfo: settings,
        filename: 'campuscore_hostel.pdf',
        columns: ['Student ID', 'Student', 'Hostel', 'Room', 'Fee', 'Status'],
        rows: allocations.map((a) => [
          a.student?.student_code || '—',
          a.student?.profile?.full_name || '—',
          a.hostel?.name || '—',
          a.room?.room_number || '—',
          formatCurrency(a.fee_amount),
          a.status.toUpperCase(),
        ]),
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hostel & Accommodation Management"
        description="Hostels, blocks, room availability, student room allocations, hostel fees, and visitor logs."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => exportHostelReport('excel')} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
              <Download className="h-3.5 w-3.5" /> Excel
            </button>
            <button type="button" onClick={() => exportHostelReport('pdf')} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
              <Download className="h-3.5 w-3.5" /> PDF
            </button>
            {canManage && (
              <>
                <button type="button" onClick={() => setHostelOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
                  <Plus className="h-3.5 w-3.5" /> Hostel
                </button>
                <button type="button" onClick={() => { setBlockForm({ hostel_id: hostels[0]?.id || '', block_name: 'Block A', floors: 3 }); setBlockOpen(true); }} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
                  <Plus className="h-3.5 w-3.5" /> Block
                </button>
                <button type="button" onClick={() => { setRoomForm({ hostel_id: hostels[0]?.id || '', block_id: '', room_number: '', floor_number: 1, room_type: 'shared', capacity: 2, semester_fee: 18000 }); setRoomOpen(true); }} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
                  <Plus className="h-3.5 w-3.5" /> Room
                </button>
                <button type="button" onClick={() => { setVisitorForm({ hostel_id: hostels[0]?.id || '', student_id: students[0]?.id || '', visitor_name: '', relation: 'Parent', visitor_phone: '', id_proof_no: '' }); setVisitorOpen(true); }} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
                  <UserCheck className="h-3.5 w-3.5" /> Log Visitor
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAllocForm({ student_id: students[0]?.id || '', room_id: rooms.find((r) => r.occupied_count < r.capacity)?.id || '', academic_year_id: currentAcademicYear?.id || years[0]?.id || '', payment_status: 'unpaid' });
                    setAllocOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
                >
                  <BedDouble className="h-4 w-4" /> Allocate Room
                </button>
              </>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        {[
          { id: 'rooms', label: `Rooms & Availability (${rooms.length})` },
          { id: 'allocations', label: `Allocations (${allocations.length})` },
          { id: 'hostels', label: `Hostels & Blocks (${hostels.length})` },
          { id: 'visitors', label: `Visitor Register (${visitors.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
              tab === t.id ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'rooms' && (
        <DataTable
          loading={loading}
          data={rooms}
          totalCount={rooms.length}
          columns={[
            { id: 'h', header: 'Hostel / Block', cell: ({ row }) => `${row.original.hostel?.name} ${row.original.block ? `(${row.original.block.block_name})` : ''}` },
            { accessorKey: 'room_number', header: 'Room #' },
            { accessorKey: 'room_type', header: 'Type' },
            { id: 'occ', header: 'Occupancy', cell: ({ row }) => `${row.original.occupied_count} / ${row.original.capacity}` },
            { accessorKey: 'semester_fee', header: 'Fee', cell: ({ row }) => formatCurrency(row.original.semester_fee) },
            {
              id: 'avail',
              header: 'Availability',
              cell: ({ row }) => (
                <StatusBadge
                  status={row.original.occupied_count < row.original.capacity ? 'active' : 'absent'}
                  label={row.original.occupied_count < row.original.capacity ? 'Available' : 'Full'}
                />
              ),
            },
          ]}
        />
      )}

      {tab === 'allocations' && (
        <DataTable
          loading={loading}
          data={allocations}
          totalCount={allocations.length}
          columns={[
            { id: 'stu', header: 'Student', cell: ({ row }) => `${row.original.student?.student_code} — ${row.original.student?.profile?.full_name}` },
            { id: 'room', header: 'Hostel & Room', cell: ({ row }) => `${row.original.hostel?.name} • Room ${row.original.room?.room_number}` },
            { accessorKey: 'check_in_date', header: 'Check-In', cell: ({ row }) => formatDate(row.original.check_in_date) },
            { accessorKey: 'fee_amount', header: 'Fee', cell: ({ row }) => formatCurrency(row.original.fee_amount) },
            { accessorKey: 'payment_status', header: 'Payment', cell: ({ row }) => <StatusBadge status={row.original.payment_status} /> },
            { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
          ]}
        />
      )}

      {tab === 'hostels' && (
        <div className="grid gap-4 md:grid-cols-2">
          {hostels.map((h) => (
            <div key={h.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between">
                <h3 className="text-sm font-bold">{h.name}</h3>
                <StatusBadge status="issued" label={h.hostel_type.toUpperCase()} />
              </div>
              <p className="mt-1 text-xs text-slate-500">Warden: {h.warden_name} ({h.warden_phone})</p>
              <p className="mt-1 text-xs text-slate-500">
                Blocks: {blocks.filter((b) => b.hostel_id === h.id).map((b) => b.block_name).join(', ') || 'None'}
              </p>
            </div>
          ))}
        </div>
      )}

      {tab === 'visitors' && (
        <DataTable
          loading={loading}
          data={visitors}
          totalCount={visitors.length}
          columns={[
            { accessorKey: 'visitor_name', header: 'Visitor' },
            { accessorKey: 'relation', header: 'Relation' },
            { id: 'stu', header: 'Visiting Student', cell: ({ row }) => `${row.original.student?.student_code} — ${row.original.student?.profile?.full_name}` },
            { accessorKey: 'check_in_at', header: 'Check In', cell: ({ row }) => formatDateTime(row.original.check_in_at) },
            {
              id: 'out',
              header: 'Check Out',
              cell: ({ row }) =>
                row.original.check_out_at ? (
                  formatDateTime(row.original.check_out_at)
                ) : canManage ? (
                  <button type="button" onClick={() => handleCheckOutVisitor(row.original.id)} className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-[11px] font-semibold dark:bg-slate-800">
                    <LogOut className="h-3 w-3" /> Check Out
                  </button>
                ) : (
                  'In Campus'
                ),
            },
          ]}
        />
      )}

      <Modal open={hostelOpen} onClose={() => setHostelOpen(false)} title="Create Hostel">
        <form onSubmit={handleSaveHostel} className="space-y-4">
          <FormField label="Hostel Name" required><Input value={hostelForm.name} onChange={(e) => setHostelForm((f) => ({ ...f, name: e.target.value }))} required /></FormField>
          <FormField label="Type"><Select value={hostelForm.hostel_type} onChange={(e) => setHostelForm((f) => ({ ...f, hostel_type: e.target.value }))}><option value="boys">Boys Hostel</option><option value="girls">Girls Hostel</option><option value="coed">Co-Ed Hostel</option></Select></FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Warden Name" required><Input value={hostelForm.warden_name} onChange={(e) => setHostelForm((f) => ({ ...f, warden_name: e.target.value }))} required /></FormField>
            <FormField label="Warden Phone" required><Input value={hostelForm.warden_phone} onChange={(e) => setHostelForm((f) => ({ ...f, warden_phone: e.target.value }))} required /></FormField>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setHostelOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button><button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Save</button></div>
        </form>
      </Modal>

      <Modal open={blockOpen} onClose={() => setBlockOpen(false)} title="Add Hostel Block">
        <form onSubmit={handleSaveBlock} className="space-y-4">
          <FormField label="Hostel" required><Select value={blockForm.hostel_id} onChange={(e) => setBlockForm((f) => ({ ...f, hostel_id: e.target.value }))}>{hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select></FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Block Name" required><Input value={blockForm.block_name} onChange={(e) => setBlockForm((f) => ({ ...f, block_name: e.target.value }))} required /></FormField>
            <FormField label="Floors"><Input type="number" value={blockForm.floors} onChange={(e) => setBlockForm((f) => ({ ...f, floors: e.target.value }))} /></FormField>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setBlockOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button><button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Save</button></div>
        </form>
      </Modal>

      <Modal open={roomOpen} onClose={() => setRoomOpen(false)} title="Add Hostel Room">
        <form onSubmit={handleSaveRoom} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Hostel" required><Select value={roomForm.hostel_id} onChange={(e) => setRoomForm((f) => ({ ...f, hostel_id: e.target.value }))}>{hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select></FormField>
            <FormField label="Block"><Select value={roomForm.block_id} onChange={(e) => setRoomForm((f) => ({ ...f, block_id: e.target.value }))}><option value="">None</option>{blocks.filter((b) => b.hostel_id === roomForm.hostel_id).map((b) => <option key={b.id} value={b.id}>{b.block_name}</option>)}</Select></FormField>
            <FormField label="Room Number" required><Input value={roomForm.room_number} onChange={(e) => setRoomForm((f) => ({ ...f, room_number: e.target.value }))} required /></FormField>
            <FormField label="Room Type"><Select value={roomForm.room_type} onChange={(e) => setRoomForm((f) => ({ ...f, room_type: e.target.value }))}><option value="single">Single</option><option value="shared">Shared</option><option value="dormitory">Dormitory</option></Select></FormField>
            <FormField label="Bed Capacity" required><Input type="number" min={1} value={roomForm.capacity} onChange={(e) => setRoomForm((f) => ({ ...f, capacity: e.target.value }))} /></FormField>
            <FormField label="Semester Fee (INR)" required><Input type="number" value={roomForm.semester_fee} onChange={(e) => setRoomForm((f) => ({ ...f, semester_fee: e.target.value }))} /></FormField>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setRoomOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button><button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Save Room</button></div>
        </form>
      </Modal>

      <Modal open={allocOpen} onClose={() => setAllocOpen(false)} title="Allocate Hostel Room">
        <form onSubmit={handleAllocateRoom} className="space-y-4">
          <FormField label="Student" required><Select value={allocForm.student_id} onChange={(e) => setAllocForm((f) => ({ ...f, student_id: e.target.value }))}>{students.map((s) => <option key={s.id} value={s.id}>{s.student_code} — {s.profile?.full_name}</option>)}</Select></FormField>
          <FormField label="Available Room" required>
            <Select value={allocForm.room_id} onChange={(e) => setAllocForm((f) => ({ ...f, room_id: e.target.value }))} required>
              <option value="">Select available room...</option>
              {rooms.filter((r) => r.occupied_count < r.capacity).map((r) => (
                <option key={r.id} value={r.id}>{r.hostel?.name} • Room {r.room_number} ({r.capacity - r.occupied_count} beds left • {formatCurrency(r.semester_fee)})</option>
              ))}
            </Select>
          </FormField>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setAllocOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button><button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Allocate Room</button></div>
        </form>
      </Modal>

      <Modal open={visitorOpen} onClose={() => setVisitorOpen(false)} title="Log Hostel Visitor">
        <form onSubmit={handleLogVisitor} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Hostel"><Select value={visitorForm.hostel_id} onChange={(e) => setVisitorForm((f) => ({ ...f, hostel_id: e.target.value }))}>{hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select></FormField>
            <FormField label="Visiting Student"><Select value={visitorForm.student_id} onChange={(e) => setVisitorForm((f) => ({ ...f, student_id: e.target.value }))}>{students.map((s) => <option key={s.id} value={s.id}>{s.student_code} — {s.profile?.full_name}</option>)}</Select></FormField>
            <FormField label="Visitor Name" required><Input value={visitorForm.visitor_name} onChange={(e) => setVisitorForm((f) => ({ ...f, visitor_name: e.target.value }))} required /></FormField>
            <FormField label="Relation" required><Input value={visitorForm.relation} onChange={(e) => setVisitorForm((f) => ({ ...f, relation: e.target.value }))} required /></FormField>
            <FormField label="Phone" required><Input value={visitorForm.visitor_phone} onChange={(e) => setVisitorForm((f) => ({ ...f, visitor_phone: e.target.value }))} required /></FormField>
            <FormField label="ID Proof No"><Input value={visitorForm.id_proof_no} onChange={(e) => setVisitorForm((f) => ({ ...f, id_proof_no: e.target.value }))} /></FormField>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setVisitorOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button><button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Log Entry</button></div>
        </form>
      </Modal>
    </div>
  );
}
