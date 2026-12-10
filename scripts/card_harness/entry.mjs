import {
  paintCardFront, paintCardBack, paintBlankFront, paintBlankBack,
  getSavedCardStyle,
} from './_studentCardPdf_harness.mjs'
import { Html5Qrcode } from 'html5-qrcode'

const student = {
  id: 'st-1',
  name: 'أحمد محمود عبد الله',
  code: 'F-1024',
  stage: 'الصف الثالث الثانوي',
  group_name: 'مجموعة بمعادين',
}
const link = 'https://al-nokhbba.vercel.app/qr/demo1a2b3c4d5e6f7a8b'
const CENTER = 'مركز النخبة التعليمي'

const mount = document.getElementById('cards')
const add = (canvas, caption) => {
  const fig = document.createElement('figure')
  fig.style.margin = '0'
  canvas.style.width = '440px'
  canvas.style.height = 'auto'
  canvas.style.borderRadius = '12px'
  canvas.style.boxShadow = '0 10px 26px rgba(11,31,58,.14)'
  const cap = document.createElement('figcaption')
  cap.style.cssText = 'font:700 13px Cairo,sans-serif;color:#7A5B16;margin:0 0 8px'
  cap.textContent = caption
  fig.append(cap, canvas)
  mount.append(fig)
}

const results = { painted: [], decodeOk: false, decodeText: null }
try {
  const front = await paintCardFront({ student, style: 'nokhba-shield', centerName: CENTER })
  results.painted.push('front-shield')
  add(front, 'أمامي — درع النخبة')
  const back = await paintCardBack({ link, student, style: 'nokhba-shield', centerName: CENTER })
  results.painted.push('back-shield')
  add(back, 'خلفي — درع النخبة')
  add(await paintBlankFront({ style: 'nokhba-shield', centerName: CENTER }), 'أمامي — كرت فارغ')
  add(await paintBlankBack({ style: 'nokhba-shield', centerName: CENTER }), 'خلفي — كرت فارغ')
  // regression: one old gradient style must still paint
  add(await paintCardFront({ student, style: 'ivory-gold', centerName: CENTER }), 'أمامي — عاجي/ذهبي (نمط قديم، للمراجعة)')
  // long name: shrink → balanced two-line wrap must hold inside the shield layout
  add(await paintCardFront({ student: { ...student, name: 'محمود عبد الله الشريف العايدي أبو سنہ' }, style: 'nokhba-shield', centerName: CENTER }), 'أمامي — اسم طويل (اختبار الالتفاف)')
  results.defaultStyle = getSavedCardStyle()

  // Decode the printed back QR from the canvas pixels — proves scannability
  const blob = await new Promise((r) => back.toBlob(r, 'image/png'))
  const file = new File([blob], 'back.png', { type: 'image/png' })
  const scanner = new Html5Qrcode('reader')
  results.decodeText = await scanner.scanFile(file, false)
  results.decodeOk = results.decodeText === link
} catch (e) {
  results.error = String((e && e.stack) || e)
}
window.__RESULTS = results
document.getElementById('status').textContent = 'done'
