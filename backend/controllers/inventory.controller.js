import mongoose from 'mongoose'
import { Catalogue } from '../models/Catalogue.js'
import { Inventory } from '../models/Inventory.js'
import { InventoryLog } from '../models/InventoryLog.js'
import {
  ensureDefaultCataloguesAndSync,
  adjustPatternQuantityAtomic,
  registerSseClient,
} from '../services/inventory.service.js'
import { AppError } from '../utils/AppError.js'

const resolveCatalogueDoc = async (catalogueIdOrSlug) => {
  const raw = String(catalogueIdOrSlug || '').trim()
  if (mongoose.Types.ObjectId.isValid(raw)) {
    const byId = await Catalogue.findById(raw).lean()
    if (byId) return byId
  }
  const normalizedSlug = raw.toUpperCase().replace(/\s+/g, '_')
  const bySlug =
    (await Catalogue.findOne({ slug: normalizedSlug }).lean()) ||
    (await Catalogue.findOne({ slug: raw.toUpperCase() }).lean())
  if (!bySlug) {
    throw new AppError(`Catalogue '${raw}' not found.`, 404, 'CATALOGUE_NOT_FOUND')
  }
  return bySlug
}

export const getInventoryByCatalogueController = async (req, res, next) => {
  try {
    await ensureDefaultCataloguesAndSync()
    const catalogue = await resolveCatalogueDoc(req.params.catalogueId)
    const lowStockThreshold = Number(req.query.lowStockThreshold) || 10

    const items = await Inventory.find({ catalogueId: catalogue._id })
      .sort({ sequenceNumber: 1, patternNumber: 1 })
      .lean()

    const summary = items.reduce(
      (acc, item) => {
        acc.totalPatterns += 1
        acc.totalStock += item.quantity
        if (item.quantity === 0) {
          acc.outOfStock += 1
        } else if (item.quantity < lowStockThreshold) {
          acc.lowStock += 1
        }
        return acc
      },
      { totalPatterns: 0, totalStock: 0, outOfStock: 0, lowStock: 0, lowStockThreshold }
    )

    return res.status(200).json({
      success: true,
      data: {
        catalogue,
        summary,
        items,
      },
    })
  } catch (error) {
    next(error)
  }
}

export const getSinglePatternController = async (req, res, next) => {
  try {
    const catalogue = await resolveCatalogueDoc(req.params.catalogueId)
    const patternNumber = String(req.params.patternNumber || '').trim()

    const item = await Inventory.findOne({
      catalogueId: catalogue._id,
      patternNumber,
    }).lean()

    if (!item) {
      throw new AppError('Pattern not found.', 404, 'PATTERN_NOT_FOUND')
    }

    return res.status(200).json({
      success: true,
      data: { item },
    })
  } catch (error) {
    next(error)
  }
}

export const searchGlobalRollsController = async (req, res, next) => {
  try {
    const query = String(req.query.q || req.query.query || '').trim()
    const catalogueFilter = String(req.query.catalogue || '').trim()
    const minRoll = req.query.minRoll !== undefined && req.query.minRoll !== '' ? Number(req.query.minRoll) : null
    const maxRoll = req.query.maxRoll !== undefined && req.query.maxRoll !== '' ? Number(req.query.maxRoll) : null

    // If query, catalogue, minRoll or maxRoll is provided, we can search.
    // If none are provided, return empty array.
    if (!query && !catalogueFilter && minRoll === null && maxRoll === null) {
      return res.status(200).json({
        success: true,
        data: { items: [] },
      })
    }

    const filter = {}

    if (query) {
      const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      filter.patternNumber = new RegExp(escaped, 'i')
    }

    if (catalogueFilter && catalogueFilter !== 'ALL') {
      if (mongoose.Types.ObjectId.isValid(catalogueFilter)) {
        filter.catalogueId = catalogueFilter
      } else {
        const cat = await Catalogue.findOne({
          $or: [
            { slug: catalogueFilter.toUpperCase() },
            { slug: catalogueFilter.toUpperCase().replace(/\s+/g, '_') },
            { name: new RegExp(`^${catalogueFilter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
          ]
        }).lean()
        if (cat) {
          filter.catalogueId = cat._id
        }
      }
    }

    if (minRoll !== null || maxRoll !== null) {
      filter.quantity = {}
      if (minRoll !== null && !isNaN(minRoll)) {
        filter.quantity.$gte = minRoll
      }
      if (maxRoll !== null && !isNaN(maxRoll)) {
        filter.quantity.$lte = maxRoll
      }
    }

    const items = await Inventory.find(filter)
      .populate('catalogueId', 'name slug defaultRate')
      .sort({ quantity: -1, patternNumber: 1 })
      .limit(60)
      .lean()

    const formatted = items.map((it) => ({
      _id: it._id,
      patternNumber: it.patternNumber,
      sequenceNumber: it.sequenceNumber,
      imagePath: it.imagePath,
      quantity: it.quantity,
      rate: it.rate || it.catalogueId?.defaultRate || 1250,
      catalogue: it.catalogueId,
      catalogueName: it.catalogueId?.name || '',
      catalogueSlug: it.catalogueId?.slug || '',
    }))

    return res.status(200).json({
      success: true,
      data: { items: formatted },
    })
  } catch (error) {
    next(error)
  }
}

export const updatePatternQuantityController = async (req, res, next) => {
  try {
    const catalogue = await resolveCatalogueDoc(req.params.catalogueId)
    const patternNumber = String(req.params.patternNumber || '').trim()
    const { actionType, amount = 1 } = req.body

    const updatedItem = await adjustPatternQuantityAtomic({
      catalogueId: catalogue._id,
      patternNumber,
      actionType,
      amount,
      userId: req.user.id,
    })

    return res.status(200).json({
      success: true,
      message: 'Stock quantity updated.',
      data: { item: updatedItem },
    })
  } catch (error) {
    next(error)
  }
}

export const seedInventoryController = async (req, res, next) => {
  try {
    const manifest = req.body?.manifest || {}
    await ensureDefaultCataloguesAndSync(manifest, true)

    return res.status(200).json({
      success: true,
      message: 'Catalogue patterns synchronized safely without overwriting quantities.',
    })
  } catch (error) {
    next(error)
  }
}

export const getInventoryLogsController = async (req, res, next) => {
  try {
    const catalogue = await resolveCatalogueDoc(req.params.catalogueId)
    const limit = Math.min(1000, Number(req.query.limit) || 200)

    const logs = await InventoryLog.find({ catalogueId: catalogue._id })
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('updatedBy', 'fullName email role')
      .lean()

    return res.status(200).json({
      success: true,
      data: { logs },
    })
  } catch (error) {
    next(error)
  }
}

export const getAllInventoryLogsController = async (req, res, next) => {
  try {
    const { startDate, endDate, activityType = 'ALL', catalogueId, limit = 500 } = req.query
    const filter = {}

    if (catalogueId && catalogueId !== 'ALL') {
      filter.catalogueId = catalogueId
    }

    if (startDate || endDate) {
      filter.createdAt = {}
      if (startDate) {
        const start = new Date(`${startDate}T00:00:00.000+05:30`)
        if (!Number.isNaN(start.getTime())) filter.createdAt.$gte = start
      }
      if (endDate) {
        const end = new Date(`${endDate}T23:59:59.999+05:30`)
        if (!Number.isNaN(end.getTime())) filter.createdAt.$lte = end
      }
      if (Object.keys(filter.createdAt).length === 0) delete filter.createdAt
    }

    const maxLimit = Math.min(2000, Math.max(1, Number(limit) || 500))
    let logs = await InventoryLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(maxLimit)
      .populate('catalogueId', 'name slug')
      .populate('updatedBy', 'fullName email role')
      .lean()

    if (activityType === 'ADDED') {
      logs = logs.filter((l) => (l.newQuantity ?? 0) > (l.previousQuantity ?? 0))
    } else if (activityType === 'DEDUCTED') {
      logs = logs.filter((l) => (l.newQuantity ?? 0) < (l.previousQuantity ?? 0))
    }

    let totalAdded = 0
    let totalDeducted = 0
    for (const l of logs) {
      const diff = (l.newQuantity ?? 0) - (l.previousQuantity ?? 0)
      if (diff > 0) totalAdded += diff
      else if (diff < 0) totalDeducted += Math.abs(diff)
    }

    return res.status(200).json({
      success: true,
      data: {
        logs,
        summary: {
          count: logs.length,
          totalAdded,
          totalDeducted,
          netChange: totalAdded - totalDeducted,
        },
      },
    })
  } catch (error) {
    next(error)
  }
}

export const streamInventoryEventsController = (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders?.()

  res.write(`data: ${JSON.stringify({ type: 'CONNECTED' })}\n\n`)
  registerSseClient(res)
}
