import mongoose from 'mongoose'
import { env } from '../config/env.js'
import { User, ROLES } from '../models/User.js'
import { hashPassword } from './crypto.service.js'

export const seedStaffUsers = async () => {
  const staffMembers = [
    { fullName: 'Shifa', email: 'nhshifa@gmail.com', pass: 'shifa@8879' },
    { fullName: 'Pooja', email: 'nhpooja@gmail.com', pass: 'pooja@8879' },
    { fullName: 'Sabira', email: 'nhsabira@gmail.com', pass: 'sabira@8879' },
    { fullName: 'Sapna', email: 'nhsapna@gmail.com', pass: 'sapna@8879' },
  ]

  for (const s of staffMembers) {
    const existing = await User.findOne({ email: s.email })
    if (!existing) {
      const passwordHash = await hashPassword(s.pass)
      await User.create({
        fullName: s.fullName,
        email: s.email,
        passwordHash,
        role: ROLES.EMPLOYEE,
        status: 'active',
        emailVerified: true,
        failedLoginAttempts: 0,
        lockUntil: null,
      })
      console.log(`[Seed] Created staff user: ${s.email}`)
    } else {
      existing.fullName = s.fullName
      existing.role = ROLES.EMPLOYEE
      existing.status = 'active'
      existing.emailVerified = true
      existing.failedLoginAttempts = 0
      existing.lockUntil = null
      // Only set initial password if user doesn't have one; do not overwrite if user or admin updated it
      if (!existing.passwordHash) {
        existing.passwordHash = await hashPassword(s.pass)
      }
      await existing.save()
      console.log(`[Seed] Staff user active: ${s.email}`)
    }
  }
}
