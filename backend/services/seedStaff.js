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
    const normalizedEmail = s.email.trim().toLowerCase()
    // Explicitly select passwordHash (schema has select: false) so we never mistake an existing hash for missing
    const existing = await User.findOne({ email: normalizedEmail }).select('+passwordHash')

    if (!existing) {
      const passwordHash = await hashPassword(s.pass)
      await User.create({
        fullName: s.fullName,
        email: normalizedEmail,
        passwordHash,
        role: ROLES.EMPLOYEE,
        status: 'active',
        emailVerified: true,
        failedLoginAttempts: 0,
        lockUntil: null,
      })
      console.log(`[Seed] Created staff user: ${normalizedEmail}`)
    } else if (!existing.passwordHash) {
      // Only repair if passwordHash is genuinely missing in DB; never overwrite an admin/user-updated password
      existing.passwordHash = await hashPassword(s.pass)
      existing.emailVerified = true
      await existing.save()
      console.log(`[Seed] Repaired missing password for staff user: ${normalizedEmail}`)
    } else {
      console.log(`[Seed] Staff user exists (preserving saved password & status): ${normalizedEmail}`)
    }
  }
}
