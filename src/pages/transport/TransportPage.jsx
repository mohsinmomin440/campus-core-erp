import { useCallback, useEffect, useState } from 'react';
import { Bus, Download, MapPin, Plus } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { listAcademicYears } from '@/services/academicService';
import { getSignedUrl, uploadToBucket } from '@/services/storageService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select } from '@/components/forms/FormFields';
import { FileUpload } from '@/components/forms/FileUpload';
import { DataTable } from '@/components/tables/DataTable';
import { exportToExcel } from '@/lib/excelUtils';
import { generateReportTablePdf } from '@/lib/pdfGenerator';
import { ROLES, STORAGE_BUCKETS } from '@/utils/constants';
import { formatCurrency, formatDate, formatTime } from '@/utils/formatters';

export function TransportPage() {
  const { hasRole } = useAuth();
  const { settings, currentAcademicYear } = useSettings();
  const toast = useToast();

  const canManage = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);

  const [tab, setTab] = useState('routes');
  const [vehicles, setVehicles] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [stops, setStops] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [students, setStudents] = useState([]);
  const [years, setYears] = useState([]);
  const [loading, setLoading] = useState(true);

  const [vehicleOpen, setVehicleOpen] = useState(false);
  const [docFile, setDocFile] = useState(null);
  const [vehicleForm, setVehicleForm] = useState({
    vehicle_number: '',
    vehicle_type: 'bus',
    model: '',
    capacity: 40,
    driver_name: '',
    driver_phone: '',
    driver_license_no: '',
    insurance_expiry: '',
    fitness_expiry: '',
  });

  const [routeOpen, setRouteOpen] = useState(false);
  const [routeForm, setRouteForm] = useState({ route_code: '', route_name: '', vehicle_id: '', semester_fee: 4500 });

  const [stopOpen, setStopOpen] = useState(false);
  const [stopForm, setStopForm] = useState({ route_id: '', stop_name: '', pickup_time: '07:30', drop_time: '16:30', stop_order: 1 });

  const [allocOpen, setAllocOpen] = useState(false);
  const [allocForm, setAllocForm] = useState({ student_id: '', route_id: '', stop_id: '', academic_year_id: '', payment_status: 'unpaid' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [vRes, rRes, sRes, aRes, yrs, stuRes] = await Promise.all([
        supabase.from('transport_vehicles').select('*').order('vehicle_number'),
        supabase.from('transport_routes').select('*, vehicle:transport_vehicles(vehicle_number, capacity, driver_name)').order('route_code'),
        supabase.from('transport_stops').select('*, route:transport_routes(route_code, route_name)').order('stop_order'),
        supabase
          .from('student_transport')
          .select('*, student:students(student_code, profile:profiles(full_name)), route:transport_routes(route_code, route_name), stop:transport_stops(stop_name)')
          .order('created_at', { ascending: false }),
        listAcademicYears(),
        canManage
          ? supabase.from('students').select('id, student_code, profile:profiles(full_name)').is('deleted_at', null).limit(300)
          : Promise.resolve({ data: [] }),
      ]);
      setVehicles(vRes.data || []);
      setRoutes(rRes.data || []);
      setStops(sRes.data || []);
      setAllocations(aRes.data || []);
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

  const handleSaveVehicle = async (e) => {
    e.preventDefault();
    try {
      let documentPath = null;
      if (docFile) {
        documentPath = await uploadToBucket({
          bucket: STORAGE_BUCKETS.VEHICLE_DOCUMENTS,
          folder: vehicleForm.vehicle_number,
          file: docFile,
        });
      }
      const { error } = await supabase.from('transport_vehicles').insert({
        ...vehicleForm,
        capacity: Number(vehicleForm.capacity),
        insurance_expiry: vehicleForm.insurance_expiry || null,
        fitness_expiry: vehicleForm.fitness_expiry || null,
        document_path: documentPath,
      });
      if (error) throw error;
      toast.success('Vehicle & driver registered.');
      setVehicleOpen(false);
      setDocFile(null);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSaveRoute = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('transport_routes').insert({
      ...routeForm,
      vehicle_id: routeForm.vehicle_id || null,
      semester_fee: Number(routeForm.semester_fee || 0),
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Route created.');
      setRouteOpen(false);
      loadAll();
    }
  };

  const handleSaveStop = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('transport_stops').insert({
      ...stopForm,
      stop_order: Number(stopForm.stop_order),
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Bus stop added.');
      setStopOpen(false);
      loadAll();
    }
  };

  const handleAllocateStudent = async (e) => {
    e.preventDefault();
    const selectedRoute = routes.find((r) => r.id === allocForm.route_id);
    if (selectedRoute?.vehicle?.capacity) {
      const currentCount = allocations.filter((a) => a.route_id === selectedRoute.id && a.status === 'active').length;
      if (currentCount >= selectedRoute.vehicle.capacity) {
        toast.error(`Vehicle capacity (${selectedRoute.vehicle.capacity}) reached for this route.`);
        return;
      }
    }

    const { error } = await supabase.from('student_transport').insert({
      ...allocForm,
      stop_id: allocForm.stop_id || null,
      fee_amount: selectedRoute?.semester_fee || 0,
      status: 'active',
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Student assigned to transport route.');
      setAllocOpen(false);
      loadAll();
    }
  };

  const exportTransportReport = (type) => {
    if (type === 'excel') {
      exportToExcel({
        sheetName: 'Transport',
        filename: 'campuscore_transport.xlsx',
        columns: [
          { header: 'Student ID', key: 'code', width: 16 },
          { header: 'Name', key: 'name', width: 24 },
          { header: 'Route', key: 'route', width: 22 },
          { header: 'Stop', key: 'stop', width: 20 },
          { header: 'Fee', key: 'fee', width: 14 },
          { header: 'Payment', key: 'pay', width: 14 },
        ],
        rows: allocations.map((a) => ({
          code: a.student?.student_code || '',
          name: a.student?.profile?.full_name || '',
          route: `${a.route?.route_code || ''} ${a.route?.route_name || ''}`,
          stop: a.stop?.stop_name || '',
          fee: a.fee_amount,
          pay: a.payment_status,
        })),
      });
    } else {
      generateReportTablePdf({
        title: 'Transport Allocations Report',
        collegeInfo: settings,
        filename: 'campuscore_transport.pdf',
        columns: ['Student ID', 'Student', 'Route', 'Stop', 'Fee', 'Payment'],
        rows: allocations.map((a) => [
          a.student?.student_code || '—',
          a.student?.profile?.full_name || '—',
          a.route?.route_name || '—',
          a.stop?.stop_name || '—',
          formatCurrency(a.fee_amount),
          a.payment_status.toUpperCase(),
        ]),
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transport & Fleet Management"
        description="Vehicles, drivers, document records, routes, bus stops, capacity-checked student allocations, and transport fee tracking."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => exportTransportReport('excel')} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
              <Download className="h-3.5 w-3.5" /> Excel
            </button>
            <button type="button" onClick={() => exportTransportReport('pdf')} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
              <Download className="h-3.5 w-3.5" /> PDF
            </button>
            {canManage && (
              <>
                <button type="button" onClick={() => setVehicleOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
                  <Plus className="h-3.5 w-3.5" /> Vehicle
                </button>
                <button type="button" onClick={() => setRouteOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
                  <Plus className="h-3.5 w-3.5" /> Route
                </button>
                <button type="button" onClick={() => setStopOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
                  <Plus className="h-3.5 w-3.5" /> Stop
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAllocForm({
                      student_id: students[0]?.id || '',
                      route_id: routes[0]?.id || '',
                      stop_id: '',
                      academic_year_id: currentAcademicYear?.id || years[0]?.id || '',
                      payment_status: 'unpaid',
                    });
                    setAllocOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
                >
                  <Plus className="h-4 w-4" /> Allocate Student
                </button>
              </>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        {[
          { id: 'routes', label: `Routes (${routes.length})` },
          { id: 'stops', label: `Bus Stops (${stops.length})` },
          { id: 'vehicles', label: `Vehicles & Drivers (${vehicles.length})` },
          { id: 'allocations', label: `Student Allocations (${allocations.length})` },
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

      {tab === 'routes' && (
        <DataTable
          loading={loading}
          data={routes}
          totalCount={routes.length}
          columns={[
            { accessorKey: 'route_code', header: 'Code' },
            { accessorKey: 'route_name', header: 'Route Name' },
            { id: 'veh', header: 'Assigned Vehicle', cell: ({ row }) => row.original.vehicle ? `${row.original.vehicle.vehicle_number} (${row.original.vehicle.capacity} seats)` : 'Unassigned' },
            { id: 'drv', header: 'Driver', cell: ({ row }) => row.original.vehicle?.driver_name || '—' },
            { accessorKey: 'semester_fee', header: 'Semester Fee', cell: ({ row }) => formatCurrency(row.original.semester_fee) },
            { accessorKey: 'is_active', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.is_active ? 'active' : 'inactive'} /> },
          ]}
        />
      )}

      {tab === 'stops' && (
        <DataTable
          loading={loading}
          data={stops}
          totalCount={stops.length}
          columns={[
            { id: 'rt', header: 'Route', cell: ({ row }) => `${row.original.route?.route_code} — ${row.original.route?.route_name}` },
            { accessorKey: 'stop_order', header: 'Order' },
            { accessorKey: 'stop_name', header: 'Stop Name' },
            { accessorKey: 'pickup_time', header: 'Pickup', cell: ({ row }) => formatTime(row.original.pickup_time) },
            { accessorKey: 'drop_time', header: 'Drop', cell: ({ row }) => formatTime(row.original.drop_time) },
          ]}
        />
      )}

      {tab === 'vehicles' && (
        <DataTable
          loading={loading}
          data={vehicles}
          totalCount={vehicles.length}
          columns={[
            { accessorKey: 'vehicle_number', header: 'Vehicle No' },
            { accessorKey: 'vehicle_type', header: 'Type' },
            { accessorKey: 'capacity', header: 'Capacity' },
            { id: 'drv', header: 'Driver', cell: ({ row }) => `${row.original.driver_name} (${row.original.driver_phone})` },
            { accessorKey: 'insurance_expiry', header: 'Insurance Exp', cell: ({ row }) => formatDate(row.original.insurance_expiry) },
            {
              id: 'doc',
              header: 'Document',
              cell: ({ row }) =>
                row.original.document_path ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const url = await getSignedUrl(STORAGE_BUCKETS.VEHICLE_DOCUMENTS, row.original.document_path);
                      if (url) window.open(url, '_blank', 'noopener,noreferrer');
                    }}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    View RC/Ins
                  </button>
                ) : (
                  '—'
                ),
            },
            { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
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
            { id: 'rt', header: 'Route', cell: ({ row }) => `${row.original.route?.route_code} — ${row.original.route?.route_name}` },
            { id: 'stp', header: 'Stop', cell: ({ row }) => row.original.stop?.stop_name || '—' },
            { accessorKey: 'fee_amount', header: 'Fee', cell: ({ row }) => formatCurrency(row.original.fee_amount) },
            { accessorKey: 'payment_status', header: 'Payment', cell: ({ row }) => <StatusBadge status={row.original.payment_status} /> },
            { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
          ]}
        />
      )}

      <Modal open={vehicleOpen} onClose={() => setVehicleOpen(false)} title="Register Vehicle & Driver" size="lg">
        <form onSubmit={handleSaveVehicle} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Vehicle Number" required><Input placeholder="GJ-01-CC-1001" value={vehicleForm.vehicle_number} onChange={(e) => setVehicleForm((f) => ({ ...f, vehicle_number: e.target.value }))} required /></FormField>
            <FormField label="Type"><Select value={vehicleForm.vehicle_type} onChange={(e) => setVehicleForm((f) => ({ ...f, vehicle_type: e.target.value }))}><option value="bus">Bus</option><option value="minibus">Minibus</option><option value="van">Van</option></Select></FormField>
            <FormField label="Seat Capacity" required><Input type="number" value={vehicleForm.capacity} onChange={(e) => setVehicleForm((f) => ({ ...f, capacity: e.target.value }))} required /></FormField>
            <FormField label="Driver Name" required><Input value={vehicleForm.driver_name} onChange={(e) => setVehicleForm((f) => ({ ...f, driver_name: e.target.value }))} required /></FormField>
            <FormField label="Driver Phone" required><Input value={vehicleForm.driver_phone} onChange={(e) => setVehicleForm((f) => ({ ...f, driver_phone: e.target.value }))} required /></FormField>
            <FormField label="License No" required><Input value={vehicleForm.driver_license_no} onChange={(e) => setVehicleForm((f) => ({ ...f, driver_license_no: e.target.value }))} required /></FormField>
            <FormField label="Insurance Expiry"><Input type="date" value={vehicleForm.insurance_expiry} onChange={(e) => setVehicleForm((f) => ({ ...f, insurance_expiry: e.target.value }))} /></FormField>
            <FormField label="Fitness Expiry"><Input type="date" value={vehicleForm.fitness_expiry} onChange={(e) => setVehicleForm((f) => ({ ...f, fitness_expiry: e.target.value }))} /></FormField>
          </div>
          <FileUpload label="Vehicle RC / Insurance Document" value={docFile} onChange={setDocFile} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setVehicleOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">
              <Bus className="h-3.5 w-3.5" /> Save Vehicle
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={routeOpen} onClose={() => setRouteOpen(false)} title="Create Transport Route">
        <form onSubmit={handleSaveRoute} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Route Code" required><Input placeholder="RT-01" value={routeForm.route_code} onChange={(e) => setRouteForm((f) => ({ ...f, route_code: e.target.value }))} required /></FormField>
            <FormField label="Semester Fee (INR)"><Input type="number" value={routeForm.semester_fee} onChange={(e) => setRouteForm((f) => ({ ...f, semester_fee: e.target.value }))} /></FormField>
          </div>
          <FormField label="Route Name" required><Input placeholder="North Campus — City Center" value={routeForm.route_name} onChange={(e) => setRouteForm((f) => ({ ...f, route_name: e.target.value }))} required /></FormField>
          <FormField label="Assign Vehicle">
            <Select value={routeForm.vehicle_id} onChange={(e) => setRouteForm((f) => ({ ...f, vehicle_id: e.target.value }))}>
              <option value="">Unassigned</option>
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.vehicle_number} ({v.driver_name})</option>)}
            </Select>
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRouteOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Save Route</button>
          </div>
        </form>
      </Modal>

      <Modal open={stopOpen} onClose={() => setStopOpen(false)} title="Add Bus Stop">
        <form onSubmit={handleSaveStop} className="space-y-4">
          <FormField label="Route" required>
            <Select value={stopForm.route_id} onChange={(e) => setStopForm((f) => ({ ...f, route_id: e.target.value }))} required>
              <option value="">Select route...</option>
              {routes.map((r) => <option key={r.id} value={r.id}>{r.route_code} — {r.route_name}</option>)}
            </Select>
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Stop Name" required><Input value={stopForm.stop_name} onChange={(e) => setStopForm((f) => ({ ...f, stop_name: e.target.value }))} required /></FormField>
            <FormField label="Stop Order" required><Input type="number" min={1} value={stopForm.stop_order} onChange={(e) => setStopForm((f) => ({ ...f, stop_order: e.target.value }))} /></FormField>
            <FormField label="Pickup Time"><Input type="time" value={stopForm.pickup_time} onChange={(e) => setStopForm((f) => ({ ...f, pickup_time: e.target.value }))} /></FormField>
            <FormField label="Drop Time"><Input type="time" value={stopForm.drop_time} onChange={(e) => setStopForm((f) => ({ ...f, drop_time: e.target.value }))} /></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setStopOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">
              <MapPin className="h-3.5 w-3.5" /> Add Stop
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={allocOpen} onClose={() => setAllocOpen(false)} title="Allocate Student Transport">
        <form onSubmit={handleAllocateStudent} className="space-y-4">
          <FormField label="Student" required>
            <Select value={allocForm.student_id} onChange={(e) => setAllocForm((f) => ({ ...f, student_id: e.target.value }))} required>
              {students.map((s) => <option key={s.id} value={s.id}>{s.student_code} — {s.profile?.full_name}</option>)}
            </Select>
          </FormField>
          <FormField label="Route" required>
            <Select value={allocForm.route_id} onChange={(e) => setAllocForm((f) => ({ ...f, route_id: e.target.value, stop_id: '' }))} required>
              {routes.map((r) => <option key={r.id} value={r.id}>{r.route_code} — {r.route_name} ({formatCurrency(r.semester_fee)})</option>)}
            </Select>
          </FormField>
          <FormField label="Bus Stop">
            <Select value={allocForm.stop_id} onChange={(e) => setAllocForm((f) => ({ ...f, stop_id: e.target.value }))}>
              <option value="">Select stop...</option>
              {stops.filter((st) => st.route_id === allocForm.route_id).map((st) => (
                <option key={st.id} value={st.id}>{st.stop_name} ({formatTime(st.pickup_time)})</option>
              ))}
            </Select>
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAllocOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Allocate</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
