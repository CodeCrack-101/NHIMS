import { ROLES } from '../models/User.js'
import {
  getBillingCatalogues,
  getPatternsByCatalogue,
  getPatternStockById,
  createBillTransaction,
  searchAndListInvoices,
  getInvoiceById,
  generateNextInvoiceNumber,
  getDistinctBillers,
  updateInvoicePaymentStatus,
  getPendingAmountSummary,
  deleteInvoiceAndRestoreStock,
  updateInvoiceAndAdjustStock,
} from '../services/billing.service.js'

const isEmployeeUser = (req) => req.user?.role === ROLES.EMPLOYEE

const resolveEmployeeBillerName = (user) => {
  const raw = String(user?.fullName || '').trim()
  if (!raw) return ''
  const stripped = raw.replace(/^nh[\s._-]+/i, '').trim()
  return stripped || raw
}

export const listBillingCataloguesController = async (_req, res, next) => {
  try {
    const [catalogues, nextInvoiceNumber] = await Promise.all([
      getBillingCatalogues(),
      generateNextInvoiceNumber(),
    ])
    res.status(200).json({
      success: true,
      data: {
        catalogues,
        nextInvoiceNumber,
      },
    })
  } catch (err) {
    next(err)
  }
}

export const listCataloguePatternsController = async (req, res, next) => {
  try {
    const { catalogueId } = req.params
    const data = await getPatternsByCatalogue(catalogueId)
    res.status(200).json({
      success: true,
      data,
    })
  } catch (err) {
    next(err)
  }
}

export const getPatternStockController = async (req, res, next) => {
  try {
    const { patternId } = req.params
    const pattern = await getPatternStockById(patternId)
    res.status(200).json({
      success: true,
      data: { pattern },
    })
  } catch (err) {
    next(err)
  }
}

export const createBillController = async (req, res, next) => {
  try {
    const {
      customerName,
      paymentStatus,
      paymentMode,
      mobileNumber,
      items,
      discountType,
      discountValue,
      taxRate,
      idempotencyKey,
      billerName,
      invoiceDate,
      paymentTime,
      advanceAmount,
      advancePaymentMode,
      advancePaymentTime,
      note,
      forceCreate,
    } = req.body

    const headerIdempotencyKey = req.headers['x-idempotency-key']
    const enforcedBillerName = isEmployeeUser(req)
      ? resolveEmployeeBillerName(req.user)
      : billerName || (req.user?.fullName ? req.user.fullName : '')

    const result = await createBillTransaction({
      customerName,
      mobileNumber,
      items,
      discountType,
      discountValue,
      taxRate: Number(taxRate) || 0,
      idempotencyKey: idempotencyKey || headerIdempotencyKey || null,
      paymentStatus: paymentStatus || 'PAID',
      paymentMode: paymentMode || 'Cash',
      paymentTime: paymentTime || '',
      advanceAmount: Number(advanceAmount) || 0,
      advancePaymentMode: advancePaymentMode || paymentMode || 'Cash',
      advancePaymentTime: advancePaymentTime || paymentTime || '',
      note: note || '',
      billerName: enforcedBillerName,
      invoiceDate,
      forceCreate: Boolean(forceCreate),
      userId: req.user.id,
      req,
    })

    if (result.duplicateWarning) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_BILL_WARNING',
        message: result.message,
        data: result.duplicateInfo,
      })
    }

    const nextInvoiceNumber = await generateNextInvoiceNumber()

    res.status(result.duplicate ? 200 : 201).json({
      success: true,
      message: result.duplicate
        ? 'Invoice already processed.'
        : `Invoice ${result.invoice.invoiceNumber} generated and stock deducted successfully.`,
      data: {
        invoice: result.invoice,
        nextInvoiceNumber,
      },
    })
  } catch (err) {
    next(err)
  }
}

export const listInvoicesController = async (req, res, next) => {
  try {
    const { search, date, startDate, endDate, catalogue, minPrice, maxPrice, billerName, paymentStatus, page, limit } = req.query
    const scopedUserId = isEmployeeUser(req) ? req.user.id : null
    const [data, billers] = await Promise.all([
      searchAndListInvoices({
        search,
        date,
        startDate,
        endDate,
        catalogue,
        minPrice,
        maxPrice,
        billerName: scopedUserId ? '' : billerName,
        paymentStatus,
        createdByUserId: scopedUserId,
        scopedBillerName: scopedUserId ? resolveEmployeeBillerName(req.user) : '',
        page,
        limit,
      }),
      getDistinctBillers(scopedUserId),
    ])
    res.status(200).json({
      success: true,
      data: {
        ...data,
        billers,
      },
    })
  } catch (err) {
    next(err)
  }
}

export const searchInvoicesController = async (req, res, next) => {
  try {
    const { q, search, date, startDate, endDate, catalogue, minPrice, maxPrice, billerName, paymentStatus, page, limit } = req.query
    const scopedUserId = isEmployeeUser(req) ? req.user.id : null
    const [data, billers] = await Promise.all([
      searchAndListInvoices({
        search: q || search || '',
        date,
        startDate,
        endDate,
        catalogue,
        minPrice,
        maxPrice,
        billerName: scopedUserId ? '' : billerName,
        paymentStatus,
        createdByUserId: scopedUserId,
        scopedBillerName: scopedUserId ? resolveEmployeeBillerName(req.user) : '',
        page,
        limit,
      }),
      getDistinctBillers(scopedUserId),
    ])
    res.status(200).json({
      success: true,
      data: {
        ...data,
        billers,
      },
    })
  } catch (err) {
    next(err)
  }
}

export const getInvoiceByIdController = async (req, res, next) => {
  try {
    const { invoiceId } = req.params
    const scopedUserId = isEmployeeUser(req) ? req.user.id : null
    const invoice = await getInvoiceById(invoiceId, { createdByUserId: scopedUserId })
    res.status(200).json({
      success: true,
      data: { invoice },
    })
  } catch (err) {
    next(err)
  }
}

export const getInvoicePdfDataController = async (req, res, next) => {
  try {
    const { invoiceId } = req.params
    const scopedUserId = isEmployeeUser(req) ? req.user.id : null
    const invoice = await getInvoiceById(invoiceId, { createdByUserId: scopedUserId })
    res.status(200).json({
      success: true,
      data: {
        company: {
          name: 'NH Wallpaper',
          subtitle: 'Premium Wallpaper & Roll Collections',
          logoPath: '/Logo.png',
        },
        invoice,
      },
    })
  } catch (err) {
    next(err)
  }
}


export const updateInvoicePaymentStatusController = async (req, res, next) => {
  try {
    const { invoiceId } = req.params
    const { paymentStatus } = req.body
    const scopedUserId = isEmployeeUser(req) ? req.user.id : null
    const updatedInvoice = await updateInvoicePaymentStatus(
      invoiceId,
      paymentStatus,
      req.user.id,
      req,
      { createdByUserId: scopedUserId }
    )
    res.status(200).json({
      success: true,
      message: `Invoice payment status updated to ${paymentStatus}.`,
      data: { invoice: updatedInvoice },
    })
  } catch (err) {
    next(err)
  }
}

export const deleteInvoiceController = async (req, res, next) => {
  try {
    const { invoiceId } = req.params
    const scopedUserId = isEmployeeUser(req) ? req.user.id : null
    const result = await deleteInvoiceAndRestoreStock(invoiceId, req.user.id, req, {
      createdByUserId: scopedUserId,
    })
    res.status(200).json({
      success: true,
      message: `Invoice ${result.invoiceNumber} deleted and ${result.restoredQuantity} rolls restored back to inventory stock.`,
      data: result,
    })
  } catch (err) {
    next(err)
  }
}

export const updateInvoiceController = async (req, res, next) => {
  try {
    const { invoiceId } = req.params
    const isEmp = isEmployeeUser(req)
    const updatedInvoice = await updateInvoiceAndAdjustStock(
      invoiceId,
      req.body,
      req.user.id,
      req,
      {
        createdByUserId: isEmp ? req.user.id : null,
        lockedBillerName: isEmp ? resolveEmployeeBillerName(req.user) : null,
      }
    )
    res.status(200).json({
      success: true,
      message: `Invoice ${updatedInvoice.invoiceNumber} updated and stock adjusted successfully.`,
      data: { invoice: updatedInvoice },
    })
  } catch (err) {
    next(err)
  }
}

export const getPendingAmountSummaryController = async (req, res, next) => {
  try {
    const scopedUserId = isEmployeeUser(req) ? req.user.id : null
    const data = await getPendingAmountSummary({ createdByUserId: scopedUserId })
    res.status(200).json({
      success: true,
      data,
    })
  } catch (err) {
    next(err)
  }
}
