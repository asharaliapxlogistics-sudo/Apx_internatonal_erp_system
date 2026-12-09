// Daily Shipment List as Excel or PDF, with the same rows and totals as the page.
// The libraries load only when a button is pressed, so they do not slow the app down.

const HEADINGS = ['#', 'AWB #', 'Shipper', 'Consignee', 'Destination', 'Service', 'Pcs', 'Weight (kg)']

// rows: [{ number, shipper, consignee, destination, service, pieces, weight }]
export async function dailyExcel({ companyName, dayLabel, rows, totals, fileName }) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  const bold = (value) => ({ value, fontWeight: 'bold' })
  const data = [
    [bold(companyName)],
    [`Daily Shipment List · ${dayLabel}`],
    [],
    HEADINGS.map(bold),
    ...rows.map((r, i) => [
      i + 1,
      { value: String(r.number), type: String },
      r.shipper,
      r.consignee,
      r.destination,
      r.service,
      r.pieces,
      r.weight,
    ]),
    [
      bold(`Total: ${rows.length} ${rows.length === 1 ? 'shipment' : 'shipments'}`),
      null, null, null, null, null,
      bold(totals.pieces),
      bold(totals.weight),
    ],
  ]
  const columns = [{ width: 5 }, { width: 12 }, { width: 28 }, { width: 28 }, { width: 32 }, { width: 16 }, { width: 6 }, { width: 12 }]
  await writeExcelFile(data, { columns }).toFile(fileName)
}

export async function dailyPdf({ companyName, dayLabel, rows, totals, voided, fileName }) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const width = doc.internal.pageSize.getWidth()
  const margin = 10

  doc.setFont('helvetica', 'bold').setFontSize(15).text(companyName, margin, 16)
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(90).text('Daily Shipment List', margin, 22)
  doc.setFont('helvetica', 'bold').setTextColor(20).text(dayLabel, width - margin, 22, { align: 'right' })
  doc.setLineWidth(0.6).line(margin, 25, width - margin, 25)

  autoTable(doc, {
    startY: 29,
    margin: { left: margin, right: margin },
    head: [HEADINGS],
    body: rows.map((r, i) => [i + 1, r.number, r.shipper, r.consignee, r.destination, r.service, r.pieces, r.weight]),
    foot: [[
      { content: `Total: ${rows.length} ${rows.length === 1 ? 'shipment' : 'shipments'}`, colSpan: 6 },
      totals.pieces,
      totals.weight,
    ]],
    theme: 'plain',
    styles: { fontSize: 8.5, cellPadding: { top: 1.8, bottom: 1.8, left: 1.5, right: 1.5 }, textColor: 20, overflow: 'linebreak' },
    headStyles: { fontStyle: 'bold', textColor: 100, fontSize: 7.5, lineWidth: { bottom: 0.3 }, lineColor: 180 },
    bodyStyles: { lineWidth: { bottom: 0.1 }, lineColor: 225 },
    footStyles: { fontStyle: 'bold', lineWidth: { top: 0.6 }, lineColor: 20 },
    columnStyles: {
      0: { cellWidth: 8, textColor: 140 },
      1: { cellWidth: 20, fontStyle: 'bold' },
      3: { fontStyle: 'bold' },
      6: { cellWidth: 11, halign: 'right' },
      7: { cellWidth: 17, halign: 'right' },
    },
    didParseCell: (d) => {
      if (d.section !== 'body' && d.column.index >= 6) d.cell.styles.halign = 'right'
    },
    showFoot: 'lastPage',
  })

  let y = doc.lastAutoTable.finalY + 6
  if (voided > 0) {
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(110)
    doc.text(`${voided} voided ${voided === 1 ? 'AWB is' : 'AWBs are'} not included.`, margin, y)
    y += 6
  }
  // Signature lines, like the printed list.
  y += 14
  if (y > doc.internal.pageSize.getHeight() - 15) {
    doc.addPage()
    y = 30
  }
  const half = (width - margin * 2 - 20) / 2
  doc.setDrawColor(150).setLineWidth(0.3)
  doc.line(margin, y, margin + half, y)
  doc.line(width - margin - half, y, width - margin, y)
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(60)
  doc.text('Prepared by', margin, y + 4.5)
  doc.text('Checked by', width - margin - half, y + 4.5)

  doc.save(fileName)
}
