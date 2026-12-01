import { Router } from 'express'
import { Inventory } from '../models/Inventory.js'
import { Catalogue } from '../models/Catalogue.js'

const router = Router()

/**
 * @route   GET /api/public/stock/search
 * @desc    Search public stock by pattern number, catalogue, and stock status with pagination
 * @access  Public (No credentials/tokens required)
 */
router.get('/search', async (req, res, next) => {
  try {
    const { q, catalogueId, stockStatus, page = 1, limit = 48 } = req.query
    const filter = {}

    if (catalogueId) {
      filter.catalogueId = catalogueId
    }

    if (stockStatus === 'in_stock') {
      filter.quantity = { $gt: 0 }
    } else if (stockStatus === 'out_of_stock') {
      filter.quantity = 0
    }

    if (q && typeof q === 'string' && q.trim()) {
      const escaped = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      filter.patternNumber = { $regex: escaped, $options: 'i' }
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1)
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 48))
    const skip = (pageNum - 1) * limitNum

    const [items, total] = await Promise.all([
      Inventory.find(filter)
        .populate('catalogueId', 'name slug')
        .select('patternNumber sequenceNumber imagePath quantity catalogueId')
        .sort({ sequenceNumber: 1, patternNumber: 1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Inventory.countDocuments(filter),
    ])

    const formattedItems = items.map((item) => ({
      id: item._id,
      patternNumber: item.patternNumber,
      sequenceNumber: item.sequenceNumber,
      imagePath: item.imagePath,
      quantity: item.quantity,
      inStock: item.quantity > 0,
      catalogue: item.catalogueId
        ? {
            id: item.catalogueId._id,
            name: item.catalogueId.name,
            slug: item.catalogueId.slug,
          }
        : null,
    }))

    res.status(200).json({
      success: true,
      data: formattedItems,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
    })
  } catch (error) {
    next(error)
  }
})

/**
 * @route   GET /api/public/stock/catalogues
 * @desc    Get active catalogues for filtering
 * @access  Public
 */
router.get('/catalogues', async (_req, res, next) => {
  try {
    const catalogues = await Catalogue.find({ isActive: true })
      .select('name slug')
      .sort({ name: 1 })
      .lean()

    res.status(200).json({
      success: true,
      data: catalogues,
    })
  } catch (error) {
    next(error)
  }
})

export default router
