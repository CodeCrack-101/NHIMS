import app from './app.js'
import { env } from './config/env.js'
import { connectDB } from './config/db.js'
import { seedStaffUsers } from './services/seedStaff.js'
import { autoMarkAbsentAfterNoon } from './controllers/attendance.controller.js'

const startServer = async () => {
  await connectDB()
  seedStaffUsers().catch((err) => console.error('[Seed Error]:', err.message))

  autoMarkAbsentAfterNoon()
  const absentTimer = setInterval(autoMarkAbsentAfterNoon, 60 * 1000)

  const server = app.listen(env.PORT, () => {
    console.log(`[Server] Enterprise CRM Auth API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`)
  })

  const shutdown = (signal) => {
    console.log(`[Server] Received ${signal}. Closing HTTP server...`)
    clearInterval(absentTimer)
    server.close(() => {
      process.exit(0)
    })
  }

  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))
}

startServer()
