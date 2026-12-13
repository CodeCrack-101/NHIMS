import { useEffect, useRef, useState } from 'react'
import * as faceapi from '@vladmandic/face-api'
import { Sidebar } from '../components/Sidebar'
import { attendanceService } from '../services/attendanceService'
import '../styles/Attendance.css'

export default function AttendanceAdmin() {
  const videoRef = useRef(null)
  const streamRef = useRef(null)

  const [modelsLoaded, setModelsLoaded] = useState(false)
  const [employeeId, setEmployeeId] = useState('')
  const [name, setName] = useState('')
  const [department, setDepartment] = useState('Staff')
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const now = new Date()
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const [employees, setEmployees] = useState([])
  const [logs, setLogs] = useState([])
  const [fromDate, setFromDate] = useState(todayStr)
  const [toDate, setToDate] = useState(todayStr)
  const [searchName, setSearchName] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')

  const fetchEmployees = async () => {
    try {
      const res = await attendanceService.getEmployees()
      if (res.success) setEmployees(res.data || [])
    } catch {
      // ignore
    }
  }

  const fetchLogs = async (from = fromDate, to = toDate) => {
    try {
      const params = {}
      if (from) params.from = from
      if (to) params.to = to
      const res = await attendanceService.getLogs(params)
      if (res.success) setLogs(res.data || [])
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    let active = true

    const init = async () => {
      try {
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
          faceapi.nets.faceLandmark68Net.loadFromUri('/models'),
          faceapi.nets.faceRecognitionNet.loadFromUri('/models'),
        ])
        if (!active) return
        setModelsLoaded(true)

        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        })
        if (!active) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) videoRef.current.srcObject = stream
      } catch (err) {
        if (active) {
          setFeedback({ type: 'error', text: err?.message || 'Camera or model load failed.' })
        }
      }
    }

    init()
    fetchEmployees()
    fetchLogs(fromDate, toDate)

    return () => {
      active = false
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop())
      }
    }
  }, [])

  const handleRegister = async (e) => {
    e.preventDefault()
    if (!modelsLoaded || !videoRef.current) return

    setSubmitting(true)
    setFeedback(null)

    try {
      const video = videoRef.current
      const detection = await faceapi
        .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }))
        .withFaceLandmarks()
        .withFaceDescriptor()

      if (!detection) {
        setFeedback({ type: 'error', text: 'No face detected. Look clearly at the camera and try again.' })
        setSubmitting(false)
        return
      }

      const snapCanvas = document.createElement('canvas')
      snapCanvas.width = video.videoWidth || 640
      snapCanvas.height = video.videoHeight || 480
      snapCanvas.getContext('2d').drawImage(video, 0, 0, snapCanvas.width, snapCanvas.height)
      const photoBase64 = snapCanvas.toDataURL('image/jpeg', 0.85)

      const res = await attendanceService.registerEmployee({
        employeeId: employeeId.trim(),
        name: name.trim(),
        department: department.trim() || 'Staff',
        faceDescriptor: Array.from(detection.descriptor),
        photoBase64,
      })

      setFeedback({ type: 'success', text: res.message || 'Employee registered!' })
      setEmployeeId('')
      setName('')
      setDepartment('Staff')
      await fetchEmployees()
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || err?.message || 'Registration failed.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (id) => {
    try {
      await attendanceService.deleteEmployee(id)
      await fetchEmployees()
    } catch {
      // ignore
    }
  }

  const filteredLogs = logs.filter((log) => {
    if (statusFilter !== 'ALL' && log.status !== statusFilter) return false
    if (!searchName.trim()) return true
    const q = searchName.trim().toLowerCase()
    return (
      String(log.employeeName || '').toLowerCase().includes(q) ||
      String(log.employeeId || '').toLowerCase().includes(q) ||
      String(log.department || '').toLowerCase().includes(q)
    )
  })

  const handleExportExcel = () => {
    if (filteredLogs.length === 0) return
    const headers = ['Employee ID', 'Name', 'Department', 'Date', 'Status', 'Check-In Time']
    const rows = filteredLogs.map((log) => [
      log.employeeId,
      log.employeeName,
      log.department || 'Staff',
      log.date,
      log.status,
      new Date(log.checkInTime).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    ])
    const csvContent = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `attendance_${fromDate || 'start'}_to_${toDate || 'end'}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleExportPdf = () => {
    if (filteredLogs.length === 0) return
    const printWin = window.open('', '_blank', 'width=900,height=650')
    if (!printWin) return

    const rowsHtml = filteredLogs
      .map(
        (log) => `
        <tr>
          <td>${log.employeeId}</td>
          <td>${log.employeeName}</td>
          <td>${log.department || 'Staff'}</td>
          <td>${log.date}</td>
          <td><strong>${log.status}</strong></td>
          <td>${new Date(log.checkInTime).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}</td>
        </tr>`
      )
      .join('')

    printWin.document.write(`
      <html>
        <head>
          <title>Attendance Report - ${fromDate || 'Start'} to ${toDate || 'End'}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 24px; color: #111827; }
            h2 { margin-bottom: 4px; }
            p { color: #6b7280; margin-top: 0; }
            table { width: 100%; border-collapse: collapse; margin-top: 16px; }
            th, td { border: 1px solid #d1d5db; padding: 8px 10px; text-align: left; font-size: 13px; }
            th { background: #f3f4f6; }
          </style>
        </head>
        <body>
          <h2>Attendance Register</h2>
          <p>Date: ${fromDate || 'Start'} to ${toDate || 'End'} | Total Records: ${filteredLogs.length}</p>
          <table>
            <thead>
              <tr>
                <th>Employee ID</th>
                <th>Name</th>
                <th>Department</th>
                <th>Date</th>
                <th>Status</th>
                <th>Check-In Time</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <script>window.onload = () => { window.print(); }</script>
        </body>
      </html>
    `)
    printWin.document.close()
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <Sidebar />
      <main style={{ flex: 1, overflowY: 'auto' }}>
        <div className="attendance-page">
      <div className="attendance-header">
        <h1>Attendance Admin &amp; Face Registration</h1>
      </div>

      <div className="attendance-grid">
        <div className="attendance-card">
          <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Register Employee Face</h2>
          <div className="camera-box" style={{ marginBottom: 16 }}>
            <video ref={videoRef} autoPlay muted playsInline />
          </div>

          <form className="attendance-form" onSubmit={handleRegister}>
            <label>
              Employee ID
              <input
                type="text"
                placeholder="e.g. EMP001"
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                required
              />
            </label>
            <label>
              Full Name
              <input
                type="text"
                placeholder="e.g. Rahul Sharma"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>
            <label>
              Department / Role
              <input
                type="text"
                placeholder="e.g. Sales"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              />
            </label>

            {feedback && (
              <div className={`scan-status-banner ${feedback.type}`}>{feedback.text}</div>
            )}

            <button type="submit" className="btn-pill" disabled={!modelsLoaded || submitting}>
              {submitting ? 'Capturing & Saving...' : 'Capture Face & Register'}
            </button>
          </form>
        </div>

        <div className="attendance-card">
          <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Registered Employees ({employees.length})</h2>
          <div style={{ overflowX: 'auto', width: '100%' }}>
        <table className="attendance-table">
            <thead>
              <tr>
                <th>Photo</th>
                <th>Name</th>
                <th>ID</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((emp) => (
                <tr key={emp._id}>
                  <td>
                    <img src={emp.photoUrl} alt={emp.name} className="emp-avatar" />
                  </td>
                  <td>
                    <strong>{emp.name}</strong>
                    <div style={{ fontSize: '0.8rem', color: '#6b7280' }}>{emp.department}</div>
                  </td>
                  <td>{emp.employeeId}</td>
                  <td>
                    <button type="button" className="btn-pill" style={{ color: '#dc2626', padding: '5px 12px', fontSize: '0.8rem' }} onClick={() => handleDelete(emp._id)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </div>
      </div>

      <div className="attendance-card" style={{ marginTop: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Attendance Register ({filteredLogs.length})</h2>

          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            {/* Search */}
            <input
              type="text"
              placeholder="Search by name, ID, or dept..."
              value={searchName}
              onChange={(e) => setSearchName(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #d1d5db', minWidth: 200, boxSizing: 'border-box' }}
            />

            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              title="Filter by Status"
              style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #d1d5db', backgroundColor: '#fff' }}
            >
              <option value="ALL">All Status</option>
              <option value="P">Present (P)</option>
              <option value="L">Late (L)</option>
              <option value="A">Absent (A)</option>
            </select>

            {/* Date Filter */}
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <input
                type="date"
                value={fromDate}
                title="From Date"
                onChange={(e) => {
                  const val = e.target.value
                  setFromDate(val)
                  fetchLogs(val, toDate)
                }}
                style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #d1d5db' }}
              />
              <span style={{ fontSize: '0.85rem', color: '#6b7280' }}>to</span>
              <input
                type="date"
                value={toDate}
                title="To Date"
                onChange={(e) => {
                  const val = e.target.value
                  setToDate(val)
                  fetchLogs(fromDate, val)
                }}
                style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #d1d5db' }}
              />
              {(fromDate || toDate) && (
                <button
                  type="button"
                  className="btn-pill"
                  onClick={() => {
                    setFromDate('')
                    setToDate('')
                    fetchLogs('', '')
                  }}
                >
                  All Dates
                </button>
              )}
            </div>

            {/* Download */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="btn-pill"
                onClick={handleExportExcel}
                disabled={filteredLogs.length === 0}
              >
                Excel (CSV)
              </button>
              <button
                type="button"
                className="btn-pill"
                onClick={handleExportPdf}
                disabled={filteredLogs.length === 0}
              >
                PDF
              </button>
            </div>
          </div>
        </div>

        <div style={{ overflowX: 'auto', width: '100%' }}>
        <table className="attendance-table">
          <thead>
            <tr>
              <th>Employee ID</th>
              <th>Name</th>
              <th>Department</th>
              <th>Date</th>
              <th>Status</th>
              <th>Check-In Time</th>
              <th>Check-Out Time</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {filteredLogs.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', color: '#6b7280' }}>
                  No records found.
                </td>
              </tr>
            ) : (
              filteredLogs.map((log) => (
                <tr key={log._id}>
                  <td>{log.employeeId}</td>
                  <td>{log.employeeName}</td>
                  <td>{log.department}</td>
                  <td>{log.date}</td>
                  <td>
                    <select
                      value={log.status}
                      onChange={async (e) => {
                        const newStatus = e.target.value
                        try {
                          const res = await attendanceService.updateLogStatus(log._id, { status: newStatus })
                          if (res.success && res.data) {
                            setLogs((prev) => prev.map((item) => (item._id === log._id ? res.data : item)))
                          }
                        } catch (err) {
                          console.error('Failed to update status:', err)
                        }
                      }}
                      style={{
                        padding: '4px 8px',
                        borderRadius: 999,
                        fontWeight: 700,
                        border: '1px solid #d1d5db',
                        backgroundColor: log.status === 'P' ? '#dcfce7' : log.status === 'L' ? '#fef3c7' : '#fee2e2',
                        color: log.status === 'P' ? '#166534' : log.status === 'L' ? '#92400e' : '#991b1b',
                        cursor: 'pointer',
                      }}
                    >
                      <option value="P">P</option>
                      <option value="L">L</option>
                      <option value="A">A</option>
                    </select>
                  </td>
                  <td>
                    {new Date(log.checkInTime).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </td>
                  <td>
                    {log.checkOutTime
                      ? new Date(log.checkOutTime).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })
                      : '—'}
                  </td>
                  <td>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await attendanceService.deleteLog(log._id)
                          if (res.success) {
                            setLogs((prev) => prev.filter((item) => item._id !== log._id))
                          }
                        } catch (err) {
                          console.error('Failed to delete log:', err)
                        }
                      }}
                      style={{
                        padding: '4px 10px',
                        borderRadius: 6,
                        border: 'none',
                        backgroundColor: '#fee2e2',
                        color: '#b91c1c',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        </div>
      </div>
    </div>
      </main>
    </div>
  )
}
