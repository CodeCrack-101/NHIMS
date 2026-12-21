import { getEmployeeFaceModel } from '../models/EmployeeFace.js'
import { getAttendanceRecordModel } from '../models/AttendanceRecord.js'
import { uploadAttendancePhoto } from '../config/attendanceCloudinary.js'

const IST_TIMEZONE = 'Asia/Kolkata'

const getISTDateParts = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]))
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: Number(map.hour) % 24,
    minute: Number(map.minute),
  }
}

const getTodayDateString = () => {
  const { year, month, day } = getISTDateParts()
  return `${year}-${month}-${day}`
}

export const autoMarkAbsentAfterNoon = async () => {
  try {
    const now = new Date()
    const { hour } = getISTDateParts(now)
    if (hour < 12) return

    const EmployeeFace = getEmployeeFaceModel()
    const AttendanceRecord = getAttendanceRecordModel()
    const today = getTodayDateString()

    const [employees, existingRecords] = await Promise.all([
      EmployeeFace.find({ isActive: true }).lean(),
      AttendanceRecord.find({ date: today }).select('employeeId').lean(),
    ])

    if (!employees.length) return

    const markedSet = new Set(existingRecords.map((r) => r.employeeId))
    const missingEmployees = employees.filter((emp) => !markedSet.has(emp.employeeId))
    if (!missingEmployees.length) return

    const ops = missingEmployees.map((emp) => ({
      updateOne: {
        filter: { employeeId: emp.employeeId, date: today },
        update: {
          $setOnInsert: {
            employeeId: emp.employeeId,
            employeeName: emp.name,
            department: emp.department || 'Staff',
            date: today,
            status: 'A',
            isLate: false,
            checkInTime: now,
            confidence: 0,
          },
        },
        upsert: true,
      },
    }))

    await AttendanceRecord.bulkWrite(ops, { ordered: false })
  } catch (err) {
    console.error('[Attendance Auto-Absent Error]:', err.message)
  }
}

export const registerEmployeeFace = async (req, res, next) => {
  try {
    const { employeeId, name, department, faceDescriptor, photoBase64 } = req.body

    if (!employeeId || !name || !Array.isArray(faceDescriptor) || faceDescriptor.length !== 128 || !photoBase64) {
      return res.status(400).json({
        success: false,
        message: 'employeeId, name, 128-dim faceDescriptor, and photoBase64 are required.',
      })
    }

    const EmployeeFace = getEmployeeFaceModel()
    const existing = await EmployeeFace.findOne({ employeeId: employeeId.trim() })
    if (existing) {
      return res.status(409).json({
        success: false,
        message: `Employee ID "${employeeId}" is already registered.`,
      })
    }

    const photoUrl = await uploadAttendancePhoto(photoBase64, employeeId.trim())

    const employee = await EmployeeFace.create({
      employeeId: employeeId.trim(),
      name: name.trim(),
      department: department?.trim() || 'Staff',
      faceDescriptor,
      photoUrl,
    })

    res.status(201).json({
      success: true,
      message: `${employee.name} registered successfully.`,
      data: employee,
    })
  } catch (error) {
    next(error)
  }
}

export const getRegisteredEmployees = async (_req, res, next) => {
  try {
    const EmployeeFace = getEmployeeFaceModel()
    const employees = await EmployeeFace.find({ isActive: true }).sort({ createdAt: -1 }).lean()

    res.status(200).json({
      success: true,
      data: employees,
    })
  } catch (error) {
    next(error)
  }
}

export const deleteRegisteredEmployee = async (req, res, next) => {
  try {
    const { id } = req.params
    const EmployeeFace = getEmployeeFaceModel()
    const deleted = await EmployeeFace.findByIdAndDelete(id)

    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Employee not found.' })
    }

    res.status(200).json({ success: true, message: 'Employee removed.' })
  } catch (error) {
    next(error)
  }
}

export const markAttendance = async (req, res, next) => {
  try {
    const { employeeId, confidence } = req.body

    if (!employeeId) {
      return res.status(400).json({ success: false, message: 'employeeId is required.' })
    }

    const EmployeeFace = getEmployeeFaceModel()
    const AttendanceRecord = getAttendanceRecordModel()

    const employee = await EmployeeFace.findOne({ employeeId: employeeId.trim(), isActive: true }).lean()
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Registered employee not found.' })
    }

    const today = getTodayDateString()
    const existing = await AttendanceRecord.findOne({ employeeId: employee.employeeId, date: today })

    const now = new Date()
    const { hour, minute } = getISTDateParts(now)
    const totalMinutes = hour * 60 + minute
    const isMorningWindow = totalMinutes >= 10 * 60 && totalMinutes < 12 * 60
    const isOnTime = totalMinutes >= 10 * 60 && totalMinutes < 11 * 60
    const isCheckoutWindow = totalMinutes >= 19 * 60 && totalMinutes < 23 * 60

    if (!isMorningWindow && !isCheckoutWindow) {
      return res.status(200).json({
        success: false,
        outsideWindow: true,
        message: 'Attendance is closed. Morning: 10:00 AM – 12:00 PM | Check-Out: 7:00 PM – 11:00 PM.',
      })
    }

    if (isCheckoutWindow) {
      if (existing) {
        if (existing.checkOutTime) {
          return res.status(200).json({
            success: true,
            alreadyMarked: true,
            alreadyCheckedOut: true,
            timedOut: existing.status === 'A',
            message: `${employee.name} already checked out today.`,
            data: existing,
          })
        }

        existing.checkOutTime = now
        await existing.save()

        return res.status(200).json({
          success: true,
          checkedOut: true,
          timedOut: existing.status === 'A',
          message: `${employee.name} checked out successfully!`,
          data: existing,
        })
      }

      const record = await AttendanceRecord.create({
        employeeId: employee.employeeId,
        employeeName: employee.name,
        department: employee.department,
        date: today,
        status: 'A',
        checkInTime: now,
        checkOutTime: now,
        confidence: typeof confidence === 'number' ? confidence : 0,
      })

      return res.status(201).json({
        success: true,
        checkedOut: true,
        timedOut: true,
        message: `No morning check-in! ${employee.name} marked A & checked out.`,
        data: record,
      })
    }

    if (existing) {
      return res.status(200).json({
        success: true,
        alreadyMarked: true,
        timedOut: existing.status === 'A',
        message: `${employee.name} is already marked ${existing.status} today.`,
        data: existing,
      })
    }

    const status = 'P'
    const isLate = !isOnTime

    const record = await AttendanceRecord.create({
      employeeId: employee.employeeId,
      employeeName: employee.name,
      department: employee.department,
      date: today,
      status,
      isLate,
      checkInTime: now,
      confidence: typeof confidence === 'number' ? confidence : 0,
    })

    res.status(201).json({
      success: true,
      alreadyMarked: false,
      timedOut: isLate,
      message: isOnTime
        ? `${employee.name} marked P!`
        : `${employee.name} marked P (Late) at ${now.toLocaleTimeString('en-IN', { timeZone: IST_TIMEZONE, hour: '2-digit', minute: '2-digit' })}.`,
      data: record,
    })
  } catch (error) {
    next(error)
  }
}

export const getAttendanceLogs = async (req, res, next) => {
  try {
    const { date, from, to, employeeId } = req.query
    const AttendanceRecord = getAttendanceRecordModel()

    const filter = {}
    if (from || to) {
      filter.date = {}
      if (from) filter.date.$gte = from
      if (to) filter.date.$lte = to
    } else if (date) {
      filter.date = date
    }
    if (employeeId) filter.employeeId = employeeId

    const records = await AttendanceRecord.find(filter).sort({ checkInTime: -1 }).limit(500).lean()

    res.status(200).json({
      success: true,
      data: records,
    })
  } catch (error) {
    next(error)
  }
}

export const updateAttendanceStatus = async (req, res, next) => {
  try {
    const { id } = req.params
    const { status, checkInTime } = req.body

    if (!['P', 'A', 'L'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be P, A, or L.' })
    }

    const AttendanceRecord = getAttendanceRecordModel()
    const updateData = { status }
    if (checkInTime) {
      updateData.checkInTime = new Date(checkInTime)
    }

    const updated = await AttendanceRecord.findByIdAndUpdate(id, updateData, { new: true }).lean()
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Attendance record not found.' })
    }

    res.status(200).json({
      success: true,
      message: `Updated ${updated.employeeName} to ${updated.status}.`,
      data: updated,
    })
  } catch (error) {
    next(error)
  }
}

export const deleteAttendanceLog = async (req, res, next) => {
  try {
    const { id } = req.params
    const AttendanceRecord = getAttendanceRecordModel()
    const deleted = await AttendanceRecord.findByIdAndDelete(id)

    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Attendance record not found.' })
    }

    res.status(200).json({ success: true, message: 'Attendance record deleted.' })
  } catch (error) {
    next(error)
  }
}
