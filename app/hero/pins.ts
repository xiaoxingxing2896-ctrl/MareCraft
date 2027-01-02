import {
  BufferGeometry, CanvasTexture, Color, DynamicDrawUsage, Float32BufferAttribute, InstancedMesh,
  MathUtils, Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry, RepeatWrapping, Sphere,
  SRGBColorSpace, Vector3, type Raycaster
} from 'three'
import { animateLetter, landing, wordWidth, type Letter } from './lettering'

// One staggered lattice for the surface, letters and scattered highlights.
const pitch = Math.sqrt(3) / 2
const step = 0.64
const dx = pitch * step
const radius = 0.46
const sides = 8
const rim = new Color('#f8eadd')
const foot = new Color('#875952')
const rippleDuration = 1.25
const crestWidth = 2.4
const echoSpacing = 6
const echoWidth = 2

function pinGeometry() {
  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  for (let i = 0; i < sides; i++) {
    const angle = i * Math.PI * 2 / sides
    const x = Math.cos(angle)
    const y = Math.sin(angle)
    for (const z of [1, 1, 0]) positions.push(x * radius, y * radius, z)
    normals.push(0, 0, 1, x, y, 0, x, y, 0)
    colors.push(1, 1, 1, ...rim, ...foot)
    const a = i * 3
    const b = (i + 1) % sides * 3
    indices.push(a + 1, a + 2, b + 1, b + 1, a + 2, b + 2)
    if (i > 0 && i < sides - 1) indices.push(0, a, b)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  return geometry
}

const columnX = (col: number) => (col + 0.5) * dx
const rowY = (col: number, row: number) => (row + 0.75 - (col & 1) * 0.5) * step

// Zero-height pins use a repeating two-column tile with exactly the same centres and caps.
function paintTile(tile: HTMLCanvasElement, ground: string, cap: Color) {
  const ctx = tile.getContext('2d')!
  ctx.resetTransform()
  ctx.fillStyle = ground
  ctx.fillRect(0, 0, tile.width, tile.height)
  ctx.setTransform(tile.width / (2 * dx), 0, 0, -tile.height / step, 0, tile.height)
  ctx.fillStyle = cap.getStyle()
  for (let col = 0; col < 2; col++) {
    for (let row = -1; row <= 1; row++) {
      ctx.beginPath()
      for (let i = 0; i < sides; i++) {
        const angle = i * Math.PI * 2 / sides
        ctx.lineTo(columnX(col) + Math.cos(angle) * radius * step, rowY(col, row) + Math.sin(angle) * radius * step)
      }
      ctx.fill()
    }
  }
}

function flatField(cols: number, rows: number) {
  const tile = document.createElement('canvas')
  tile.width = 112
  tile.height = 64
  const map = new CanvasTexture(tile)
  map.colorSpace = SRGBColorSpace
  map.wrapS = map.wrapT = RepeatWrapping
  map.repeat.set(cols / 2, rows)
  const surface = new Mesh(new PlaneGeometry(cols * dx, rows * step), new MeshLambertMaterial({ map }))
  surface.receiveShadow = true
  return surface
}

function hexDistance(x: number, y: number) {
  return Math.max(Math.abs(x) / pitch, Math.abs(y) + Math.abs(x) / (2 * pitch))
}

export function createField(width: number, height: number, letters: Letter[]) {
  // Whole tiles on each side of the origin keep the grid phase fixed across resizes.
  const cols = Math.ceil(width / (dx * 4)) * 4
  const rows = Math.ceil(height / (step * 2)) * 2
  const surface = flatField(cols, rows)
  const colors = { brick: new Color(), sage: new Color(), leaf: new Color(), cap: new Color() }
  function setPalette(style: CSSStyleDeclaration) {
    const value = (name: string) => style.getPropertyValue('--hero-' + name).trim()
    colors.brick.setStyle(value('brick'))
    colors.sage.setStyle(value('sage'))
    colors.leaf.setStyle(value('leaf'))
    colors.cap.setStyle(value('surface'))
    const texture = surface.material.map!
    paintTile(texture.image as HTMLCanvasElement, value('ground'), colors.cap)
    texture.needsUpdate = true
  }

  const mesh = new InstancedMesh(pinGeometry(), new MeshLambertMaterial({ vertexColors: true }), cols * rows)
  mesh.boundingSphere = new Sphere(new Vector3(), Math.hypot(width, height))
  mesh.castShadow = true
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.setColorAt(0, colors.cap)
  mesh.instanceColor!.setUsage(DynamicDrawUsage)

  function visit(
    x: number, y: number, halfWidth: number, halfHeight: number,
    callback: (cell: number, px: number, py: number) => void
  ) {
    const firstCol = Math.max(-cols / 2, Math.ceil((x - halfWidth) / dx - 0.5))
    const lastCol = Math.min(cols / 2 - 1, Math.floor((x + halfWidth) / dx - 0.5))
    for (let col = firstCol; col <= lastCol; col++) {
      const origin = rowY(col, 0)
      const firstRow = Math.max(-rows / 2, Math.ceil((y - halfHeight - origin) / step))
      const lastRow = Math.min(rows / 2 - 1, Math.floor((y + halfHeight - origin) / step))
      for (let row = firstRow; row <= lastRow; row++) {
        const cell = (col + cols / 2) * rows + row + rows / 2
        callback(cell, columnX(col), rowY(col, row))
      }
    }
  }

  const highlights: { cell: number, x: number, y: number, seed: number, strength: number }[] = []
  const clusters = [[-49, 17], [-29, 19], [6, 17], [31, -15], [53, 15], [-17, -17]] as const
  visit(0, 0, wordWidth * 0.57, 22, (cell, x, y) => {
    const distance = hexDistance(Math.max(0, Math.abs(x) - wordWidth * 0.39), y)
    if (distance <= 10 || distance >= 22) return
    const noise = Math.sin(x * 41.3 + y * 93.7) * 14159
    const seed = noise - Math.floor(noise)
    let strength = 0
    for (const [cx, cy] of clusters) {
      const dist = hexDistance(x - cx, y - cy)
      if (dist < 1.95) strength = 1 - dist * 0.24
    }
    if (strength || seed > 0.996) highlights.push({ cell, x, y, seed, strength })
  })

  // Overlapping glyphs write to the same slot. A cell can only have one height and colour.
  const slots = new Int32Array(cols * rows)
  const owners = new Int8Array(cols * rows)
  const matrix = new Matrix4()
  const tint = new Color()
  const ripples: { x: number, y: number, start: number }[] = []
  function raise(cell: number, x: number, y: number, height: number, color: Color, owner: number) {
    let slot = slots[cell]!
    if (slot < 0) {
      slot = mesh.count++
      slots[cell] = slot
    }
    owners[slot] = owner
    mesh.setMatrixAt(slot, matrix.makeScale(step, step, height).setPosition(x, y, 0))
    mesh.setColorAt(slot, color)
  }

  function animateRipples(time: number) {
    while (ripples.length && time - ripples[0]!.start >= rippleDuration) ripples.shift()
    for (const ripple of ripples) {
      const age = time - ripple.start
      const front = age * 34
      const fade = 1 - MathUtils.smoothstep(age, 0, rippleDuration)
      const reach = front + crestWidth
      // A softer second crest follows the leading ring. Only lift pins inside the wave bands.
      visit(ripple.x, ripple.y, reach, reach, (cell, x, y) => {
        const dx = x - ripple.x
        const dy = y - ripple.y
        const offset = front - Math.sqrt(dx * dx + dy * dy)
        if (offset < -crestWidth || offset > echoSpacing + echoWidth) return
        const crest = 1 - MathUtils.smoothstep(Math.abs(offset), 0, crestWidth)
        const echo = 1 - MathUtils.smoothstep(Math.abs(offset - echoSpacing), 0, echoWidth)
        const strength = fade * (crest + echo * 0.46)
        if (strength < 0.035) return
        const height = strength * 3.5
        const slot = slots[cell]!
        // Keep the higher of two waves where rings overlap. The Z scale stores pin height.
        if (slot >= 0) {
          mesh.getMatrixAt(slot, matrix)
          if (matrix.elements[10] >= height) return
        }
        tint.copy(colors.cap).lerp(colors.leaf, strength)
        raise(cell, x, y, height, tint, -1)
      })
    }
  }

  function animate(time: number, top: number) {
    slots.fill(-1)
    mesh.count = 0
    animateRipples(time)
    const reveal = MathUtils.smoothstep(time - landing, -0.4, 0.6)
    for (const { cell, x, y, seed, strength } of highlights) {
      const glint = strength
        ? strength * (0.88 + Math.sin(time * 2 + x * 0.16) * 0.38)
        : Math.max(0, Math.sin(time * 2 + seed * 1400) - 0.5) * 1.6
      const energy = glint * reveal
      if (energy < 0.045) continue
      tint.copy(colors.cap).lerp(colors.leaf, Math.min(1, energy * 1.4))
      if (energy > 0.55) tint.lerp(x < 0 ? colors.brick : colors.sage, Math.min(1, (energy - 0.55) * 1.5))
      raise(cell, x, y, energy * (4.25 + seed), tint, -1)
    }
    letters.forEach((letter, index) => {
      const glyph = animateLetter(letter, time, top, colors[letter.tone])
      if (!glyph) return
      visit(glyph.x, glyph.y, glyph.halfWidth, glyph.halfHeight, (cell, x, y) => {
        const color = glyph.sample(x, y, tint)
        if (color) raise(cell, x, y, glyph.height, color, index)
      })
    })
    if (!mesh.count) return
    for (const attribute of [mesh.instanceMatrix, mesh.instanceColor!]) {
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0, mesh.count * attribute.itemSize)
      attribute.needsUpdate = true
    }
  }

  function tap(ray: Raycaster, time: number) {
    const hit = ray.intersectObject(surface)[0]
    if (hit) {
      const { x, y } = surface.worldToLocal(hit.point)
      if (ripples.length >= 4) ripples.shift()
      ripples.push({ x, y, start: time })
    }
    if (time < landing) return
    const id = ray.intersectObject(mesh)[0]?.instanceId
    if (id === undefined) return
    const letter = letters[owners[id]!]
    if (letter) letter.hit = time
  }

  // The 2D fallback reads the same cells as WebGL, including their colours.
  function draw2D(canvas: HTMLCanvasElement, scale: number, top: number) {
    const ctx = canvas.getContext('2d')!
    const tile = surface.material.map!.image as HTMLCanvasElement
    const pattern = ctx.createPattern(tile, 'repeat')!
    pattern.setTransform(new DOMMatrix().scale(2 * dx / tile.width, step / tile.height))
    ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, top * scale)
    ctx.fillStyle = pattern
    ctx.fillRect(-width / 2, -height / 2, width, height)
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix)
      mesh.getColorAt(i, tint)
      const x = matrix.elements[12]
      const y = -matrix.elements[13]
      ctx.fillStyle = tint.getStyle()
      ctx.beginPath()
      ctx.arc(x, y, radius * step, 0, 2 * Math.PI)
      ctx.fill()
    }
  }

  function dispose() {
    surface.removeFromParent()
    mesh.removeFromParent()
    surface.geometry.dispose()
    surface.material.map!.dispose()
    surface.material.dispose()
    mesh.geometry.dispose()
    mesh.material.dispose()
    mesh.dispose()
  }
  return {
    surface, mesh, setPalette, animate, tap, draw2D, dispose,
    get hasRipples() {
      return ripples.length > 0
    },
    clearRipples() {
      ripples.length = 0
    }
  }
}
