// Verify composeCardsPdf page order using the REAL function extracted from
// the shipped studentCardPdf.js (only doc.save is swapped for a hook, and
// loadJsPDF points at the node jspdf build).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { jsPDF } from 'jspdf'

const SRC = '/home/z/my-project/frontend/src/lib/studentCardPdf.js'
const src = readFileSync(SRC, 'utf8')

function extractBetween(text, startMarker, endMarker) {
  const a = text.indexOf(startMarker)
  const b = text.indexOf(endMarker, a)
  if (a < 0 || b < 0) throw new Error(`markers not found: ${startMarker}`)
  return text.slice(a, b + endMarker.length)
}

const consts = extractBetween(src, 'export const CARD_W_MM', 'export const CARD_H_MM = 53.98')
  .split('\n').filter((l) => l.startsWith('export const')).join('\n')
const composer = extractBetween(src, 'async function composeCardsPdf', 'pages: doc.getNumberOfPages() }\n}')
  .replace('if (download) {\n    doc.save(fileName)\n  }', 'globalThis.__lastDoc = doc')

const module = `
${consts.replaceAll('export const', 'const')}
const loadJsPDF = async () => jsPDF
${composer}
globalThis.runCompose = composeCardsPdf
`

const IMG_DIR = '/tmp/card_imgs'
const b64 = (p) => `data:image/jpeg;base64,${readFileSync(p).toString('base64')}`
const pairs = []
for (let i = 1; i <= 16; i += 1) {
  pairs.push({
    front: b64(`${IMG_DIR}/f${i}.jpg`),
    back: b64(`${IMG_DIR}/b${i}.jpg`),
  })
}

const result = await eval(`(async () => { const jsPDFRef = jsPDF; ${module}; return runCompose({ pairs, download: false, label: 'test cards' }) })()`)
console.log('compose result:', result)

const doc = globalThis.__lastDoc
writeFileSync('/tmp/render/cards_test.pdf', Buffer.from(doc.output('arraybuffer')))
console.log('pages:', doc.getNumberOfPages())
