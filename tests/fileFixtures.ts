import { deflateSync } from 'node:zlib'

export const validPng = (pixel = 0) => {
  const data = deflateSync(Buffer.from([pixel]))
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    Buffer.from([0, 0, 0, 13]),
    Buffer.from('IHDR', 'latin1'),
    Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]),
    Buffer.alloc(4),
    Buffer.from([0, 0, 0, data.length]),
    Buffer.from('IDAT', 'latin1'),
    data,
    Buffer.alloc(4),
    Buffer.from([0, 0, 0, 0]),
    Buffer.from('IEND', 'latin1'),
    Buffer.alloc(4),
  ])
}

export const validPdf = (catalogExtra = '') => {
  const stream = Buffer.from('BT /F1 12 Tf 32 720 Td (Synthetic test document) Tj ET')
  const objects = [
    Buffer.from(`<< /Type /Catalog /Pages 2 0 R${catalogExtra} >>`),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    Buffer.from('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 500] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>'),
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'),
    Buffer.concat([Buffer.from(`<< /Length ${stream.length} >>\nstream\n`), stream, Buffer.from('\nendstream')]),
  ]
  const chunks = [Buffer.from('%PDF-1.4\n')]
  const offsets = [0]
  let length = chunks[0].length
  objects.forEach((object, index) => {
    offsets.push(length)
    const chunk = Buffer.concat([Buffer.from(`${index + 1} 0 obj\n`), object, Buffer.from('\nendobj\n')])
    chunks.push(chunk)
    length += chunk.length
  })
  const xref = length
  const table = Buffer.concat([
    Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`),
    ...offsets.slice(1).map(offset => Buffer.from(`${String(offset).padStart(10, '0')} 00000 n \n`)),
  ])
  const trailer = Buffer.from(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return Buffer.concat([...chunks, table, trailer])
}
