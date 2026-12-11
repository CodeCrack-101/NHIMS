import jsPDF from 'jspdf'

/**
 * Enhanced PDF & Print Engine for NH Wallpaper Billing
 * Supports 4 x 10 Inches Thermal Paper (101.6 mm x 254 mm) with Dynamic Multi-Page Pagination.
 * When items exceed the single-page limit, it automatically splits onto Page 2 cleanly
 * so items, totals, signatory, and terms never get crushed or cut off!
 */

const formatCurrencyPdf = (val) => {
  const num = Number(val) || 0
  return `Rs. ${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

const formatNumberPdf = (val) => {
  const num = Number(val) || 0
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

const formatCatalogueLabel = (slug) => {
  if (!slug) return '—'
  const upper = slug.toUpperCase()
  if (upper === 'EW') return 'EPIC WALL'
  if (upper === 'SP') return 'SELFIE POINT'
  if (upper === 'RT') return 'ROYAL TEXTURE'
  if (upper === 'WT') return 'WALL TEXTURE'
  return slug.replace(/_/g, ' ')
}

const loadLogoAsDataUrl = (src = '/Logo.png') =>
  new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth || img.width
        canvas.height = img.naturalHeight || img.height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0)
        resolve(canvas.toDataURL('image/png'))
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = src
  })

const loadSignatureAsDataUrl = (src = '/signature.png') =>
  new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth || img.width
        canvas.height = img.naturalHeight || img.height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0)
        resolve(canvas.toDataURL('image/png'))
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = src
  })

/**
 * 1. PDF DOCUMENT GENERATOR ENGINE
 */
const generateInvoicePdfDoc = async (invoice) => {
  if (!invoice) return

  const items = invoice.items || []
  const n = items.length

  // Exact 4 x 10 inch paper dimensions: 101.6 mm x 254 mm
  const pageWidth = 101.6
  const pageHeight = 254
  const marginX = 4.0
  const usableWidth = pageWidth - marginX * 2 // 93.6 mm

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [pageWidth, pageHeight],
  })

  const logoDataUrl = await loadLogoAsDataUrl('/Logo.png')
  const signatureDataUrl = await loadSignatureAsDataUrl('/signature.png')
  const isUnpaid = (invoice.paymentStatus || '').toUpperCase() === 'UNPAID'
  const isAdvance = (invoice.paymentStatus || '').toUpperCase() === 'ADVANCE'
  const hasAdvanceHistory = Number(invoice.advanceAmount) > 0
  const billerDisplayName = invoice.billerName || invoice.createdBy?.fullName || invoice.createdBy?.email || 'Admin'

  // Proportional sizing & layout constants
  let scale = 1.0
  let baseRowH = 7.5
  let tableFontSize = 7.2
  let headerHeight = 24
  let customerBoxHeight = 14

  if (n <= 4) {
    scale = 1.05
    baseRowH = 8.5
    tableFontSize = 7.8
    headerHeight = 25
    customerBoxHeight = 14.5
  } else if (n <= 8) {
    scale = 1.0
    baseRowH = 7.5
    tableFontSize = 7.2
    headerHeight = 24
    customerBoxHeight = 14
  } else if (n <= 14) {
    scale = 0.90
    baseRowH = 6.4
    tableFontSize = 6.5
    headerHeight = 22
    customerBoxHeight = 13
  } else {
    // Multi-page mode: keep comfortably readable text & spacing
    scale = 0.92
    baseRowH = 6.8
    tableFontSize = 6.8
    headerHeight = 22
    customerBoxHeight = 13
  }

  // Column layout avoiding any overlap (total usable width = 93.6mm)
  // Sr(6) + Catalogue(24) + Pattern(23) + Qty(10) + Rate(12) + Amount(18.6) = 93.6mm
  const colX = {
    sr: marginX + 1.5,
    srW: 6,
    cat: marginX + 8.5,
    catW: 24,
    pat: marginX + 33.5,
    patW: 23,
    qty: marginX + 57.5,
    qtyW: 10,
    rate: marginX + 68.5,
    rateW: 12,
    amt: pageWidth - marginX - 1.5, // right-aligned
  }

  const verticalLines = [
    colX.cat - 1.5,
    colX.pat - 1.5,
    colX.qty - 1.5,
    colX.rate - 1.5,
    colX.amt - 16.0,
  ]

  // Render Header function
  const renderHeader = (pageNumber, totalPages) => {
    const topY = 3.5
    doc.setFillColor(15, 23, 42)
    doc.roundedRect(marginX, topY, usableWidth, headerHeight, 2, 2, 'F')

    const logoSize = Math.round(headerHeight * 0.72)
    if (logoDataUrl) {
      doc.addImage(logoDataUrl, 'PNG', marginX + 2.5, topY + (headerHeight - logoSize) / 2, logoSize, logoSize)
    }

    const titleX = logoDataUrl ? marginX + logoSize + 4.0 : marginX + 3.5
    doc.setTextColor(255, 255, 255)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5 * scale)
    doc.text('NH Wallpaper', titleX, topY + 5.2 * scale)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(6.2 * scale)
    doc.setTextColor(255, 255, 255)
    doc.text('Wallpaper Wholesaler', titleX, topY + 9.0 * scale)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(5.2 * scale)
    doc.setTextColor(226, 232, 240)
    // Updated primary contact numbers: 8828251111 & 9594666567
    doc.text('Mob: +91 8828251111, 9594666567', titleX, topY + 12.5 * scale)

    doc.setFontSize(4.4 * scale)
    doc.setTextColor(203, 213, 225)
    doc.text(
      'Rani Residency, Shop 02, Opp Alpha Park, Chirag Ngr, Ghatkopar(W), Mumbai 400086',
      titleX,
      topY + 15.8 * scale,
      { maxWidth: usableWidth - (titleX - marginX) - 2 }
    )

    // Top Right Invoice Info
    const rightX = pageWidth - marginX - 3.5
    doc.setTextColor(255, 255, 255)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(5.8 * scale)
    doc.text('GSTIN: 27DXLPR9950M1ZB', rightX, topY + 4.8 * scale, { align: 'right' })

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.2 * scale)
    doc.text(`Invoice: ${invoice.invoiceNumber}`, rightX, topY + 9.0 * scale, { align: 'right' })

    const invDate = new Date(invoice.invoiceDate || invoice.createdAt)
    const dateFormatted = invDate.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
    const timeFormatted = invDate.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(5.0 * scale)
    doc.setTextColor(226, 232, 240)
    doc.text(`Date: ${dateFormatted}`, rightX, topY + 12.5 * scale, { align: 'right' })
    doc.text(`Time: ${timeFormatted}`, rightX, topY + 15.5 * scale, { align: 'right' })
  }

  // Render Customer Box function
  const renderCustomerBox = (topY) => {
    doc.setFillColor(248, 250, 252)
    doc.setDrawColor(203, 213, 225)
    doc.roundedRect(marginX, topY, usableWidth, customerBoxHeight, 1.5, 1.5, 'FD')

    const custSplitX = marginX + usableWidth * 0.55
    doc.setDrawColor(226, 232, 240)
    doc.line(custSplitX, topY + 1.2, custSplitX, topY + customerBoxHeight - 1.2)

    doc.setTextColor(100, 116, 139)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(5.4 * scale)
    doc.text('BILL TO CUSTOMER', marginX + 3, topY + 3.8 * scale)

    doc.setTextColor(15, 23, 42)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(6.8 * scale)
    doc.text(invoice.customerName || 'Walk-in Customer', marginX + 3, topY + 7.5 * scale, {
      maxWidth: custSplitX - marginX - 4,
    })

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(5.4 * scale)
    doc.setTextColor(71, 85, 105)
    doc.text(`+91 ${invoice.mobileNumber || 'N/A'}`, marginX + 3, topY + 11.2 * scale)

    // Summary Column
    doc.setTextColor(100, 116, 139)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(5.4 * scale)
    doc.text('INVOICE SUMMARY', custSplitX + 3, topY + 3.8 * scale)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(5.4 * scale)
    doc.setTextColor(71, 85, 105)
    doc.text(
      `Items: ${invoice.totalItems || items.length}  |  Qty: ${invoice.totalQuantity || 0} Rolls`,
      custSplitX + 3,
      topY + 7.5 * scale
    )
    doc.text(
      `Billed By: ${billerDisplayName}`,
      custSplitX + 3,
      topY + 11.2 * scale,
      { maxWidth: usableWidth * 0.45 - 6 }
    )
  }

  // Render Table Header function
  const thH = Math.round(6.5 * (scale < 0.85 ? 0.9 : 1.0))
  const renderTableHeader = (currentY) => {
    doc.setFillColor(241, 245, 249)
    doc.rect(marginX, currentY, usableWidth, thH, 'F')

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(tableFontSize)
    doc.setTextColor(15, 23, 42)
    const thTextY = currentY + thH * 0.68

    doc.text('Sr', colX.sr, thTextY)
    doc.text('Catalogue', colX.cat, thTextY)
    doc.text('Pattern', colX.pat, thTextY)
    doc.text('Qty', colX.qty, thTextY)
    doc.text('Rate', colX.rate, thTextY)
    doc.text('Amount', colX.amt, thTextY, { align: 'right' })

    // Header border
    doc.setDrawColor(203, 213, 225)
    doc.setLineWidth(0.3)
    doc.line(marginX, currentY + thH, marginX + usableWidth, currentY + thH)
  }

  // Render Footer (Signatory + Terms & Conditions)
  const renderFooter = (summaryBoxBottomY) => {
    // 1. Signatory Section
    const sigY = summaryBoxBottomY + 3.5
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.2 * scale)
    doc.setTextColor(15, 23, 42)
    doc.text('For NH Wallpaper', pageWidth - marginX - 2.5, sigY + 2.5 * scale, { align: 'right' })

    if (signatureDataUrl) {
      const sigImgW = 28 * scale
      const sigImgH = 11 * scale
      doc.addImage(
        signatureDataUrl,
        'PNG',
        pageWidth - marginX - sigImgW - 1,
        sigY + 3.5 * scale,
        sigImgW,
        sigImgH
      )
    }

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(5.8 * scale)
    doc.setTextColor(100, 116, 139)
    doc.text('Authorised Signatory', pageWidth - marginX - 2.5, sigY + (signatureDataUrl ? 15.5 : 7.5) * scale, { align: 'right' })

    // 2. Terms & Conditions at bottom
    const bottomTermsY = pageHeight - 21
    doc.setDrawColor(203, 213, 225)
    doc.setLineWidth(0.25)
    doc.line(marginX, bottomTermsY - 1.5, pageWidth - marginX, bottomTermsY - 1.5)

    doc.setTextColor(15, 23, 42)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(5.8 * scale)
    doc.text('Terms & Conditions :', marginX, bottomTermsY + 1.5 * scale)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(4.8 * scale)
    doc.setTextColor(71, 85, 105)
    const termGap = 2.8
    doc.text('•  Subject to Mumbai Jurisdiction.', marginX, bottomTermsY + termGap + 0.5)
    doc.text('•  No complaint will be entertained after acceptance of delivery.', marginX, bottomTermsY + termGap * 2 + 0.5)
    doc.text('•  Goods once sold will not be taken back or exchanged.', marginX, bottomTermsY + termGap * 3 + 0.5)
    doc.text('•  Our responsibility ceses after delivery of goods to carriers.', marginX, bottomTermsY + termGap * 4 + 0.5)

    doc.setFontSize(5.2 * scale)
    doc.setTextColor(100, 116, 139)
    doc.setFont('helvetica', 'bold')
    doc.text('Thank you! — NH Wallpaper', pageWidth - marginX, bottomTermsY + termGap * 4 + 0.5, { align: 'right' })
  }

  // --- Dynamic Layout Execution ---
  // Page 1 Setup
  renderHeader(1, 1)

  let currentY = 3.5 + headerHeight + 2.5
  renderCustomerBox(currentY)

  currentY += customerBoxHeight + 2.5
  let pageTableStartY = currentY
  renderTableHeader(currentY)
  currentY += thH

  // Calculate needed space for summary & footer
  const showDiscount = invoice.discountAmount && invoice.discountAmount > 0
  const showGst = invoice.taxRate && invoice.taxRate > 0
  let numSummaryLines = 3
  if (showDiscount) numSummaryLines++
  if (showGst) numSummaryLines++

  const summaryLineH = 4.8 * scale
  const summaryBoxHeight = numSummaryLines * summaryLineH + 5.5 + (isAdvance || hasAdvanceHistory ? summaryLineH * 2.5 : 0)
  const footerNeededSpace = summaryBoxHeight + 35 // Summary + Signature + Terms (approx 65mm)
  const maxTableYOnLastPage = pageHeight - footerNeededSpace - 8
  const maxTableYOnContinuedPage = pageHeight - 16 // More space when continuing onto next page

  let currentPage = 1

  items.forEach((item, index) => {
    // Check if line wraps in pattern or catalogue
    const isCustom = Boolean(item.isCustom || !item.catalogueId || item.catalogueSlug === 'CUSTOM')
    const catLabel = isCustom
      ? (item.catalogueName || 'Custom Item')
      : formatCatalogueLabel(item.catalogueName || item.catalogueSlug)
    const patternStr = String(item.patternNumber || '—')

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(tableFontSize)
    const patLines = doc.splitTextToSize(patternStr, colX.patW)
    const catLines = doc.splitTextToSize(catLabel, colX.catW)
    const numLines = Math.max(1, patLines.length, catLines.length)
    const rowH = Math.max(baseRowH, numLines * 3.8 + 2.5)

    // Check pagination requirement
    const isLastItem = index === items.length - 1
    const allowedLimit = isLastItem ? maxTableYOnLastPage : maxTableYOnContinuedPage

    if (currentY + rowH > allowedLimit) {
      // Close current page table grid box
      doc.setDrawColor(203, 213, 225)
      doc.setLineWidth(0.35)
      doc.rect(marginX, pageTableStartY, usableWidth, currentY - pageTableStartY)
      verticalLines.forEach((vx) => {
        doc.line(vx, pageTableStartY, vx, currentY)
      })

      // Add page continuation note
      doc.setFont('helvetica', 'italic')
      doc.setFontSize(5.0)
      doc.setTextColor(148, 163, 184)
      doc.text('(Continued on next page...)', pageWidth - marginX, currentY + 4, { align: 'right' })

      // Start New Page
      doc.addPage([pageWidth, pageHeight], 'portrait')
      currentPage++

      // Render simplified header on page 2
      renderHeader(currentPage, 2)
      currentY = 3.5 + headerHeight + 4
      pageTableStartY = currentY
      renderTableHeader(currentY)
      currentY += thH
    }

    // Draw row background
    const isEven = index % 2 === 0
    if (isEven) {
      doc.setFillColor(250, 250, 250)
      doc.rect(marginX, currentY, usableWidth, rowH, 'F')
    }

    // Text rendering with vertical centering
    const textBaseY = currentY + (rowH > baseRowH ? 3.8 : rowH * 0.68)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(tableFontSize)
    doc.setTextColor(71, 85, 105)
    doc.text(String(index + 1), colX.sr, textBaseY)

    doc.setFont('helvetica', 'bold')
    doc.setTextColor(15, 23, 42)
    doc.text(catLines, colX.cat, textBaseY)

    // Pattern Number cleanly wrapped without touching adjacent columns
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(30, 41, 59)
    doc.text(patLines, colX.pat, textBaseY)

    doc.setFont('helvetica', 'normal')
    doc.setTextColor(71, 85, 105)
    doc.text(String(item.quantity), colX.qty, textBaseY)
    doc.text(formatNumberPdf(item.rate), colX.rate, textBaseY)

    doc.setFont('helvetica', 'bold')
    doc.setTextColor(15, 23, 42)
    doc.text(formatNumberPdf(item.subtotal), colX.amt, textBaseY, { align: 'right' })

    // Row divider
    doc.setDrawColor(203, 213, 225)
    doc.setLineWidth(0.2)
    doc.line(marginX, currentY + rowH, pageWidth - marginX, currentY + rowH)

    currentY += rowH
  })

  // Close Table Box
  const tableBottomY = currentY
  doc.setDrawColor(203, 213, 225)
  doc.setLineWidth(0.35)
  doc.rect(marginX, pageTableStartY, usableWidth, tableBottomY - pageTableStartY)
  verticalLines.forEach((vx) => {
    doc.line(vx, pageTableStartY, vx, tableBottomY)
  })

  // Check if summary box fits on current page
  if (currentY + summaryBoxHeight + 35 > pageHeight) {
    doc.addPage([pageWidth, pageHeight], 'portrait')
    renderHeader(++currentPage, currentPage)
    currentY = 3.5 + headerHeight + 5
  } else {
    currentY += 3.5
  }

  // --- Render Totals & Summary Box ---
  const summaryBoxWidth = Math.round(52 * scale)
  const summaryBoxX = pageWidth - marginX - summaryBoxWidth

  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(203, 213, 225)
  doc.roundedRect(summaryBoxX, currentY, summaryBoxWidth, summaryBoxHeight, 2, 2, 'FD')

  let boxLineY = currentY + summaryLineH * 0.75
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(6.2 * scale)
  doc.setTextColor(71, 85, 105)
  doc.text('Subtotal:', summaryBoxX + 2.5, boxLineY)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(15, 23, 42)
  doc.text(formatCurrencyPdf(invoice.subtotal), summaryBoxX + summaryBoxWidth - 2.5, boxLineY, {
    align: 'right',
  })

  if (showDiscount) {
    boxLineY += summaryLineH
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(185, 28, 28)
    const discountLabel =
      invoice.discountType === 'PERCENTAGE' && invoice.discountValue > 0
        ? `Discount (${invoice.discountValue}%):`
        : 'Discount:'
    doc.text(discountLabel, summaryBoxX + 2.5, boxLineY)
    doc.text(`- ${formatCurrencyPdf(invoice.discountAmount || 0)}`, summaryBoxX + summaryBoxWidth - 2.5, boxLineY, {
      align: 'right',
    })
  }

  if (showGst) {
    boxLineY += summaryLineH
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(15, 23, 42)
    doc.text(`GST (${invoice.taxRate}%):`, summaryBoxX + 2.5, boxLineY)
    doc.text(`+ ${formatCurrencyPdf(invoice.taxAmount || 0)}`, summaryBoxX + summaryBoxWidth - 2.5, boxLineY, {
      align: 'right',
    })
  }

  // Divider inside summary box
  boxLineY += 1.8
  doc.setDrawColor(203, 213, 225)
  doc.setLineWidth(0.25)
  doc.line(summaryBoxX + 1.5, boxLineY, summaryBoxX + summaryBoxWidth - 1.5, boxLineY)

  boxLineY += summaryLineH * 0.85
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.5 * scale)
  doc.setTextColor(15, 23, 42)
  doc.text('Final Total:', summaryBoxX + 2.5, boxLineY)
  doc.text(formatCurrencyPdf(invoice.finalTotal), summaryBoxX + summaryBoxWidth - 2.5, boxLineY, {
    align: 'right',
  })

  // Payment Status Line
  boxLineY += summaryLineH * 0.95
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(6.8 * scale)
  const timeSuffix = invoice.paymentTime ? ` @ ${invoice.paymentTime}` : ''
  const payModeText = invoice.paymentMode ? ` (${invoice.paymentMode}${timeSuffix})` : ''
  if (isUnpaid) {
    doc.setTextColor(185, 28, 28)
    doc.text('Status:', summaryBoxX + 2.5, boxLineY)
    doc.text(`UNPAID${payModeText}`, summaryBoxX + summaryBoxWidth - 2.5, boxLineY, { align: 'right' })
  } else if (isAdvance) {
    doc.setTextColor(180, 83, 9)
    doc.text('Status:', summaryBoxX + 2.5, boxLineY)
    doc.text(`ADVANCE${payModeText}`, summaryBoxX + summaryBoxWidth - 2.5, boxLineY, { align: 'right' })

    boxLineY += summaryLineH * 0.85
    doc.setFontSize(6.5 * scale)
    doc.setTextColor(146, 64, 14)
    doc.text('Advance Paid:', summaryBoxX + 2.5, boxLineY)
    doc.text(formatCurrencyPdf(invoice.advanceAmount || 0), summaryBoxX + summaryBoxWidth - 2.5, boxLineY, {
      align: 'right',
    })

    boxLineY += summaryLineH * 0.85
    doc.setTextColor(185, 28, 28)
    doc.text('Pending / Due:', summaryBoxX + 2.5, boxLineY)
    doc.text(formatCurrencyPdf(invoice.remainingAmount || 0), summaryBoxX + summaryBoxWidth - 2.5, boxLineY, {
      align: 'right',
    })
  } else {
    doc.setTextColor(21, 128, 61)
    doc.text('Status:', summaryBoxX + 2.5, boxLineY)
    doc.text(`PAID${payModeText}`, summaryBoxX + summaryBoxWidth - 2.5, boxLineY, { align: 'right' })

    if (hasAdvanceHistory) {
      const advTime = invoice.advancePaymentTime ? ` @ ${invoice.advancePaymentTime}` : ''
      const advMode = invoice.advancePaymentMode ? ` (${invoice.advancePaymentMode}${advTime})` : ''
      const remPaid = Math.max(0, (Number(invoice.finalTotal) || 0) - (Number(invoice.advanceAmount) || 0))

      boxLineY += summaryLineH * 0.85
      doc.setFontSize(6.2 * scale)
      doc.setTextColor(146, 64, 14)
      doc.text(`Adv Paid${advMode}:`, summaryBoxX + 2.5, boxLineY)
      doc.text(formatCurrencyPdf(invoice.advanceAmount || 0), summaryBoxX + summaryBoxWidth - 2.5, boxLineY, {
        align: 'right',
      })

      boxLineY += summaryLineH * 0.85
      doc.setTextColor(21, 128, 61)
      doc.text(`Rem Paid${payModeText}:`, summaryBoxX + 2.5, boxLineY)
      doc.text(formatCurrencyPdf(remPaid), summaryBoxX + summaryBoxWidth - 2.5, boxLineY, {
        align: 'right',
      })
    }
  }

  // Payment Stamp on the left
  const stampW = Math.min(26 * scale, summaryBoxX - marginX - 6)
  const stampH = 9.5 * scale
  const stampX = marginX + 3
  const stampY = currentY + 1.5

  if (isUnpaid) {
    doc.setFillColor(254, 242, 242)
    doc.setDrawColor(239, 68, 68)
    doc.setLineWidth(0.5)
    doc.roundedRect(stampX, stampY, stampW, stampH, 1.2, 1.2, 'FD')

    doc.setTextColor(220, 38, 38)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8 * scale)
    doc.text('UNPAID', stampX + stampW / 2, stampY + 4.2 * scale, { align: 'center' })

    doc.setFontSize(4.4 * scale)
    doc.text('PAYMENT PENDING', stampX + stampW / 2, stampY + 7.5 * scale, { align: 'center' })
  } else if (isAdvance) {
    doc.setFillColor(255, 251, 235)
    doc.setDrawColor(245, 158, 11)
    doc.setLineWidth(0.5)
    doc.roundedRect(stampX, stampY, stampW, stampH, 1.2, 1.2, 'FD')

    doc.setTextColor(180, 83, 9)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.8 * scale)
    doc.text('ADVANCE', stampX + stampW / 2, stampY + 4.2 * scale, { align: 'center' })

    doc.setFontSize(4.4 * scale)
    doc.text('PARTIAL PAID', stampX + stampW / 2, stampY + 7.5 * scale, { align: 'center' })
  } else {
    doc.setFillColor(240, 253, 244)
    doc.setDrawColor(34, 197, 94)
    doc.setLineWidth(0.5)
    doc.roundedRect(stampX, stampY, stampW, stampH, 1.2, 1.2, 'FD')

    doc.setTextColor(22, 163, 74)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5 * scale)
    doc.text('PAID', stampX + stampW / 2, stampY + 4.2 * scale, { align: 'center' })

    doc.setFontSize(4.4 * scale)
    doc.text('AMOUNT RECEIVED', stampX + stampW / 2, stampY + 7.5 * scale, { align: 'center' })
  }

  if (invoice.note && String(invoice.note).trim()) {
    const noteY = stampY + stampH + 4 * scale
    const maxNoteW = Math.max(20, summaryBoxX - stampX - 4)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(6.5 * scale)
    doc.setTextColor(71, 85, 105)
    doc.text('Note:', stampX, noteY)
    doc.setFont('helvetica', 'normal')
    const noteLines = doc.splitTextToSize(String(invoice.note).trim(), maxNoteW)
    doc.text(noteLines.slice(0, 3), stampX, noteY + 3.2 * scale)
  }

  // Render Footer below summary box
  renderFooter(currentY + summaryBoxHeight)

  return doc
}

/**
 * 2. PDF DOWNLOAD: 4 x 10 Inches Dynamic Multi-Page Engine
 */
export const downloadInvoicePdf = async (invoice) => {
  if (!invoice) return
  const doc = await generateInvoicePdfDoc(invoice)
  if (!doc) return
  doc.save(`${invoice.invoiceNumber}.pdf`)
}

const isMobileDevice = () =>
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
  (navigator.maxTouchPoints > 1 && window.innerWidth < 1024)

/**
 * 3. BROWSER PRINT / THERMAL PRINTER: 4 x 10 Inches Dynamic Adaptive Engine
 */
export const printInvoiceDocument = async (invoice) => {
  if (!invoice) return
  const doc = await generateInvoicePdfDoc(invoice)
  if (!doc) return

  const blob = doc.output('blob')
  const blobUrl = URL.createObjectURL(blob)

  // Mobile browsers cannot print PDF blobs inside a 0x0 iframe (they print the
  // mobile viewport instead). Open the PDF in a new tab so the phone's native
  // PDF viewer/print service preserves the exact 4-inch paper width.
  if (isMobileDevice()) {
    const win = window.open(blobUrl, '_blank')
    if (!win) {
      doc.save(`${invoice.invoiceNumber || 'invoice'}.pdf`)
    }
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
    return
  }

  let printIframe = document.getElementById('invoice-print-frame')
  if (!printIframe) {
    printIframe = document.createElement('iframe')
    printIframe.id = 'invoice-print-frame'
    printIframe.style.position = 'fixed'
    printIframe.style.right = '0'
    printIframe.style.bottom = '0'
    printIframe.style.width = '0'
    printIframe.style.height = '0'
    printIframe.style.border = '0'
    document.body.appendChild(printIframe)
  }

  printIframe.src = blobUrl
  printIframe.onload = () => {
    setTimeout(() => {
      try {
        printIframe.contentWindow?.focus()
        printIframe.contentWindow?.print()
      } catch (err) {
        const win = window.open(blobUrl, '_blank')
        if (win) {
          win.onload = () => {
            win.focus()
            win.print()
          }
        }
      } finally {
        setTimeout(() => {
          URL.revokeObjectURL(blobUrl)
        }, 60000)
      }
    }, 250)
  }
}
