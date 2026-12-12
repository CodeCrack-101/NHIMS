import { v2 as cloudinary } from 'cloudinary'
import crypto from 'crypto'

/**
 * Upload a base64 image directly to the isolated Attendance Cloudinary account
 * without mutating the global IMS cloudinary.config().
 */
export const uploadAttendancePhoto = async (base64Image, publicIdPrefix = 'emp') => {
  const cloudName = process.env.ATTENDANCE_CLOUDINARY_CLOUD_NAME
  const apiKey = process.env.ATTENDANCE_CLOUDINARY_API_KEY
  const apiSecret = process.env.ATTENDANCE_CLOUDINARY_API_SECRET

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Attendance Cloudinary credentials are not configured in .env')
  }

  const timestamp = Math.round(Date.now() / 1000)
  const folder = 'nh_attendance_faces'
  const publicId = `${publicIdPrefix}_${timestamp}`

  const paramsToSign = `folder=${folder}&public_id=${publicId}&timestamp=${timestamp}`
  const signature = crypto
    .createHash('sha1')
    .update(paramsToSign + apiSecret)
    .digest('hex')

  const formData = new FormData()
  formData.append('file', base64Image)
  formData.append('api_key', apiKey)
  formData.append('timestamp', String(timestamp))
  formData.append('signature', signature)
  formData.append('folder', folder)
  formData.append('public_id', publicId)

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    body: formData,
  })

  const data = await res.json()
  if (!res.ok) {
    throw new Error(data?.error?.message || 'Attendance Cloudinary upload failed')
  }

  return data.secure_url
}
