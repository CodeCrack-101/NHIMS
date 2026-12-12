import mongoose from 'mongoose'

let attendanceConnection = null

export const getAttendanceDB = () => {
  if (attendanceConnection) return attendanceConnection

  const uri = process.env.ATTENDANCE_MONGO_URI
  if (!uri) {
    throw new Error('ATTENDANCE_MONGO_URI is not configured in .env')
  }

  attendanceConnection = mongoose.createConnection(uri, {
    dbName: 'nh_attendance',
    autoIndex: true,
    serverSelectionTimeoutMS: 15000,
  })

  attendanceConnection.on('connected', () => {
    console.log('[AttendanceDB] Connected to separate Attendance MongoDB')
  })

  attendanceConnection.on('error', (err) => {
    console.error('[AttendanceDB] Connection error:', err.message)
  })

  return attendanceConnection
}
