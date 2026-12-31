import { describe, expect, it } from 'vitest'
import { sanitizeFilename, validateDocumentContent } from '@/lib/documents/validation'
import { validPdf, validPng } from '../fileFixtures'

describe('document content validation', () => {
  it('accepts a structurally bounded PNG and PDF', () => {
    expect(validateDocumentContent(validPng())).toMatchObject({ kind: 'image', mimeType: 'image/png', width: 1, height: 1 })
    expect(validateDocumentContent(validPdf())).toMatchObject({ kind: 'pdf', mimeType: 'application/pdf' })
  })

  it('rejects active PDF content, malformed images, polyglot suffixes and impossible dimensions', () => {
    const active = validPdf(' /OpenAction << /S /JavaScript /JS (app.alert()) >>')
    expect(() => validateDocumentContent(active)).toThrow(/JPEG, PNG, GIF, WebP/)
    expect(() => validateDocumentContent(validPdf(' /Encrypt 6 0 R'))).toThrow()
    expect(() => validateDocumentContent(Buffer.concat([validPng(), Buffer.alloc(32, 1)]))).toThrow()
    expect(() => validateDocumentContent(Buffer.from('<!doctype html><script>x</script>'))).toThrow()
    const missingRoot = Buffer.from(validPdf().toString('latin1').replace('/Root 1 0 R', '/Xoot 1 0 R'), 'latin1')
    expect(() => validateDocumentContent(missingRoot)).toThrow()
    expect(() => validateDocumentContent(validPdf().subarray(0, -8))).toThrow()
    const huge = validPng()
    huge.writeUInt32BE(9000, 16)
    expect(() => validateDocumentContent(huge)).toThrow(/dimensions/)
    const pixels = validPng()
    pixels.writeUInt32BE(5000, 16)
    pixels.writeUInt32BE(5000, 20)
    expect(() => validateDocumentContent(pixels)).toThrow(/dimensions/)
  })

  it('sanitizes filenames and requires an extension consistent with the bytes', () => {
    expect(sanitizeFilename('..\\nested\\Blood Report (final).PDF', 'pdf')).toBe('Blood Report (final).PDF')
    expect(() => sanitizeFilename('payload.exe', 'pdf')).toThrow(/extension/)
  })
})
