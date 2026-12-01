import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatCurrency, formatDate, formatTime } from '@/utils/formatters';

const PRIMARY_NAVY = [30, 58, 138];
const SLATE_DARK = [15, 23, 42];
const SLATE_MUTED = [100, 116, 139];

function drawHeader(doc, collegeName, subtitle) {
  doc.setFillColor(...PRIMARY_NAVY);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text(collegeName || 'CampusCore ERP Institution', 14, 12);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(subtitle, 14, 20);
  doc.setTextColor(...SLATE_DARK);
}

export function generateStudentIdCardPdf({ student, collegeInfo }) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [85.6, 54] });

  doc.setFillColor(...PRIMARY_NAVY);
  doc.rect(0, 0, 85.6, 14, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text(collegeInfo?.college_name || 'CAMPUSCORE COLLEGE', 4, 6.5);
  doc.setFontSize(6);
  doc.setFont('helvetica', 'normal');
  doc.text('OFFICIAL STUDENT IDENTITY CARD', 4, 11);

  doc.setFillColor(241, 245, 249);
  doc.roundedRect(4, 17, 18, 22, 1.5, 1.5, 'F');
  doc.setTextColor(...SLATE_MUTED);
  doc.setFontSize(6);
  doc.text('PHOTO', 9.2, 29);

  doc.setTextColor(...SLATE_DARK);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text(student?.profile?.full_name || student?.full_name || 'Student Name', 25, 21);

  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`ID: ${student?.student_code || 'N/A'}`, 25, 26);
  doc.text(`Adm No: ${student?.admission_number || 'N/A'}`, 25, 30);
  doc.text(`Course: ${student?.course?.code || student?.course_name || 'N/A'}`, 25, 34);
  doc.text(`Dept: ${student?.department?.name || student?.department_name || 'N/A'}`, 25, 38);
  doc.text(`Roll: ${student?.roll_number || '—'}  |  Batch: ${student?.batch || '—'}`, 25, 42);

  doc.setDrawColor(203, 213, 225);
  doc.line(4, 46, 81.6, 46);
  doc.setFontSize(5.5);
  doc.setTextColor(...SLATE_MUTED);
  doc.text(collegeInfo?.college_address || 'CampusCore ERP Verified Academic Credential', 4, 50);

  doc.save(`ID_Card_${student?.student_code || 'student'}.pdf`);
}

export function generateFeeReceiptPdf({ payment, studentFee, student, collegeInfo }) {
  const doc = new jsPDF();
  drawHeader(doc, collegeInfo?.college_name, 'OFFICIAL FEE PAYMENT RECEIPT');

  doc.setFontSize(10);
  doc.setTextColor(...SLATE_DARK);
  doc.text(`Receipt No: ${payment?.receipt_no || '—'}`, 14, 38);
  doc.text(`Payment Date: ${formatDate(payment?.payment_date)}`, 140, 38);
  doc.text(`Status: ${String(payment?.status || '').toUpperCase()}`, 140, 44);

  doc.setDrawColor(226, 232, 240);
  doc.line(14, 48, 196, 48);

  autoTable(doc, {
    startY: 53,
    head: [['Student & Fee Particulars', 'Details']],
    body: [
      ['Student Name', student?.profile?.full_name || '—'],
      ['Student Code / Roll No', `${student?.student_code || '—'} / ${student?.roll_number || '—'}`],
      ['Course & Semester', `${student?.course?.name || '—'} (${studentFee?.semester?.name || '—'})`],
      ['Payment Mode', String(payment?.payment_mode || '').replace(/_/g, ' ').toUpperCase()],
      ['Transaction / Reference No', payment?.reference_no || 'Counter Cash Receipt'],
      ['Amount Paid', formatCurrency(payment?.amount)],
      ['Total Net Fee', formatCurrency(studentFee?.net_payable)],
      ['Total Paid to Date', formatCurrency(studentFee?.paid_amount)],
      [
        'Remaining Balance',
        formatCurrency(Math.max(0, Number(studentFee?.net_payable || 0) - Number(studentFee?.paid_amount || 0))),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: PRIMARY_NAVY },
    styles: { fontSize: 9.5, cellPadding: 3 },
  });

  const finalY = doc.lastAutoTable.finalY + 14;
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_MUTED);
  doc.text('This is a system-generated receipt verified by the College Accounts Office.', 14, finalY);
  doc.text('Authorized Signatory', 160, finalY + 12);

  doc.save(`Fee_Receipt_${payment?.receipt_no || 'receipt'}.pdf`);
}

export function generateMarksheetPdf({ student, examination, result, marks = [], collegeInfo }) {
  const doc = new jsPDF();
  drawHeader(
    doc,
    collegeInfo?.college_name,
    `STATEMENT OF MARKS — ${examination?.name || 'EXAMINATION'}`
  );

  doc.setFontSize(10);
  doc.text(`Student Name: ${student?.profile?.full_name || '—'}`, 14, 38);
  doc.text(`Student ID: ${student?.student_code || '—'}`, 14, 44);
  doc.text(`Course: ${student?.course?.name || '—'}`, 14, 50);
  doc.text(`Semester: ${result?.semester?.name || '—'}`, 125, 38);
  doc.text(`Roll No: ${student?.roll_number || '—'}`, 125, 44);
  doc.text(`Result Date: ${formatDate(result?.published_at || new Date())}`, 125, 50);

  autoTable(doc, {
    startY: 58,
    head: [['Subject Code', 'Subject Name', 'Internal', 'External', 'Practical', 'Assign.', 'Total', 'Max', 'Status']],
    body: marks.map((m) => [
      m.exam_subject?.subject?.code || '—',
      m.exam_subject?.subject?.name || '—',
      m.internal_marks ?? 0,
      m.external_marks ?? 0,
      m.practical_marks ?? 0,
      m.assignment_marks ?? 0,
      m.is_absent ? 'AB' : m.total_marks ?? 0,
      m.exam_subject?.max_marks ?? 100,
      m.is_absent ? 'ABSENT' : Number(m.total_marks) >= Number(m.exam_subject?.passing_marks || 40) ? 'PASS' : 'FAIL',
    ]),
    theme: 'striped',
    headStyles: { fillColor: PRIMARY_NAVY, fontSize: 8.5 },
    styles: { fontSize: 8.5 },
  });

  const y = doc.lastAutoTable.finalY + 10;
  autoTable(doc, {
    startY: y,
    head: [['Total Marks', 'Percentage', 'SGPA', 'CGPA', 'Grade', 'Backlogs', 'Final Result']],
    body: [[
      `${result?.total_obtained ?? 0} / ${result?.total_max ?? 0}`,
      `${Number(result?.percentage ?? 0).toFixed(2)}%`,
      result?.sgpa ?? '0.00',
      result?.cgpa ?? '0.00',
      result?.grade || '—',
      result?.backlog_count ?? 0,
      String(result?.status || '').toUpperCase(),
    ]],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], fontSize: 8.5 },
    styles: { fontSize: 9, halign: 'center' },
  });

  doc.save(`Marksheet_${student?.student_code || 'student'}.pdf`);
}

export function generateTimetablePdf({ title, entries = [], collegeInfo }) {
  const doc = new jsPDF({ orientation: 'landscape' });
  drawHeader(doc, collegeInfo?.college_name, title || 'ACADEMIC TIMETABLE');

  const dayNames = { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday' };

  autoTable(doc, {
    startY: 36,
    head: [['Day', 'Time Slot', 'Subject', 'Faculty', 'Room', 'Type', 'Section']],
    body: entries.map((row) => [
      dayNames[row.day_of_week] || row.day_of_week,
      `${formatTime(row.start_time)} - ${formatTime(row.end_time)}`,
      `${row.subject?.code || ''} ${row.subject?.name || '—'}`,
      row.faculty?.profile?.full_name || '—',
      row.classroom?.room_code || '—',
      String(row.slot_type || 'lecture').toUpperCase(),
      row.section || 'A',
    ]),
    theme: 'grid',
    headStyles: { fillColor: PRIMARY_NAVY },
    styles: { fontSize: 9 },
  });

  doc.save(`Timetable_${Date.now()}.pdf`);
}

export function generateEventCertificatePdf({ certificate, participantName, eventTitle, eventDate, collegeInfo }) {
  const doc = new jsPDF({ orientation: 'landscape' });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();

  doc.setDrawColor(...PRIMARY_NAVY);
  doc.setLineWidth(3);
  doc.rect(10, 10, w - 20, h - 20);
  doc.setLineWidth(0.7);
  doc.rect(14, 14, w - 28, h - 28);

  doc.setTextColor(...PRIMARY_NAVY);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(collegeInfo?.college_name || 'CAMPUSCORE INSTITUTION', w / 2, 34, { align: 'center' });

  doc.setFontSize(26);
  doc.text('CERTIFICATE OF PARTICIPATION', w / 2, 58, { align: 'center' });

  doc.setTextColor(...SLATE_DARK);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'normal');
  doc.text('This is to proudly certify that', w / 2, 80, { align: 'center' });

  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.text(participantName || 'Participant Name', w / 2, 96, { align: 'center' });

  doc.setFontSize(12);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `has participated in "${eventTitle || 'College Event'}" held on ${formatDate(eventDate)}.`,
    w / 2,
    114,
    { align: 'center' }
  );

  doc.setFontSize(9.5);
  doc.setTextColor(...SLATE_MUTED);
  doc.text(`Certificate ID: ${certificate?.certificate_no || 'CERT-001'}`, 26, h - 26);
  doc.text(`Issued: ${formatDate(certificate?.issued_at || new Date())}`, w - 26, h - 26, { align: 'right' });

  doc.save(`Certificate_${certificate?.certificate_no || 'event'}.pdf`);
}

export function generateReportTablePdf({ title, subtitle, columns = [], rows = [], collegeInfo, filename = 'report.pdf' }) {
  const doc = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait' });
  drawHeader(doc, collegeInfo?.college_name, `${title}${subtitle ? ` — ${subtitle}` : ''}`);

  autoTable(doc, {
    startY: 36,
    head: [columns],
    body: rows,
    theme: 'striped',
    headStyles: { fillColor: PRIMARY_NAVY, fontSize: 8.5 },
    styles: { fontSize: 8 },
  });

  doc.save(filename);
}
