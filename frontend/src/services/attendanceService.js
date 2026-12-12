import api from './api'

export const attendanceService = {
  getEmployees: async () => {
    const res = await api.get('/attendance/employees')
    return res.data
  },

  registerEmployee: async (payload) => {
    const res = await api.post('/attendance/employees', payload)
    return res.data
  },

  deleteEmployee: async (id) => {
    const res = await api.delete(`/attendance/employees/${id}`)
    return res.data
  },

  markAttendance: async (employeeId, confidence) => {
    const res = await api.post('/attendance/mark', { employeeId, confidence })
    return res.data
  },

  getLogs: async (params = {}) => {
    const res = await api.get('/attendance/logs', { params })
    return res.data
  },

  updateLogStatus: async (id, payload) => {
    const res = await api.patch(`/attendance/logs/${id}`, payload)
    return res.data
  },

  deleteLog: async (id) => {
    const res = await api.delete(`/attendance/logs/${id}`)
    return res.data
  },
}
