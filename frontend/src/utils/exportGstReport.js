import jsPDF from 'jspdf'

const sanitizeXml = (val) => {
  if (val === null || val === undefined) return ''
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

const formatDateIN = (dateVal) => {
  if (!dateVal) return ''
  const d = new Date(dateVal)
  if (Number.isNaN(d.getTime())) return String(dateVal)
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

const formatNum = (val) => {
  const n = Number(val || 0)
  return Number.isFinite(n) ? n.toFixed(2) : '0.00'
}

const formatCurrency = (val) =>
  `Rs. ${Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`

const getInvoiceDerivedAmounts = (inv) => {
  const totalAmount = Number(inv.finalTotal || 0)
  const isPaid = String(inv.paymentStatus || '').toUpperCase() === 'PAID'
  const receivedAmount =
    inv.receivedAmount !== undefined
      ? Number(inv.receivedAmount || 0)
      : isPaid
        ? totalAmount
        : 0
  const balanceAmount = Math.max(0, totalAmount - receivedAmount)
  const paymentType = inv.paymentMethod || inv.paymentMode || (isPaid ? 'Paid' : 'Credit')
  return { totalAmount, receivedAmount, balanceAmount, paymentType }
}

const triggerDownload = (blob, filename) => {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Export all GST invoices in hierarchical Sale Report format (Excel .xls)
 * with a second flat sheet for easy filtering/pivoting.
 */
export const exportGstReportExcel = (invoices = []) => {
  if (!invoices.length) return

  const parentHeaders = [
    'Date',
    'Order No.',
    'Ref No.',
    'Party Name',
    'Phone No',
    'GST No.',
    'Txn Type',
    'Status',
    'Total Amount',
    'Payment Type',
    'Received/Paid Amount',
    'Balance Amount',
  ]

  let saleRowsXml = ''
  saleRowsXml += `<Row ss:StyleID="TitleStyle"><Cell ss:MergeAcross="11"><Data ss:Type="String">Sale</Data></Cell></Row>`
  saleRowsXml += `<Row ss:StyleID="HeaderStyle">`
  parentHeaders.forEach((h) => {
    saleRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(h)}</Data></Cell>`
  })
  saleRowsXml += `</Row>`

  let flatRowsXml = ''
  const flatHeaders = [
    'Date',
    'Ref No.',
    'Party Name',
    'Phone No',
    'GST No.',
    'Status',
    'Payment Type',
    'Item Name',
    'HSN/SAC',
    'Quantity',
    'Unit',
    'Price/Unit',
    'GST Rate (%)',
    'GST Amount',
    'Item Amount',
    'Invoice Total',
  ]
  flatRowsXml += `<Row ss:StyleID="HeaderStyle">`
  flatHeaders.forEach((h) => {
    flatRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(h)}</Data></Cell>`
  })
  flatRowsXml += `</Row>`

  invoices.forEach((inv) => {
    const { totalAmount, receivedAmount, balanceAmount, paymentType } = getInvoiceDerivedAmounts(inv)
    const dateStr = formatDateIN(inv.invoiceDate)
    const partyName = inv.billTo?.firmName || inv.partyName || ''
    const phone = inv.billTo?.contactNumber || inv.partyPhone || ''
    const gstNo = (inv.billTo?.gstin || inv.gstin || '').trim() || 'NA'
    const status = inv.paymentStatus || 'UNPAID'
    const refNo = inv.invoiceNumber || ''
    const orderNo = inv.orderNo || ''

    // Parent invoice row
    saleRowsXml += `<Row ss:StyleID="ParentRowStyle">`
    saleRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(dateStr)}</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(orderNo)}</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(refNo)}</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(partyName)}</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(phone)}</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(gstNo)}</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String">Sale</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(status)}</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="Number">${totalAmount.toFixed(2)}</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(paymentType)}</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="Number">${receivedAmount.toFixed(2)}</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="Number">${balanceAmount.toFixed(2)}</Data></Cell>`
    saleRowsXml += `</Row>`

    // Nested item sub-header
    saleRowsXml += `<Row ss:StyleID="SubHeaderStyle">`
    saleRowsXml += `<Cell><Data ss:Type="String"></Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String">#</Data></Cell>`
    saleRowsXml += `<Cell ss:MergeAcross="1"><Data ss:Type="String">Item Name</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String">HSN/ SAC</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String">Quantity</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String">Unit</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String">Price/ Unit</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String">GST</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String">Amount</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String"></Data></Cell>`
    saleRowsXml += `</Row>`

    const items = Array.isArray(inv.items) ? inv.items : []
    let sumQty = 0
    let sumGst = 0
    let sumAmt = 0

    items.forEach((item, idx) => {
      const qty = Number(item.quantity || 0)
      const price = Number(item.pricePerUnit || 0)
      const gstRate = Number(item.gstRate || 0)
      const gstAmt =
        item.gstAmount !== undefined
          ? Number(item.gstAmount || 0)
          : (qty * price * gstRate) / 100
      const itemAmt =
        item.totalAmount !== undefined
          ? Number(item.totalAmount || 0)
          : qty * price + gstAmt

      sumQty += qty
      sumGst += gstAmt
      sumAmt += itemAmt

      saleRowsXml += `<Row>`
      saleRowsXml += `<Cell><Data ss:Type="String"></Data></Cell>`
      saleRowsXml += `<Cell><Data ss:Type="Number">${idx + 1}</Data></Cell>`
      saleRowsXml += `<Cell ss:MergeAcross="1"><Data ss:Type="String">${sanitizeXml(item.itemName || '')}</Data></Cell>`
      saleRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(item.hsnCode || '')}</Data></Cell>`
      saleRowsXml += `<Cell><Data ss:Type="Number">${qty}</Data></Cell>`
      saleRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(item.unit || 'Rol')}</Data></Cell>`
      saleRowsXml += `<Cell><Data ss:Type="Number">${price.toFixed(2)}</Data></Cell>`
      saleRowsXml += `<Cell><Data ss:Type="String">${gstAmt.toFixed(2)} (${gstRate.toFixed(1)}%)</Data></Cell>`
      saleRowsXml += `<Cell><Data ss:Type="Number">${itemAmt.toFixed(2)}</Data></Cell>`
      saleRowsXml += `<Cell><Data ss:Type="String"></Data></Cell>`
      saleRowsXml += `</Row>`

      // Flat sheet row
      flatRowsXml += `<Row>`
      flatRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(dateStr)}</Data></Cell>`
      flatRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(refNo)}</Data></Cell>`
      flatRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(partyName)}</Data></Cell>`
      flatRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(phone)}</Data></Cell>`
      flatRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(gstNo)}</Data></Cell>`
      flatRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(status)}</Data></Cell>`
      flatRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(paymentType)}</Data></Cell>`
      flatRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(item.itemName || '')}</Data></Cell>`
      flatRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(item.hsnCode || '')}</Data></Cell>`
      flatRowsXml += `<Cell><Data ss:Type="Number">${qty}</Data></Cell>`
      flatRowsXml += `<Cell><Data ss:Type="String">${sanitizeXml(item.unit || 'Rol')}</Data></Cell>`
      flatRowsXml += `<Cell><Data ss:Type="Number">${price.toFixed(2)}</Data></Cell>`
      flatRowsXml += `<Cell><Data ss:Type="Number">${gstRate.toFixed(1)}</Data></Cell>`
      flatRowsXml += `<Cell><Data ss:Type="Number">${gstAmt.toFixed(2)}</Data></Cell>`
      flatRowsXml += `<Cell><Data ss:Type="Number">${itemAmt.toFixed(2)}</Data></Cell>`
      flatRowsXml += `<Cell><Data ss:Type="Number">${totalAmount.toFixed(2)}</Data></Cell>`
      flatRowsXml += `</Row>`
    })

    // Total row
    saleRowsXml += `<Row ss:StyleID="TotalRowStyle">`
    saleRowsXml += `<Cell><Data ss:Type="String"></Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String"></Data></Cell>`
    saleRowsXml += `<Cell ss:MergeAcross="1"><Data ss:Type="String">Total</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String"></Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="Number">${sumQty}</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String"></Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String"></Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="Number">${sumGst.toFixed(2)}</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="Number">${sumAmt.toFixed(2)}</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String"></Data></Cell>`
    saleRowsXml += `</Row>`

    // Sub Total row
    saleRowsXml += `<Row ss:StyleID="SubTotalStyle">`
    saleRowsXml += `<Cell ss:MergeAcross="8"><Data ss:Type="String">Sub Total:</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="Number">${totalAmount.toFixed(2)}</Data></Cell>`
    saleRowsXml += `<Cell><Data ss:Type="String"></Data></Cell>`
    saleRowsXml += `</Row>`
  })

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="TitleStyle">
   <Font ss:Bold="1" ss:Size="14" ss:Underline="Single"/>
   <Alignment ss:Horizontal="Center"/>
  </Style>
  <Style ss:ID="HeaderStyle">
   <Font ss:Bold="1" ss:Color="#1E293B"/>
   <Interior ss:Color="#CBD5E1" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="ParentRowStyle">
   <Font ss:Bold="1"/>
   <Interior ss:Color="#F8FAFC" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="SubHeaderStyle">
   <Font ss:Bold="1" ss:Color="#334155"/>
   <Interior ss:Color="#E2E8F0" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="TotalRowStyle">
   <Font ss:Bold="1"/>
  </Style>
  <Style ss:ID="SubTotalStyle">
   <Font ss:Bold="1"/>
   <Alignment ss:Horizontal="Right"/>
  </Style>
 </Styles>
 <Worksheet ss:Name="Sale Report">
  <Table>${saleRowsXml}</Table>
 </Worksheet>
 <Worksheet ss:Name="All Items Flat">
  <Table>${flatRowsXml}</Table>
 </Worksheet>
</Workbook>`

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' })
  const dateTag = new Date().toISOString().split('T')[0]
  triggerDownload(blob, `GST_Sale_Report_${dateTag}.xls`)
}

/**
 * Export all GST invoices in Landscape A4 PDF matching the Sale Report layout.
 */
export const exportGstReportPdf = (invoices = []) => {
  if (!invoices.length) return

  const doc = new jsPDF('l', 'mm', 'a4')
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const marginX = 10
  const usableW = pageW - marginX * 2
  let y = 14

  const ensureSpace = (neededH) => {
    if (y + neededH > pageH - 12) {
      doc.addPage()
      y = 14
    }
  }

  // Title
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.text('Sale', pageW / 2, y, { align: 'center' })
  doc.setLineWidth(0.4)
  doc.line(pageW / 2 - 7, y + 1.2, pageW / 2 + 7, y + 1.2)
  y += 7

  // Parent table column definitions (total = 277mm)
  const pCols = [
    { label: 'Date', w: 22, align: 'left' },
    { label: 'Order No.', w: 18, align: 'left' },
    { label: 'Ref No.', w: 18, align: 'right' },
    { label: 'Party Name', w: 34, align: 'left' },
    { label: 'Phone No', w: 24, align: 'left' },
    { label: 'GST No.', w: 28, align: 'left' },
    { label: 'Txn Type', w: 16, align: 'left' },
    { label: 'Status', w: 16, align: 'left' },
    { label: 'Total Amount', w: 26, align: 'right' },
    { label: 'Payment Type', w: 23, align: 'left' },
    { label: 'Received/Paid', w: 27, align: 'right' },
    { label: 'Balance', w: 25, align: 'right' },
  ]

  const drawParentHeader = () => {
    doc.setFillColor(215, 219, 224)
    doc.rect(marginX, y, usableW, 8, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.setTextColor(20, 20, 20)
    let x = marginX
    pCols.forEach((col) => {
      const tx = col.align === 'right' ? x + col.w - 2 : x + 2
      doc.text(col.label, tx, y + 5.3, { align: col.align })
      x += col.w
    })
    y += 8
  }

  drawParentHeader()

  // Nested item table columns (indented by 22mm, total = 255mm)
  const itemIndent = marginX + 22
  const itemW = usableW - 22
  const iCols = [
    { label: '#', w: 10, align: 'left' },
    { label: 'Item Name', w: 80, align: 'left' },
    { label: 'HSN/ SAC', w: 28, align: 'left' },
    { label: 'Quantity', w: 22, align: 'right' },
    { label: 'Unit', w: 18, align: 'left' },
    { label: 'Price/ Unit', w: 30, align: 'right' },
    { label: 'GST', w: 34, align: 'right' },
    { label: 'Amount', w: 33, align: 'right' },
  ]

  invoices.forEach((inv) => {
    const items = Array.isArray(inv.items) ? inv.items : []
    const needed = 10 + 7 + items.length * 8 + 14
    if (y + needed > pageH - 12 && y > 30) {
      doc.addPage()
      y = 14
      drawParentHeader()
    }

    const { totalAmount, receivedAmount, balanceAmount, paymentType } = getInvoiceDerivedAmounts(inv)
    const gstNo = (inv.billTo?.gstin || inv.gstin || '').trim() || 'NA'
    const pVals = [
      formatDateIN(inv.invoiceDate),
      String(inv.orderNo || ''),
      String(inv.invoiceNumber || ''),
      String(inv.billTo?.firmName || inv.partyName || '').slice(0, 22),
      String(inv.billTo?.contactNumber || inv.partyPhone || ''),
      gstNo,
      'Sale',
      String(inv.paymentStatus || 'UNPAID'),
      formatCurrency(totalAmount),
      String(paymentType),
      formatCurrency(receivedAmount),
      formatCurrency(balanceAmount),
    ]

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(15, 23, 42)
    let x = marginX
    pVals.forEach((val, idx) => {
      const col = pCols[idx]
      const tx = col.align === 'right' ? x + col.w - 2 : x + 2
      doc.text(val, tx, y + 5.5, { align: col.align })
      x += col.w
    })
    y += 8

    // Nested item sub-header
    ensureSpace(16)
    doc.setFillColor(235, 238, 242)
    doc.rect(itemIndent, y, itemW, 7, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.5)
    let ix = itemIndent
    iCols.forEach((col) => {
      const tx = col.align === 'right' ? ix + col.w - 2 : ix + 2
      doc.text(col.label, tx, y + 4.8, { align: col.align })
      ix += col.w
    })
    y += 7

    let sumQty = 0
    let sumGst = 0
    let sumAmt = 0

    items.forEach((item, idx) => {
      ensureSpace(9)
      const qty = Number(item.quantity || 0)
      const price = Number(item.pricePerUnit || 0)
      const gstRate = Number(item.gstRate || 0)
      const gstAmt =
        item.gstAmount !== undefined
          ? Number(item.gstAmount || 0)
          : (qty * price * gstRate) / 100
      const itemAmt =
        item.totalAmount !== undefined
          ? Number(item.totalAmount || 0)
          : qty * price + gstAmt

      sumQty += qty
      sumGst += gstAmt
      sumAmt += itemAmt

      const iVals = [
        String(idx + 1),
        String(item.itemName || '').slice(0, 45),
        String(item.hsnCode || ''),
        String(qty),
        String(item.unit || 'Rol'),
        formatCurrency(price),
        `${formatCurrency(gstAmt)} (${formatNum(gstRate)}%)`,
        formatCurrency(itemAmt),
      ]

      doc.setFont('helvetica', 'normal')
      doc.setFontSize(7.5)
      let rowX = itemIndent
      iVals.forEach((val, cIdx) => {
        const col = iCols[cIdx]
        const tx = col.align === 'right' ? rowX + col.w - 2 : rowX + 2
        doc.text(val, tx, y + 4.8, { align: col.align })
        rowX += col.w
      })
      doc.setDrawColor(226, 232, 240)
      doc.line(itemIndent, y + 7, itemIndent + itemW, y + 7)
      y += 7
    })

    // Total row
    ensureSpace(13)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.5)
    doc.text('Total', itemIndent + 12, y + 4.8)
    doc.text(String(sumQty), itemIndent + 10 + 80 + 28 + 22 - 2, y + 4.8, { align: 'right' })
    doc.text(formatCurrency(sumGst), itemIndent + itemW - 33 - 2, y + 4.8, { align: 'right' })
    doc.text(formatCurrency(sumAmt), itemIndent + itemW - 2, y + 4.8, { align: 'right' })
    doc.setDrawColor(148, 163, 184)
    doc.line(itemIndent, y + 6.5, itemIndent + itemW, y + 6.5)
    y += 7

    // Sub Total row
    doc.text('Sub Total:', itemIndent + itemW - 40, y + 4.5, { align: 'right' })
    doc.text(formatCurrency(totalAmount), itemIndent + itemW - 2, y + 4.5, { align: 'right' })
    doc.setDrawColor(203, 213, 225)
    doc.line(marginX, y + 6.5, marginX + usableW, y + 6.5)
    y += 8
  })

  const dateTag = new Date().toISOString().split('T')[0]
  doc.save(`GST_Sale_Report_${dateTag}.pdf`)
}
