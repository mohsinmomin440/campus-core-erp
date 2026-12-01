import { useCallback, useEffect, useState } from 'react';
import { BookMarked, BookmarkPlus, Download, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { exportToExcel } from '@/lib/excelUtils';
import { generateReportTablePdf } from '@/lib/pdfGenerator';
import { ROLES } from '@/utils/constants';
import { formatCurrency, formatDate } from '@/utils/formatters';

export function LibraryPage() {
  const { profile, hasRole } = useAuth();
  const { settings } = useSettings();
  const toast = useToast();

  const canManage = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.LIBRARIAN]);

  const [tab, setTab] = useState('catalog');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  const [books, setBooks] = useState([]);
  const [categories, setCategories] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [borrowers, setBorrowers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [bookOpen, setBookOpen] = useState(false);
  const [editingBook, setEditingBook] = useState(null);
  const [bookForm, setBookForm] = useState({
    category_id: '',
    isbn: '',
    title: '',
    author: '',
    publisher: '',
    edition: '',
    total_copies: 5,
    available_copies: 5,
    shelf_location: '',
  });

  const [catOpen, setCatOpen] = useState(false);
  const [catForm, setCatForm] = useState({ name: '', code: '', description: '' });

  const [issueTarget, setIssueTarget] = useState(null);
  const [issueForm, setIssueForm] = useState({ borrower_profile_id: '', due_days: 14, remarks: '' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      let bookQ = supabase
        .from('books')
        .select('*, category:book_categories(id, name, code)')
        .is('deleted_at', null)
        .order('title');
      if (debouncedSearch) {
        bookQ = bookQ.or(`title.ilike.%${debouncedSearch}%,author.ilike.%${debouncedSearch}%,isbn.ilike.%${debouncedSearch}%`);
      }

      const [bkRes, catRes, txRes, resvRes, profRes] = await Promise.all([
        bookQ,
        supabase.from('book_categories').select('*').order('name'),
        supabase
          .from('book_transactions')
          .select('*, book:books(title, isbn), borrower:profiles!book_transactions_borrower_profile_id_fkey(full_name, email)')
          .order('issued_at', { ascending: false })
          .limit(200),
        supabase
          .from('book_reservations')
          .select('*, book:books(title), requester:profiles!book_reservations_requester_profile_id_fkey(full_name, email)')
          .order('reserved_at', { ascending: false }),
        canManage
          ? supabase.from('profiles').select('id, full_name, email').eq('is_active', true).order('full_name').limit(300)
          : Promise.resolve({ data: [] }),
      ]);

      setBooks(bkRes.data || []);
      setCategories(catRes.data || []);
      setTransactions(txRes.data || []);
      setReservations(resvRes.data || []);
      setBorrowers(profRes.data || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [canManage, debouncedSearch, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveBook = async (e) => {
    e.preventDefault();
    const payload = {
      ...bookForm,
      total_copies: Number(bookForm.total_copies),
      available_copies: Number(bookForm.available_copies),
    };
    const { error } = editingBook
      ? await supabase.from('books').update(payload).eq('id', editingBook.id)
      : await supabase.from('books').insert(payload);

    if (error) toast.error(error.message);
    else {
      toast.success(editingBook ? 'Book updated.' : 'Book added to catalog.');
      setBookOpen(false);
      setEditingBook(null);
      loadAll();
    }
  };

  const handleSaveCategory = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('book_categories').insert({ ...catForm, code: catForm.code.toUpperCase() });
    if (error) toast.error(error.message);
    else {
      toast.success('Book category added.');
      setCatOpen(false);
      loadAll();
    }
  };

  const handleIssueBook = async (e) => {
    e.preventDefault();
    if (!issueTarget) return;
    const { error } = await supabase.rpc('issue_library_book', {
      p_book_id: issueTarget.id,
      p_borrower_profile_id: issueForm.borrower_profile_id,
      p_due_days: Number(issueForm.due_days || 14),
      p_remarks: issueForm.remarks || null,
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Book issued successfully.');
      setIssueTarget(null);
      loadAll();
    }
  };

  const handleReturnBook = async (txId) => {
    const { data, error } = await supabase.rpc('return_library_book', {
      p_transaction_id: txId,
      p_fine_per_day: 5,
      p_mark_fine_paid: true,
    });
    if (error) toast.error(error.message);
    else {
      toast.success(
        Number(data.fine_amount) > 0
          ? `Returned with overdue fine of ${formatCurrency(data.fine_amount)}.`
          : 'Book returned on time!'
      );
      loadAll();
    }
  };

  const handleReserve = async (book) => {
    const { error } = await supabase.from('book_reservations').insert({
      book_id: book.id,
      requester_profile_id: profile?.id,
      status: 'active',
    });
    if (error) toast.error(error.message);
    else {
      toast.success(`Reserved "${book.title}" for 48 hours.`);
      loadAll();
    }
  };

  const exportLibraryReport = (type) => {
    if (type === 'excel') {
      exportToExcel({
        sheetName: 'Library Catalog',
        filename: 'campuscore_library_report.xlsx',
        columns: [
          { header: 'ISBN', key: 'isbn', width: 18 },
          { header: 'Title', key: 'title', width: 32 },
          { header: 'Author', key: 'author', width: 22 },
          { header: 'Category', key: 'cat', width: 18 },
          { header: 'Available', key: 'avail', width: 12 },
          { header: 'Total', key: 'tot', width: 12 },
        ],
        rows: books.map((b) => ({
          isbn: b.isbn || '',
          title: b.title,
          author: b.author,
          cat: b.category?.name || '',
          avail: b.available_copies,
          tot: b.total_copies,
        })),
      });
    } else {
      generateReportTablePdf({
        title: 'Library Circulation & Inventory Report',
        collegeInfo: settings,
        filename: 'campuscore_library_report.pdf',
        columns: ['ISBN', 'Title', 'Author', 'Category', 'Available / Total', 'Shelf'],
        rows: books.map((b) => [
          b.isbn || '—',
          b.title,
          b.author,
          b.category?.code || '—',
          `${b.available_copies} / ${b.total_copies}`,
          b.shelf_location || '—',
        ]),
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Library Management"
        description="Manage books, ISBNs, categories, circulation issue/return, reservations, overdue fines, and library reports."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => exportLibraryReport('excel')} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
              <Download className="h-3.5 w-3.5" /> Excel
            </button>
            <button type="button" onClick={() => exportLibraryReport('pdf')} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
              <Download className="h-3.5 w-3.5" /> PDF
            </button>
            {canManage && (
              <>
                <button type="button" onClick={() => setCatOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold dark:border-slate-700">
                  <Plus className="h-3.5 w-3.5" /> Category
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingBook(null);
                    setBookForm({ category_id: categories[0]?.id || '', isbn: '', title: '', author: '', publisher: '', edition: '', total_copies: 5, available_copies: 5, shelf_location: 'A-1' });
                    setBookOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
                >
                  <Plus className="h-4 w-4" /> Add Book
                </button>
              </>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        {[
          { id: 'catalog', label: `Book Catalog (${books.length})` },
          { id: 'transactions', label: `Issued & Returned (${transactions.length})` },
          { id: 'reservations', label: `Reservations (${reservations.length})` },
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

      {tab === 'catalog' && (
        <DataTable
          loading={loading}
          data={books}
          totalCount={books.length}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search by title, author, or ISBN..."
          columns={[
            {
              id: 'book',
              header: 'Book Title & Author',
              cell: ({ row }) => (
                <div>
                  <p className="font-semibold">{row.original.title}</p>
                  <p className="text-[11px] text-slate-500">{row.original.author} • ISBN: {row.original.isbn || '—'}</p>
                </div>
              ),
            },
            { id: 'cat', header: 'Category', cell: ({ row }) => row.original.category?.name || '—' },
            { accessorKey: 'shelf_location', header: 'Shelf' },
            { id: 'stock', header: 'Stock (Avail / Total)', cell: ({ row }) => `${row.original.available_copies} / ${row.original.total_copies}` },
            {
              id: 'actions',
              header: 'Actions',
              cell: ({ row }) => (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleReserve(row.original)}
                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-50 dark:border-slate-700"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" /> Reserve
                  </button>
                  {canManage && row.original.available_copies > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setIssueTarget(row.original);
                        setIssueForm({ borrower_profile_id: borrowers[0]?.id || '', due_days: 14, remarks: '' });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      <BookMarked className="h-3.5 w-3.5" /> Issue
                    </button>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      onClick={async () => {
                        await supabase.from('books').update({ deleted_at: new Date().toISOString() }).eq('id', row.original.id);
                        toast.success('Book removed from active catalog.');
                        loadAll();
                      }}
                      className="rounded p-1 text-rose-600 hover:bg-rose-50"
                      title="Delete Book"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {tab === 'transactions' && (
        <DataTable
          loading={loading}
          data={transactions}
          totalCount={transactions.length}
          columns={[
            { id: 'book', header: 'Book', cell: ({ row }) => row.original.book?.title },
            { id: 'borrower', header: 'Borrower', cell: ({ row }) => `${row.original.borrower?.full_name} (${row.original.borrower?.email})` },
            { accessorKey: 'issued_at', header: 'Issued', cell: ({ row }) => formatDate(row.original.issued_at) },
            { accessorKey: 'due_at', header: 'Due Date', cell: ({ row }) => formatDate(row.original.due_at) },
            { accessorKey: 'fine_amount', header: 'Fine', cell: ({ row }) => formatCurrency(row.original.fine_amount) },
            {
              id: 'status',
              header: 'Status',
              cell: ({ row }) => {
                const isOverdue = row.original.status === 'issued' && new Date(row.original.due_at) < new Date();
                return <StatusBadge status={isOverdue ? 'overdue' : row.original.status} />;
              },
            },
            ...(canManage
              ? [
                  {
                    id: 'ret',
                    header: 'Return',
                    cell: ({ row }) =>
                      row.original.status === 'issued' ? (
                        <button
                          type="button"
                          onClick={() => handleReturnBook(row.original.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          <RotateCcw className="h-3 w-3" /> Mark Returned
                        </button>
                      ) : (
                        formatDate(row.original.returned_at)
                      ),
                  },
                ]
              : []),
          ]}
        />
      )}

      {tab === 'reservations' && (
        <DataTable
          loading={loading}
          data={reservations}
          totalCount={reservations.length}
          columns={[
            { id: 'book', header: 'Book', cell: ({ row }) => row.original.book?.title },
            { id: 'req', header: 'Requested By', cell: ({ row }) => row.original.requester?.full_name },
            { accessorKey: 'reserved_at', header: 'Reserved At', cell: ({ row }) => formatDate(row.original.reserved_at) },
            { accessorKey: 'expires_at', header: 'Expires', cell: ({ row }) => formatDate(row.original.expires_at) },
            { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
          ]}
        />
      )}

      <Modal open={bookOpen} onClose={() => setBookOpen(false)} title="Add Book to Catalog">
        <form onSubmit={handleSaveBook} className="space-y-4">
          <FormField label="Category" required>
            <Select value={bookForm.category_id} onChange={(e) => setBookForm((f) => ({ ...f, category_id: e.target.value }))} required>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Title" required><Input value={bookForm.title} onChange={(e) => setBookForm((f) => ({ ...f, title: e.target.value }))} required /></FormField>
            <FormField label="Author" required><Input value={bookForm.author} onChange={(e) => setBookForm((f) => ({ ...f, author: e.target.value }))} required /></FormField>
            <FormField label="ISBN"><Input value={bookForm.isbn} onChange={(e) => setBookForm((f) => ({ ...f, isbn: e.target.value }))} /></FormField>
            <FormField label="Shelf Location"><Input value={bookForm.shelf_location} onChange={(e) => setBookForm((f) => ({ ...f, shelf_location: e.target.value }))} /></FormField>
            <FormField label="Total Copies" required><Input type="number" min={1} value={bookForm.total_copies} onChange={(e) => setBookForm((f) => ({ ...f, total_copies: e.target.value, available_copies: e.target.value }))} /></FormField>
            <FormField label="Publisher"><Input value={bookForm.publisher} onChange={(e) => setBookForm((f) => ({ ...f, publisher: e.target.value }))} /></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBookOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Save Book</button>
          </div>
        </form>
      </Modal>

      <Modal open={catOpen} onClose={() => setCatOpen(false)} title="Create Book Category">
        <form onSubmit={handleSaveCategory} className="space-y-4">
          <FormField label="Code" required><Input placeholder="CS-IT" value={catForm.code} onChange={(e) => setCatForm((f) => ({ ...f, code: e.target.value }))} required /></FormField>
          <FormField label="Category Name" required><Input value={catForm.name} onChange={(e) => setCatForm((f) => ({ ...f, name: e.target.value }))} required /></FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCatOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Save Category</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(issueTarget)} onClose={() => setIssueTarget(null)} title={`Issue Book — ${issueTarget?.title || ''}`}>
        <form onSubmit={handleIssueBook} className="space-y-4">
          <FormField label="Borrower (Student / Faculty)" required>
            <Select value={issueForm.borrower_profile_id} onChange={(e) => setIssueForm((f) => ({ ...f, borrower_profile_id: e.target.value }))} required>
              {borrowers.map((b) => <option key={b.id} value={b.id}>{b.full_name} ({b.email})</option>)}
            </Select>
          </FormField>
          <FormField label="Loan Duration (Days)" required>
            <Input type="number" min={1} max={90} value={issueForm.due_days} onChange={(e) => setIssueForm((f) => ({ ...f, due_days: e.target.value }))} required />
          </FormField>
          <FormField label="Remarks"><Input value={issueForm.remarks} onChange={(e) => setIssueForm((f) => ({ ...f, remarks: e.target.value }))} /></FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setIssueTarget(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Confirm Issue</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
