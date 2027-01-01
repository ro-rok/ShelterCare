import type { NextRequest } from 'next/server'
import { ApiError, invalid } from '../api/errors'

export const MAX_DOCUMENT_BYTES = 3 * 1024 * 1024
const MULTIPART_OVERHEAD = 64 * 1024
const MAX_IMAGE_DIMENSION = 6000
const MAX_IMAGE_PIXELS = 20_000_000

const bytesAt = (buffer: Buffer, offset: number, text: string) =>
  buffer.subarray(offset, offset + text.length).toString('latin1') === text

export interface ValidatedContent {
  kind: 'image' | 'pdf'
  mimeType: string
  extension: string
  width?: number
  height?: number
}

function dimensions(width: number, height: number) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) return null
  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION || width * height > MAX_IMAGE_PIXELS) {
    throw invalid(`Image dimensions are too large (maximum ${MAX_IMAGE_DIMENSION}px per side and 20 megapixels)`)
  }
  return { width, height }
}

function validateJpeg(buffer: Buffer) {
  if (!bytesAt(buffer, 0, '\xff\xd8')) return null
  let offset = 2
  while (offset + 4 <= buffer.length) {
    while (buffer[offset] === 0xff) offset += 1
    if (offset >= buffer.length) break
    const marker = buffer[offset]
    offset += 1
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (offset + 2 > buffer.length) return null
    const length = buffer.readUInt16BE(offset)
    if (length < 2 || offset + length > buffer.length) return null
    const isSof = (marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)
    if (isSof) {
      if (length < 7) return null
      const size = dimensions(buffer.readUInt16BE(offset + 3), buffer.readUInt16BE(offset + 5))
      if (!size) return null
      // JPEG data must end close to EOI; this also rejects simple executable/polyglot suffixes.
      const eoi = buffer.lastIndexOf(Buffer.from([0xff, 0xd9]))
      if (eoi < offset || buffer.length - (eoi + 2) > 16) return null
      return { kind: 'image' as const, mimeType: 'image/jpeg', extension: 'jpg', ...size }
    }
    if (marker === 0xda) break
    offset += length
  }
  return null
}

function validatePng(buffer: Buffer) {
  if (!bytesAt(buffer, 0, '\x89PNG\r\n\x1a\n')) return null
  if (buffer.length < 33 || buffer.readUInt32BE(8) !== 13 || bytesAt(buffer, 12, 'IHDR') === false) return null
  const width = buffer.readUInt32BE(16)
  const height = buffer.readUInt32BE(20)
  const size = dimensions(width, height)
  if (!size) return null
  const bitDepth = buffer[24]
  const colorType = buffer[25]
  if (![1, 2, 4, 8, 16].includes(bitDepth) || ![0, 2, 3, 4, 6].includes(colorType)) return null

  let offset = 8
  let sawEnd = false
  let sawImageData = false
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset)
    if (length > buffer.length || offset + 12 + length > buffer.length) return null
    const type = buffer.subarray(offset + 4, offset + 8).toString('latin1')
    offset += 12 + length
    if (type === 'IDAT' && length > 0) sawImageData = true
    if (type === 'IEND') {
      sawEnd = length === 0
      break
    }
  }
  if (!sawEnd || !sawImageData || buffer.length - offset > 16) return null
  return { kind: 'image' as const, mimeType: 'image/png', extension: 'png', ...size }
}

function validateGif(buffer: Buffer) {
  if (!(bytesAt(buffer, 0, 'GIF87a') || bytesAt(buffer, 0, 'GIF89a'))) return null
  if (buffer.length < 14) return null
  const size = dimensions(buffer.readUInt16LE(6), buffer.readUInt16LE(8))
  if (!size) return null
  const trailer = buffer.lastIndexOf(0x3b)
  if (trailer < 13 || buffer.length - (trailer + 1) > 16) return null
  return { kind: 'image' as const, mimeType: 'image/gif', extension: 'gif', ...size }
}

function validateWebp(buffer: Buffer) {
  if (!(bytesAt(buffer, 0, 'RIFF') && bytesAt(buffer, 8, 'WEBP'))) return null
  if (buffer.length < 20 || buffer.readUInt32LE(4) + 8 > buffer.length + 16) return null
  let offset = 12
  while (offset + 8 <= buffer.length) {
    const type = buffer.subarray(offset, offset + 4).toString('latin1')
    const length = buffer.readUInt32LE(offset + 4)
    const data = offset + 8
    if (length > buffer.length || data + length > buffer.length) return null
    if (type === 'VP8X' && length >= 10) {
      const width = 1 + buffer.readUIntLE(data + 4, 3)
      const height = 1 + buffer.readUIntLE(data + 7, 3)
      const size = dimensions(width, height)
      return size ? { kind: 'image' as const, mimeType: 'image/webp', extension: 'webp', ...size } : null
    }
    if (type === 'VP8 ' && length >= 10 && buffer[data + 3] === 0x9d && buffer[data + 4] === 0x01 && buffer[data + 5] === 0x2a) {
      const size = dimensions(buffer.readUInt16LE(data + 6) & 0x3fff, buffer.readUInt16LE(data + 8) & 0x3fff)
      return size ? { kind: 'image' as const, mimeType: 'image/webp', extension: 'webp', ...size } : null
    }
    if (type === 'VP8L' && length >= 5 && buffer[data] === 0x2f) {
      const bits = buffer.readUInt32LE(data + 1)
      const width = (bits & 0x3fff) + 1
      const height = ((bits >> 14) & 0x3fff) + 1
      const size = dimensions(width, height)
      return size ? { kind: 'image' as const, mimeType: 'image/webp', extension: 'webp', ...size } : null
    }
    offset = data + length + (length % 2)
  }
  return null
}


function validClassicXref(xrefText: string) {
  const lines = xrefText.split(/\r?\n/)
  if (lines[0]?.trim() !== 'xref') return false
  let index = 1
  let entries = 0
  while (index < lines.length && lines[index].trim() !== 'trailer') {
    const subsection = /^(\d+)\s+(\d+)$/.exec(lines[index].trim())
    if (!subsection) return false
    const count = Number(subsection[2])
    if (!Number.isSafeInteger(count) || count < 0 || entries + count > 10_000) return false
    index += 1
    for (let entry = 0; entry < count; entry += 1, index += 1) {
      if (!/^\d{10} \d{5} [nf]\s?$/.test(lines[index] ?? '')) return false
    }
    entries += count
  }
  if (lines[index]?.trim() !== 'trailer' || entries === 0) return false
  const trailer = lines.slice(index).join('\n')
  return /\/Root\s+\d+\s+\d+\s+R/.test(trailer) && /startxref\s+\d+/.test(trailer)
}

function validatePdf(buffer: Buffer) {
  const first = buffer.subarray(0, Math.min(buffer.length, 1024)).toString('latin1')
  const header = first.indexOf('%PDF-')
  if (header < 0 || !/^%PDF-(1\.[0-7]|2\.0)/.test(first.slice(header))) return null
  const text = buffer.toString('latin1')
  const tail = buffer.subarray(Math.max(0, buffer.length - 2048)).toString('latin1')
  const start = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(tail)
  if (!start || !/\n\d+\s+\d+\s+obj\b/.test(text)) return null
  const xrefOffset = Number(start[1])
  if (!Number.isSafeInteger(xrefOffset) || xrefOffset < 0 || xrefOffset >= buffer.length) return null
  const atXref = text.slice(xrefOffset)
  const classic = validClassicXref(atXref)
  const stream = /^\d+\s+\d+\s+obj\b/.test(atXref) && /\/Type\s*\/XRef\b/.test(atXref) && /\/Root\s+\d+\s+\d+\s+R/.test(atXref)
  if (!classic && !stream) return null
  // Basic active-content exclusion. This is not a malware scanner or a complete PDF parser.
  if (/\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|SubmitForm|Encrypt)\b/.test(text)) return null
  return { kind: 'pdf' as const, mimeType: 'application/pdf', extension: 'pdf' }
}

/** Validates real bytes and basic container structure; it is not a malware scanner. */
export function validateDocumentContent(buffer: Buffer): ValidatedContent {
  if (!buffer.length) throw invalid('The file is empty')
  const validated = validateJpeg(buffer) ?? validatePng(buffer) ?? validateGif(buffer) ?? validateWebp(buffer) ?? validatePdf(buffer)
  if (!validated) {
    throw invalid('Only structurally valid JPEG, PNG, GIF, WebP images or PDF files are allowed')
  }
  return validated
}

const tooLarge = () => new ApiError(413, 'TOO_LARGE', 'File too large (max 3MB)')

export function sanitizeFilename(name: string, extension: string): string {
  const base = name.split(/[\\/]/).at(-1) || 'document'
  const withoutControl = [...base].filter(char => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127).join('')
  const cleaned = withoutControl.replace(/[^A-Za-z0-9._()\- ]+/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+/, '')
  const limited = (cleaned || `document.${extension}`).slice(0, 120)
  const suffix = limited.includes('.') ? limited.split('.').at(-1)?.toLowerCase() : ''
  const allowed = extension === 'jpg' ? ['jpg', 'jpeg'] : [extension]
  if (suffix && !allowed.includes(suffix)) throw invalid('The filename extension does not match the file content')
  return limited
}

export interface SecureUploadInput {
  buffer: Buffer
  content: ValidatedContent
  filename: string
  fields: Record<string, string>
}

/** Multipart parsing for the document endpoint: exactly one file, at most 3 MB. */
export async function readSecureDocumentUpload(req: NextRequest): Promise<SecureUploadInput> {
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data')) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be multipart/form-data')
  }
  if (Number(req.headers.get('content-length') ?? 0) > MAX_DOCUMENT_BYTES + MULTIPART_OVERHEAD) throw tooLarge()

  const form = await req.formData().catch(() => null)
  if (!form) throw invalid('Invalid multipart form data')
  const files = form.getAll('file').filter((entry): entry is File => typeof entry !== 'string')
  if (files.length !== 1 || form.getAll('file').length !== 1) throw invalid('Exactly one file is required per upload request')
  const [file] = files
  if (file.size > MAX_DOCUMENT_BYTES) throw tooLarge()
  const buffer = Buffer.from(await file.arrayBuffer())
  if (buffer.length > MAX_DOCUMENT_BYTES) throw tooLarge()
  const content = validateDocumentContent(buffer)
  const filename = sanitizeFilename(file.name || `document.${content.extension}`, content.extension)

  const fields: Record<string, string> = {}
  for (const key of ['field', 'recordId', 'expectedVersion', 'attach']) {
    const value = form.get(key)
    if (typeof value === 'string' && value) fields[key] = value.slice(0, 200)
  }
  return { buffer, content, filename, fields }
}
