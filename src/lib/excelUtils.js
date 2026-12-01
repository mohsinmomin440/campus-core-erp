import ExcelJS from 'exceljs';

export async function exportToExcel({ sheetName = 'Report', columns = [], rows = [], filename = 'export.xlsx' }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'CampusCore ERP';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(sheetName.slice(0, 31));
  sheet.columns = columns.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.width || 20,
  }));

  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E3A8A' },
  };

  rows.forEach((r) => sheet.addRow(r));

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function parseExcelFile(file) {
  const workbook = new ExcelJS.Workbook();
  const buffer = await file.arrayBuffer();
  await workbook.xlsx.load(buffer);

  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    throw new Error('The Excel file does not contain any readable worksheet.');
  }

  const headers = [];
  const rows = [];

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) {
      row.eachCell((cell, colNumber) => {
        headers[colNumber] = String(cell.value || '').trim().toLowerCase().replace(/\s+/g, '_');
      });
      return;
    }

    const obj = {};
    let hasValue = false;
    row.eachCell((cell, colNumber) => {
      const key = headers[colNumber];
      if (!key) return;
      const val =
        cell.value && typeof cell.value === 'object' && 'text' in cell.value
          ? cell.value.text
          : cell.value;
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        hasValue = true;
      }
      obj[key] = val ?? '';
    });

    if (hasValue) rows.push(obj);
  });

  return { headers: headers.filter(Boolean), rows };
}

export async function downloadStudentImportTemplate() {
  await exportToExcel({
    sheetName: 'Students_Template',
    filename: 'campuscore_student_import_template.xlsx',
    columns: [
      { header: 'full_name', key: 'full_name', width: 26 },
      { header: 'email', key: 'email', width: 28 },
      { header: 'phone', key: 'phone', width: 16 },
      { header: 'student_code', key: 'student_code', width: 18 },
      { header: 'roll_number', key: 'roll_number', width: 14 },
      { header: 'department_code', key: 'department_code', width: 16 },
      { header: 'course_code', key: 'course_code', width: 16 },
      { header: 'semester_number', key: 'semester_number', width: 16 },
      { header: 'section', key: 'section', width: 10 },
      { header: 'batch', key: 'batch', width: 14 },
    ],
    rows: [
      {
        full_name: 'Aarav Sharma',
        email: 'aarav.sharma@college.edu',
        phone: '9876543210',
        student_code: 'CC-2026-001',
        roll_number: 'BCA101',
        department_code: 'CS',
        course_code: 'BCA',
        semester_number: 1,
        section: 'A',
        batch: '2026-2029',
      },
    ],
  });
}
