import mongoose from 'mongoose'
import { getAttendanceDB } from '../config/attendanceDb.js'

const employeeFaceSchema = new mongoose.Schema(
  {
    employeeId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    department: {
      type: String,
      default: 'Staff',
      trim: true,
    },
    faceDescriptor: {
      type: [Number],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length === 128,
        message: 'Face descriptor must be a 128-element vector',
      },
    },
    photoUrl: {
      type: String,
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
)

export const getEmployeeFaceModel = () => {
  const conn = getAttendanceDB()
  return conn.models.EmployeeFace || conn.model('EmployeeFace', employeeFaceSchema)
}
