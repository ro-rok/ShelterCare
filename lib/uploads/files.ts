import { unavailable } from '../api/errors'

const bytesAt = (buffer: Buffer, offset: number, text: string) =>
  buffer.subarray(offset, offset + text.length).toString('latin1') === text

/** Decided from the file's own bytes; the declared type and name are not trusted. */
export function sniffType(buffer: Buffer): string | null {
  if (buffer.length < 12) return null
  if (bytesAt(buffer, 0, '\xff\xd8\xff')) return 'image/jpeg'
  if (bytesAt(buffer, 0, '\x89PNG\r\n\x1a\n')) return 'image/png'
  if (bytesAt(buffer, 0, 'GIF87a') || bytesAt(buffer, 0, 'GIF89a')) return 'image/gif'
  if (bytesAt(buffer, 0, 'RIFF') && bytesAt(buffer, 8, 'WEBP')) return 'image/webp'
  if (bytesAt(buffer, 4, 'ftyp') && /^(heic|heix|hevc|heif|mif1|msf1)$/.test(buffer.subarray(8, 12).toString('latin1'))) {
    return 'image/heic'
  }
  if (bytesAt(buffer, 0, '%PDF-')) return 'application/pdf'
  return null
}

export function assertStorageConfigured(): void {
  const { CLOUDINARY_URL, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env
  if (!CLOUDINARY_URL && !(CLOUDINARY_CLOUD_NAME && CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET)) {
    throw unavailable('NOT_CONFIGURED', 'File storage is not configured')
  }
}
