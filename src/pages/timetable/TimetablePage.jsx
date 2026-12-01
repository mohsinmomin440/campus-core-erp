import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Clock, Download, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import {
  listAcademicYears,
  listCourses,
  listSemesters,
  listSubjects,
} from '@/services/academicService';
import { listAllFacultyCompact } from '@/services/facultyService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { generateTimetablePdf } from '@/lib/pdfGenerator';
import { DAYS_OF_WEEK, ROLES } from '@/utils/constants';
import { formatDate, formatTime } from '@/utils/formatters';

export function TimetablePage() {
  const { hasRole } = useAuth();
  const { settings, currentAcademicYear } = useSettings();
  const toast = useToast();

  const canManage = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD]);

  const [tab, setTab] = useState('schedule');
  const [entries, setEntries] = useState([]);
  const [classrooms, setClassrooms] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [courses, setCourses] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [facultyList, setFacultyList] = useState([]);
  const [years, setYears] = useState([]);
  const [loading, setLoading] = useState(true);

  const [filterSemester, setFilterSemester] = useState('');
  const [slotOpen, setSlotOpen] = useState(false);
  const [slotForm, setSlotForm] = useState({
    academic_year_id: '',
    course_id: '',
    semester_id: '',
    section: 'A',
    subject_id: '',
    faculty_id: '',
    classroom_id: '',
    day_of_week: 1,
    start_time: '09:00',
    end_time: '10:00',
    slot_type: 'lecture',
  });

  const [roomOpen, setRoomOpen] = useState(false);
  const [roomForm, setRoomForm] = useState({ room_code: '', building: 'Main Block', capacity: 60, room_type: 'lecture' });

  const [holidayOpen, setHolidayOpen] = useState(false);
  const [holidayForm, setHolidayForm] = useState({ academic_year_id: '', title: '', holiday_date: '', holiday_type: 'academic', description: '' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ttRes, roomRes, holRes, crs, sems, subs, yrs, facs] = await Promise.all([
        supabase
          .from('timetable')
          .select('*, subject:subjects(code, name), course:courses(code), semester:semesters(name), faculty:faculty(employee_code, profile:profiles(full_name)), classroom:classrooms(room_code, building)')
          .eq('is_active', true)
          .order('day_of_week')
          .order('start_time'),
        supabase.from('classrooms').select('*').order('room_code'),
        supabase.from('holidays').select('*').order('holiday_date'),
        listCourses(),
        listSemesters(),
        listSubjects(),
        listAcademicYears(),
        listAllFacultyCompact().catch(() => []),
      ]);
      setEntries(ttRes.data || []);
      setClassrooms(roomRes.data || []);
      setHolidays(holRes.data || []);
      setCourses(crs);
      setSemesters(sems);
      setSubjects(subs);
      setYears(yrs);
      setFacultyList(facs);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateSlot = async (e) => {
    e.preventDefault();
    try {
      const { data: conflicts, error: cErr } = await supabase.rpc('check_timetable_conflict', {
        p_academic_year_id: slotForm.academic_year_id,
        p_semester_id: slotForm.semester_id,
        p_section: slotForm.section,
        p_faculty_id: slotForm.faculty_id,
        p_classroom_id: slotForm.classroom_id,
        p_day_of_week: Number(slotForm.day_of_week),
        p_start_time: slotForm.start_time,
        p_end_time: slotForm.end_time,
      });
      if (cErr) throw cErr;

      if (conflicts && conflicts.length > 0) {
        const msg = conflicts.map((c) => `${c.conflict_type.toUpperCase()}: ${c.conflict_detail}`).join(' | ');
        toast.error(`Schedule conflict detected! ${msg}`);
        return;
      }

      const { error } = await supabase.from('timetable').insert({
        ...slotForm,
        day_of_week: Number(slotForm.day_of_week),
      });
      if (error) throw error;
      toast.success('Timetable slot scheduled with zero conflicts.');
      setSlotOpen(false);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('classrooms').insert({ ...roomForm, capacity: Number(roomForm.capacity) });
    if (error) toast.error(error.message);
    else {
      toast.success('Classroom added.');
      setRoomOpen(false);
      loadAll();
    }
  };

  const handleCreateHoliday = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('holidays').insert(holidayForm);
    if (error) toast.error(error.message);
    else {
      toast.success('Holiday added to calendar.');
      setHolidayOpen(false);
      loadAll();
    }
  };

  const visibleEntries = filterSemester
    ? entries.filter((e) => e.semester_id === filterSemester)
    : entries;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Timetable & Academic Calendar"
        description="Class, faculty, classroom & lab scheduling with conflict detection, holiday calendar, and PDF exports."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => generateTimetablePdf({ title: 'Academic Timetable', entries: visibleEntries, collegeInfo: settings })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" /> Export PDF
            </button>
            {canManage && (
              <>
                <button type="button" onClick={() => setRoomOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
                  <Plus className="h-3.5 w-3.5" /> Classroom
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHolidayForm({ academic_year_id: currentAcademicYear?.id || years[0]?.id || '', title: '', holiday_date: '', holiday_type: 'academic', description: '' });
                    setHolidayOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" /> Holiday
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSlotForm({
                      academic_year_id: currentAcademicYear?.id || years[0]?.id || '',
                      course_id: courses[0]?.id || '',
                      semester_id: semesters[0]?.id || '',
                      section: 'A',
                      subject_id: subjects[0]?.id || '',
                      faculty_id: facultyList[0]?.id || '',
                      classroom_id: classrooms[0]?.id || '',
                      day_of_week: 1,
                      start_time: '09:00',
                      end_time: '10:00',
                      slot_type: 'lecture',
                    });
                    setSlotOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
                >
                  <Plus className="h-4 w-4" /> Add Slot
                </button>
              </>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        {[
          { id: 'schedule', label: `Weekly Timetable (${visibleEntries.length})` },
          { id: 'classrooms', label: `Classrooms & Labs (${classrooms.length})` },
          { id: 'holidays', label: `Holiday Calendar (${holidays.length})` },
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

      {tab === 'schedule' && (
        <DataTable
          loading={loading}
          data={visibleEntries}
          totalCount={visibleEntries.length}
          filters={
            <select value={filterSemester} onChange={(e) => setFilterSemester(e.target.value)} className="rounded-lg border px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
              <option value="">All Semesters</option>
              {semesters.map((s) => <option key={s.id} value={s.id}>{s.course?.code} • {s.name}</option>)}
            </select>
          }
          columns={[
            {
              accessorKey: 'day_of_week',
              header: 'Day',
              cell: ({ row }) => DAYS_OF_WEEK.find((d) => d.value === row.original.day_of_week)?.label || row.original.day_of_week,
            },
            { id: 'time', header: 'Time', cell: ({ row }) => `${formatTime(row.original.start_time)} – ${formatTime(row.original.end_time)}` },
            { id: 'sub', header: 'Subject', cell: ({ row }) => `${row.original.subject?.code} — ${row.original.subject?.name}` },
            { id: 'cls', header: 'Class', cell: ({ row }) => `${row.original.course?.code} • ${row.original.semester?.name} (Sec ${row.original.section})` },
            { id: 'fac', header: 'Faculty', cell: ({ row }) => row.original.faculty?.profile?.full_name || '—' },
            { id: 'room', header: 'Room', cell: ({ row }) => row.original.classroom?.room_code || '—' },
            { accessorKey: 'slot_type', header: 'Type', cell: ({ row }) => <StatusBadge status="issued" label={row.original.slot_type} /> },
            ...(canManage
              ? [
                  {
                    id: 'del',
                    header: 'Remove',
                    cell: ({ row }) => (
                      <button
                        type="button"
                        onClick={async () => {
                          await supabase.from('timetable').delete().eq('id', row.original.id);
                          toast.success('Slot removed.');
                          loadAll();
                        }}
                        className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}

      {tab === 'classrooms' && (
        <DataTable
          loading={loading}
          data={classrooms}
          totalCount={classrooms.length}
          columns={[
            { accessorKey: 'room_code', header: 'Room Code' },
            { accessorKey: 'building', header: 'Building' },
            { accessorKey: 'room_type', header: 'Type', cell: ({ row }) => <StatusBadge status="active" label={row.original.room_type} /> },
            { accessorKey: 'capacity', header: 'Capacity' },
          ]}
        />
      )}

      {tab === 'holidays' && (
        <DataTable
          loading={loading}
          data={holidays}
          totalCount={holidays.length}
          columns={[
            { accessorKey: 'holiday_date', header: 'Date', cell: ({ row }) => formatDate(row.original.holiday_date) },
            { accessorKey: 'title', header: 'Holiday' },
            { accessorKey: 'holiday_type', header: 'Category', cell: ({ row }) => <StatusBadge status="pending" label={row.original.holiday_type} /> },
            { accessorKey: 'description', header: 'Details' },
          ]}
        />
      )}

      <Modal open={slotOpen} onClose={() => setSlotOpen(false)} title="Schedule Timetable Slot (Conflict-Checked)" size="lg">
        <form onSubmit={handleCreateSlot} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Course"><Select value={slotForm.course_id} onChange={(e) => setSlotForm((f) => ({ ...f, course_id: e.target.value }))}>{courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</Select></FormField>
            <FormField label="Semester"><Select value={slotForm.semester_id} onChange={(e) => setSlotForm((f) => ({ ...f, semester_id: e.target.value }))}>{semesters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></FormField>
            <FormField label="Section"><Input value={slotForm.section} onChange={(e) => setSlotForm((f) => ({ ...f, section: e.target.value }))} /></FormField>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Subject"><Select value={slotForm.subject_id} onChange={(e) => setSlotForm((f) => ({ ...f, subject_id: e.target.value }))}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}</Select></FormField>
            <FormField label="Faculty"><Select value={slotForm.faculty_id} onChange={(e) => setSlotForm((f) => ({ ...f, faculty_id: e.target.value }))}>{facultyList.map((f) => <option key={f.id} value={f.id}>{f.profile?.full_name}</option>)}</Select></FormField>
            <FormField label="Classroom / Lab"><Select value={slotForm.classroom_id} onChange={(e) => setSlotForm((f) => ({ ...f, classroom_id: e.target.value }))}>{classrooms.map((r) => <option key={r.id} value={r.id}>{r.room_code} ({r.room_type})</option>)}</Select></FormField>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <FormField label="Day"><Select value={slotForm.day_of_week} onChange={(e) => setSlotForm((f) => ({ ...f, day_of_week: e.target.value }))}>{DAYS_OF_WEEK.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</Select></FormField>
            <FormField label="Start Time"><Input type="time" value={slotForm.start_time} onChange={(e) => setSlotForm((f) => ({ ...f, start_time: e.target.value }))} required /></FormField>
            <FormField label="End Time"><Input type="time" value={slotForm.end_time} onChange={(e) => setSlotForm((f) => ({ ...f, end_time: e.target.value }))} required /></FormField>
            <FormField label="Type"><Select value={slotForm.slot_type} onChange={(e) => setSlotForm((f) => ({ ...f, slot_type: e.target.value }))}><option value="lecture">Lecture</option><option value="lab">Lab</option><option value="tutorial">Tutorial</option></Select></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSlotOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">
              <Clock className="h-3.5 w-3.5" /> Validate & Save Slot
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={roomOpen} onClose={() => setRoomOpen(false)} title="Add Classroom / Laboratory">
        <form onSubmit={handleCreateRoom} className="space-y-4">
          <FormField label="Room Code" required><Input placeholder="LAB-101" value={roomForm.room_code} onChange={(e) => setRoomForm((f) => ({ ...f, room_code: e.target.value }))} required /></FormField>
          <FormField label="Building" required><Input value={roomForm.building} onChange={(e) => setRoomForm((f) => ({ ...f, building: e.target.value }))} required /></FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Type"><Select value={roomForm.room_type} onChange={(e) => setRoomForm((f) => ({ ...f, room_type: e.target.value }))}><option value="lecture">Lecture Hall</option><option value="lab">Computer / Science Lab</option><option value="seminar">Seminar Room</option></Select></FormField>
            <FormField label="Capacity"><Input type="number" value={roomForm.capacity} onChange={(e) => setRoomForm((f) => ({ ...f, capacity: e.target.value }))} required /></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRoomOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Save Room</button>
          </div>
        </form>
      </Modal>

      <Modal open={holidayOpen} onClose={() => setHolidayOpen(false)} title="Add Holiday">
        <form onSubmit={handleCreateHoliday} className="space-y-4">
          <FormField label="Title" required><Input value={holidayForm.title} onChange={(e) => setHolidayForm((f) => ({ ...f, title: e.target.value }))} required /></FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Date" required><Input type="date" value={holidayForm.holiday_date} onChange={(e) => setHolidayForm((f) => ({ ...f, holiday_date: e.target.value }))} required /></FormField>
            <FormField label="Type"><Select value={holidayForm.holiday_type} onChange={(e) => setHolidayForm((f) => ({ ...f, holiday_type: e.target.value }))}><option value="national">National</option><option value="academic">Academic</option><option value="festival">Festival</option></Select></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setHolidayOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">
              <CalendarDays className="h-3.5 w-3.5" /> Add Holiday
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
