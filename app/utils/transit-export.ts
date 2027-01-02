export function downloadTransit(blob: Blob, filename: string) {
  const anchor = document.createElement('a')
  anchor.href = URL.createObjectURL(blob)
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(anchor.href), 5000)
}

export async function exportDiagram(svg: SVGSVGElement, format: 'svg' | 'png') {
  const copy = svg.cloneNode(true) as SVGSVGElement
  copy.querySelector('.viewport')?.removeAttribute('transform')
  copy
    .querySelectorAll('.guide, .focus, .alignment-guides, .selection-box, .copy-preview, title, [fill="transparent"]')
    .forEach(el => el.remove())
  const styles = getComputedStyle(svg)
  const { width, height } = svg.viewBox.baseVal
  const scale = Math.min(4096 / width, 4096 / height)
  copy.setAttribute('width', String(Math.round(width * scale)))
  copy.setAttribute('height', String(Math.round(height * scale)))
  for (const element of copy.querySelectorAll('*')) {
    for (const attr of element.getAttributeNames()) {
      if (attr.startsWith('data-') || ['tabindex', 'class', 'aria-pressed'].includes(attr))
        element.removeAttribute(attr)
    }
  }
  const markup = new XMLSerializer()
    .serializeToString(copy)
    .replace(/var\((--map-[a-z]+)\)/g, (_, key) => styles.getPropertyValue(key).trim())
  const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' })
  if (format === 'svg') return downloadTransit(blob, 'nether-map.svg')

  const image = new Image()
  image.src = URL.createObjectURL(blob)
  try {
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    canvas.getContext('2d')!.drawImage(image, 0, 0)
    const output = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve))
    if (!output) throw new Error('图片导出失败')
    downloadTransit(output, 'nether-map.png')
  } finally {
    URL.revokeObjectURL(image.src)
  }
}
