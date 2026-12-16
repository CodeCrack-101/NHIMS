import { useEffect, useRef, useState } from 'react'
import * as faceapi from '@vladmandic/face-api'
import { Sidebar } from '../components/Sidebar'
import { attendanceService } from '../services/attendanceService'
import '../styles/Attendance.css'

const MATCH_THRESHOLD = 0.5

const getScheduleInfo = (now = new Date()) => {
  const totalMinutes = now.getHours() * 60 + now.getMinutes()
  if (totalMinutes >= 10 * 60 && totalMinutes < 11 * 60) {
    return { isOpen: true, mode: 'MORNING_ONTIME', closedMessage: '' }
  }
  if (totalMinutes >= 11 * 60 && totalMinutes < 12 * 60) {
    return { isOpen: true, mode: 'MORNING_LATE', closedMessage: '' }
  }
  if (totalMinutes >= 19 * 60 && totalMinutes < 23 * 60) {
    return { isOpen: true, mode: 'EVENING_CHECKOUT', closedMessage: '' }
  }
  if (totalMinutes < 10 * 60) {
    return { isOpen: false, mode: 'CLOSED', closedMessage: 'Camera is OFF. Morning attendance starts at 10:00 AM.' }
  }
  if (totalMinutes < 19 * 60) {
    return { isOpen: false, mode: 'CLOSED', closedMessage: 'Camera is OFF. Evening check-out starts at 7:00 PM.' }
  }
  return { isOpen: false, mode: 'CLOSED', closedMessage: 'Camera is OFF. Attendance & check-out closed for today.' }
}

export default function AttendanceScan() {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const intervalRef = useRef(null)
  const cooldownRef = useRef(new Set())

  const [modelsLoaded, setModelsLoaded] = useState(false)
  const [employees, setEmployees] = useState([])
  const [todayLogs, setTodayLogs] = useState([])
  const [schedule, setSchedule] = useState(() => getScheduleInfo())
  const [scanStatus, setScanStatus] = useState({
    type: 'idle',
    message: 'Loading face recognition models...',
  })

  const todayStr = new Date().toISOString().slice(0, 10)

  const loadTodayLogs = async () => {
    try {
      const res = await attendanceService.getLogs({ date: todayStr })
      if (res.success) setTodayLogs(res.data || [])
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

        const empRes = await attendanceService.getEmployees()
        if (!active) return

        const empList = empRes.data || []
        setEmployees(empList)
        setModelsLoaded(true)

        if (empList.length === 0) {
          setScanStatus({
            type: 'warning',
            message: 'No employees registered yet. Register employees in Attendance Admin first.',
          })
        } else {
          setScanStatus({
            type: 'idle',
            message: 'Camera ready. Look at the camera to mark attendance automatically.',
          })
        }

        await loadTodayLogs()
      } catch (err) {
        if (active) {
          setScanStatus({
            type: 'error',
            message: err?.message || 'Unable to initialize camera or face models.',
          })
        }
      }
    }

    init()

    const scheduleTimer = setInterval(() => {
      setSchedule(getScheduleInfo())
    }, 10000)

    return () => {
      active = false
      clearInterval(scheduleTimer)
      if (intervalRef.current) clearInterval(intervalRef.current)
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop())
        streamRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (!modelsLoaded) return

    let active = true

    const stopCamera = () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop())
        streamRef.current = null
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null
      }
      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d')
        ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height)
      }
    }

    const startCamera = async () => {
      if (streamRef.current) return
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        })
        if (!active) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
        }
      } catch (err) {
        if (active) {
          setScanStatus({
            type: 'error',
            message: err?.message || 'Unable to access camera.',
          })
        }
      }
    }

    if (schedule.isOpen) {
      startCamera()
    } else {
      stopCamera()
      setScanStatus({
        type: 'warning',
        message: schedule.closedMessage,
      })
    }

    return () => {
      active = false
    }
  }, [modelsLoaded, schedule.isOpen, schedule.closedMessage])

  useEffect(() => {
    if (!modelsLoaded || employees.length === 0 || !schedule.isOpen) return

    const labeledDescriptors = employees.map(
      (emp) =>
        new faceapi.LabeledFaceDescriptors(
          emp.employeeId,
          [new Float32Array(emp.faceDescriptor)]
        )
    )
    const faceMatcher = new faceapi.FaceMatcher(labeledDescriptors, MATCH_THRESHOLD)

    intervalRef.current = setInterval(async () => {
      const video = videoRef.current
      const canvas = canvasRef.current
      if (!video || !canvas || video.readyState !== 4) return

      const displaySize = { width: video.videoWidth, height: video.videoHeight }
      faceapi.matchDimensions(canvas, displaySize)

      const detection = await faceapi
        .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }))
        .withFaceLandmarks()
        .withFaceDescriptor()

      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      if (!detection) return

      const resized = faceapi.resizeResults(detection, displaySize)
      const match = faceMatcher.findBestMatch(detection.descriptor)

      const box = resized.detection.box
      ctx.strokeStyle = match.label === 'unknown' ? '#ef4444' : '#22c55e'
      ctx.lineWidth = 3
      ctx.strokeRect(box.x, box.y, box.width, box.height)

      if (match.label === 'unknown') {
        setScanStatus({
          type: 'warning',
          message: 'Face detected, but not recognized. Please register first.',
        })
        return
      }

      const matchedEmp = employees.find((e) => e.employeeId === match.label)
      if (!matchedEmp) return

      if (cooldownRef.current.has(matchedEmp.employeeId)) return
      cooldownRef.current.add(matchedEmp.employeeId)
      setTimeout(() => cooldownRef.current.delete(matchedEmp.employeeId), 8000)

      try {
        const confidence = Math.round((1 - match.distance) * 100)
        const res = await attendanceService.markAttendance(matchedEmp.employeeId, confidence)
        const timeStr = new Date(res.data?.checkInTime || Date.now()).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })

        if (res.tooEarly || res.outsideWindow) {
          setScanStatus({
            type: 'warning',
            message: `${matchedEmp.name} (${matchedEmp.employeeId}) — ${res.message}`,
          })
          return
        }

        const markedStatus = res.data?.status || (res.timedOut ? 'A' : 'P')
        if (res.checkedOut) {
          const outTimeStr = new Date(res.data?.checkOutTime || Date.now()).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })
          setScanStatus({
            type: 'success',
            message: `${matchedEmp.name} (${matchedEmp.employeeId}) — Checked out at ${outTimeStr} (${markedStatus})`,
          })
        } else if (res.alreadyCheckedOut) {
          const outTimeStr = new Date(res.data?.checkOutTime || Date.now()).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })
          setScanStatus({
            type: 'warning',
            message: `${matchedEmp.name} (${matchedEmp.employeeId}) — Already checked out today at ${outTimeStr}`,
          })
        } else {
          const isLate = Boolean(res.data?.isLate || res.timedOut)
          setScanStatus({
            type: markedStatus === 'A' ? 'error' : isLate ? 'warning' : 'success',
            message: res.alreadyMarked
              ? `${matchedEmp.name} (${matchedEmp.employeeId}) — Already marked ${markedStatus}${isLate ? ' (Late)' : ''} today at ${timeStr}`
              : isLate
                ? `${matchedEmp.name} (${matchedEmp.employeeId}) — Marked P (Late) at ${timeStr}`
                : markedStatus === 'A'
                  ? `${matchedEmp.name} (${matchedEmp.employeeId}) — Marked A at ${timeStr}`
                  : `${matchedEmp.name} (${matchedEmp.employeeId}) — Marked P at ${timeStr}`,
          })
        }

        await loadTodayLogs()
      } catch (err) {
        setScanStatus({
          type: 'error',
          message: err?.response?.data?.message || 'Failed to mark attendance.',
        })
      }
    }, 900)

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [modelsLoaded, employees, schedule.isOpen])

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <Sidebar />
      <main style={{ flex: 1, overflowY: 'auto' }}>
        <div className="attendance-page">
      <div className="attendance-header">
        <h1>Face Recognition Attendance</h1>
        <span style={{ fontSize: '0.9rem', color: '#4b5563', fontWeight: 600 }}>
          On-Time: 10:00 AM – 11:00 AM (P) | Late: 11:00 AM – 12:00 PM (P - Late) | Check-Out: 7:00 PM – 11:00 PM | Date: {todayStr}
        </span>
      </div>

      <div className="attendance-grid">
        <div className="attendance-card">
          <div className="camera-box">
            <video ref={videoRef} autoPlay muted playsInline />
            <canvas ref={canvasRef} />
          </div>

          <div className={`scan-status-banner ${scanStatus.type}`}>
            <span>{scanStatus.message}</span>
          </div>
        </div>

        <div className="attendance-card">
          <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Today&apos;s Attendance ({todayLogs.length})</h2>
          {todayLogs.length === 0 ? (
            <p style={{ color: '#6b7280' }}>No attendance marked today yet.</p>
          ) : (
            <table className="attendance-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Status</th>
                  <th>Check-In</th>
                  <th>Check-Out</th>
                </tr>
              </thead>
              <tbody>
                {todayLogs.map((log) => (
                  <tr key={log._id}>
                    <td>
                      <strong>{log.employeeName}</strong>
                      <div style={{ fontSize: '0.8rem', color: '#6b7280' }}>{log.employeeId}</div>
                    </td>
                    <td>
                      <span className={log.status === 'P' ? 'badge-p' : 'badge-a'}>
                        {log.status}{log.isLate ? ' (Late)' : ''}
                      </span>
                    </td>
                    <td>
                      {new Date(log.checkInTime).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td>
                      {log.checkOutTime
                        ? new Date(log.checkOutTime).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
      </main>
    </div>
  )
}
