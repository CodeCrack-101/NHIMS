import express from 'express'
import {
  registerEmployeeFace,
  getRegisteredEmployees,
  deleteRegisteredEmployee,
  markAttendance,
  getAttendanceLogs,
} from '../controllers/attendance.controller.js'

const router = express.Router()

router.get('/employees', getRegisteredEmployees)
router.post('/employees', registerEmployeeFace)
router.delete('/employees/:id', deleteRegisteredEmployee)

router.post('/mark', markAttendance)
router.get('/logs', getAttendanceLogs)

export default router
