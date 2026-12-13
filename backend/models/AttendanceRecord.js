import mongoose from 'mongoose'
import { getAttendanceDB } from '../config/attendanceDb.js'

const attendanceRecordSchema = new mongoose.Schema(
  {
    employeeId: {
      type: String,
      required: true,
      trim: true,
    },
    employeeName: {
      type: String,
      required: true,
      trim: true,
    },
    department: {
      type: String,
      default: 'Staff',
    },
    date: {
      type: String, // YYYY-MM-DD
      required: true,
    },
    status: {
      type: String,
      enum: ['P', 'A', 'L'],
      default: 'P',
    },
    isLate: {
      type: Boolean,
      default: false,
    },
    checkInTime: {
      type: Date,
      required: true,
    },
    checkOutTime: {
      type: Date,
      default: null,
    },
    confidence: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
)

attendanceRecordSchema.index({ employeeId: 1, date: 1 }, { unique: true })
attendanceRecordSchema.index({ date: -1 })

export const getAttendanceRecordModel = () => {
  const conn = getAttendanceDB()
  return conn.models.AttendanceRecord || conn.model('AttendanceRecord', attendanceRecordSchema)
}
