import { asset } from '../links'
// Invented files. Nothing here came from a real animal, person or place.
import type { Fixtures } from './engine/api'

const picture = (title: string, body: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480"><rect width="640" height="480" fill="#d8e8f4"/>${body}<text x="320" y="448" font-family="system-ui, sans-serif" font-size="24" text-anchor="middle" fill="#0f2536">${title}</text></svg>`)

export const fixtures: Fixtures = {
  image: {
    portrait: asset('synthetic-photo.svg'),
    gps: picture('Invented location photo', '<path d="M0 320C180 260 300 380 640 250V400H0Z" fill="#8fd0ff"/><path d="M320 110a62 62 0 0 1 62 62c0 46-62 118-62 118s-62-72-62-118a62 62 0 0 1 62-62Z" fill="#0f2536"/><circle cx="320" cy="172" r="22" fill="#ffb800"/>'),
    prescription: picture('Invented prescription page', '<rect x="190" y="50" width="260" height="360" fill="#fff" stroke="#0f2536" stroke-width="4"/><path d="M222 112h150M222 160h196M222 200h170M222 240h196M222 280h120" stroke="#51667a" stroke-width="9" stroke-linecap="round"/>'),
    report: asset('synthetic-photo.svg'),
  },
  pdf: asset('synthetic-report.pdf'),
}

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAKAAAAB4CAIAAAD6wG44AAAB3klEQVR42u3d0U3DQBRE0fRDJ9BRSqAzOkgJFJAC8otAcmJ7vX7zONItYDXnL95VLrfvuxp3MQFgARZgARZgARZgwAIswAIswAIswIAFWIAFWIDVFPj6/racc6YCP52syHwp56wFvGq1E7dLOWct4A2rnbJdyjlrAW9ebfJ2KeesBbxztWnbpZyzFvCQ1SZsl3JOwIAzdQ/dLuWcgAG3A/76/Fgb4ADgDa4L0oALAQ+h/cUMuATwcNqfAT4T+FDaI5gBl6Mdywy4ru4QY8CldfcbAy5Nu5/Zb9EZutuMfWxI0t1g7HtwZ2A3OvJ0Xzd2JytV9xVjtyrv0brLxm5VLhmnA7sXvcQcpPvX2MuG58UBe5vUWbesMWDAdJONAQOmm2wMGDBgwHTLGgMGDBgwYMCAAQMGDBgwYMCAAQMGDBgwYMCAAQMGDBgwYMCM3egADBiwe9F0AQP2NokuYMCMvQ8GDPgfGJfdEDBgxrG6t4g/iKbbHLiycf3pAANmHKubBFzNOGW0JOAizFlz5QGfaxy3VSTwWcaJQ6UCT2bOnSgbeAJz+jgdgA9i7jFLH+CBzJ0G6Qa8R7rlDm2BBRiwAAuwAAuwAAswYAEWYAEWYAEWYMBWACzAAizAAqxVPQDzOm03rF7dwQAAAABJRU5ErkJggg=='
export const sampleFile = (kind: 'image' | 'pdf') => kind === 'pdf'
  ? new File(['%PDF-1.4\n% Invented sample report\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n'], 'sample-report.pdf', { type: 'application/pdf' })
  : new File([Uint8Array.from(atob(PNG), c => c.charCodeAt(0))], 'sample-photo.png', { type: 'image/png' })
