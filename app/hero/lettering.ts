import { Color, CubicInterpolant, MathUtils } from 'three'

const word = 'MareCraft'
export const wordWidth = 108
const start = 0.42
const stagger = 0.078
const flight = 0.76
export const landing = start + flight + (word.length - 1) * stagger
const sweepStart = landing + 0.52
const sweepSkew = 0.48
const glowRadius = 0.63
export const introEnd = sweepStart + 1 + glowRadius

// Each key gives time in seconds, horizontal spread, vertical lift and apparent size.
const path: [number, number, number, number][] = [
  [0, 1.93, -2.55, 3.5],
  [0.085, 1.43, -0.35, 3.05],
  [0.17, 1.01, 0.76, 2.5],
  [0.26, 0.78, 1.14, 2.1],
  [0.4, 0.65, 0.88, 1.63],
  [0.56, 0.73, 0.13, 1.24],
  [flight, 0.94, 0, 1.04],
  [0.94, 1, 0.32, 1],
  [1.12, 1, 0, 1],
  [1.2, 1, 0, 1]
]
const arc = new CubicInterpolant(
  Float32Array.from(path, key => key[0]),
  new Float32Array(path.flatMap(key => key.slice(1))),
  3
)
const spectrum = [
  '#fffaf2', '#efd2bd', '#dba393', '#c97062', '#ad4e45',
  '#e1a175', '#e3ca91', '#c7cf92', '#aec386', '#91ac6c'
].map(hex => new Color(hex))
const peach = new Color('#edb49a')
const cream = new Color('#fff3cb')

// Rasterize the upright glyphs once. The mask supplies ink coverage, never vertex positions.
export function createLetters() {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  const font = 'bold 160px Arial, "Helvetica Neue", sans-serif'
  context.font = font
  const glyphs = Array.from(word, char => {
    const box = context.measureText(char)
    return { char, box, width: Math.ceil(box.actualBoundingBoxRight + box.actualBoundingBoxLeft) }
  })
  const gap = 14
  const width = glyphs.reduce((sum, glyph) => sum + glyph.width + gap, -gap)
  const ascent = Math.ceil(Math.max(...glyphs.map(glyph => glyph.box.actualBoundingBoxAscent)))
  const descent = Math.ceil(Math.max(...glyphs.map(glyph => glyph.box.actualBoundingBoxDescent)))
  canvas.height = ascent + descent
  canvas.width = width
  context.font = font
  const unit = wordWidth / width

  let left = 0
  return glyphs.map((glyph, index) => {
    context.fillText(glyph.char, left + glyph.box.actualBoundingBoxLeft, ascent)
    const mask = context.getImageData(left, 0, glyph.width, canvas.height)
    const x = (left + glyph.width / 2 - width / 2) * unit
    left += glyph.width + gap
    const tone: 'brick' | 'sage' = index < word.indexOf('C') ? 'brick' : 'sage'
    return { mask, x, unit, tone, ink: new Color(), delay: start + stagger * index, hit: -Infinity }
  })
}

export type Letter = ReturnType<typeof createLetters>[number]

export function animateLetter(letter: Letter, time: number, top: number, color: Color) {
  const age = time - letter.delay
  if (age < 0) return
  const key = arc.evaluate(age)
  const x = letter.x * key[0]!
  const size = key[2]!
  const unit = letter.unit * size
  const halfWidth = letter.mask.width * unit / 2
  const halfHeight = letter.mask.height * unit / 2
  const y = Math.min(key[1]! * 16, top - halfHeight - 2)
  const sinceHit = time - letter.hit
  const bounce = sinceHit < 1 ? Math.sin(sinceHit * 14) * Math.exp(-sinceHit * 5) : 0
  const rise = MathUtils.smoothstep(age, 0.28, flight)
  const height = 0.1 + rise * (5.5 + bounce * 5.1 + Math.sin(time * 2 - letter.delay * 3) * 0.35)

  const hue = Math.min(age / 0.083, spectrum.length - 1)
  const n = Math.min(Math.floor(hue), spectrum.length - 2)
  const { ink } = letter
  ink.copy(spectrum[n]!).lerp(spectrum[n + 1]!, hue - n)
  ink.lerp(color, MathUtils.smoothstep(age, 0.62, 0.86))
  const front = time - sweepStart
  const flash = Math.max(0, 1 - sinceHit * 2.5)

  // Project each fixed grid centre back into the current glyph, including during flight.
  const { data, width, height: rows } = letter.mask
  // The diagonal sweep crosses the full word in one second, then its glow fades out.
  const span = wordWidth + rows * letter.unit * sweepSkew
  function sample(px: number, py: number, pixel: Color) {
    const u = Math.floor((px - x + halfWidth) / unit)
    const v = Math.floor((y + halfHeight - py) / unit)
    if (u < 0 || u >= width || v < 0 || v >= rows || data[(v * width + u) * 4 + 3]! < 128) return
    const d = Math.abs(front - 0.5 - (px - py * sweepSkew) / span)
    const glow = 1 - MathUtils.smoothstep(d, 0, glowRadius)
    const glint = 1 - MathUtils.smoothstep(d, 0.025, 0.085)
    return pixel.copy(ink).lerp(peach, Math.max(glow * 0.75, flash)).lerp(cream, glint * 0.85)
  }

  return { x, y, halfWidth, halfHeight, height, sample }
}
