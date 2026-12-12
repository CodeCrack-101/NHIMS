import express from 'express'
import {
  registerEmployeeFace,
  getRegisteredEmployees,
  deleteRegisteredEmployee,
  markAttendance,
  getAttendanceLogs,
  updateAttendanceStatus,
  deleteAttendanceLog,
} from '../controllers/attendance.controller.js'

const router = express.Router()

router.get('/employees', getRegisteredEmployees)
router.post('/employees', registerEmployeeFace)
router.delete('/employees/:id', deleteRegisteredEmployee)

router.post('/mark', markAttendance)
router.get('/logs', getAttendanceLogs)
router.patch('/logs/:id', updateAttendanceStatus)
router.delete('/logs/:id', deleteAttendanceLog)

export default router
