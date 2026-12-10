// Build the QR-card redesign showcase: inject real QR SVGs (same portal-link
// payload shape, demo token) into the Canva-inspired template.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import QRCode from 'qrcode'

const TEMPLATE = '/home/z/my-project/scripts/qr_showcase_template.html'
const OUT = '/home/z/my-project/download/qr-card-redesigns.html'

// Demo token: same /qr/{20-char token} shape as real student portal links
const LINK = 'https://al-nokhbba.vercel.app/qr/demo1a2b3c4d5e6f7a8b'

const svg = (dark) => QRCode.toString(LINK, {
  type: 'svg',
  margin: 0,
  errorCorrectionLevel: 'M',
  color: { dark, light: '#FFFFFF00' }, // transparent background — the tile provides contrast
})

const [navy, gold] = await Promise.all([svg('#0B1F3A'), svg('#C9A24B')])
const tidy = (s) => s.replace('<svg', '<svg aria-hidden="true" focusable="false"')

let html = readFileSync(TEMPLATE, 'utf8')
html = html.replaceAll('{{QR_NAVY}}', tidy(navy))
html = html.replaceAll('{{QR_GOLD}}', tidy(gold))

mkdirSync('/home/z/my-project/download', { recursive: true })
writeFileSync(OUT, html, 'utf8')

const leftovers = [...html.matchAll(/\{\{[A-Z_]+\}\}/g)].map((m) => m[0])
console.log('written', OUT, html.length, 'bytes; leftover tokens:', leftovers.length ? leftovers : 'none')
