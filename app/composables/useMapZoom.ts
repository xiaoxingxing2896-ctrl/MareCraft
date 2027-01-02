type Anchor = { x: number; y: number }
type MapView = Anchor & { scale: number }

// Both renderers use a translation and a linear scale in their own viewport units.
export function useMapZoom(read: () => MapView, apply: (view: MapView) => void, min: number, max: number) {
  let animation: { from: MapView; to: MapView; start: number; duration: number } | undefined
  let frame: number | undefined
  let lastTime = 0

  function cancel() {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = animation = undefined
  }
  onBeforeUnmount(cancel)

  function tick(now: number) {
    if (!animation) return
    const { from, to, start, duration } = animation
    lastTime = Math.max(start, now)
    const progress = (lastTime - start) / duration
    if (progress >= 1) {
      frame = animation = undefined
      apply(to)
      return
    }

    // Interpolate the translation by the same fraction as the scale so the anchor stays still.
    const eased = 1 - (1 - progress) ** 3
    const scale = from.scale * (to.scale / from.scale) ** eased
    const fraction = Math.abs(to.scale - from.scale) < 1e-8 ? eased : (scale - from.scale) / (to.scale - from.scale)
    apply({ x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction, scale })
    frame = requestAnimationFrame(tick)
  }

  function moveTo(to: MapView, animate = true, duration = 220) {
    const from = read()
    if (
      !animate ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      (to.x === from.x && to.y === from.y && to.scale === from.scale)
    ) {
      cancel()
      apply(to)
      return
    }
    // Replace the target on new input without restarting the frame loop on every wheel event.
    if (frame === undefined) {
      lastTime = performance.now()
      frame = requestAnimationFrame(tick)
    }
    animation = { from, to, start: lastTime, duration }
  }

  function zoomBy(factor: number, anchor: Anchor, target = anchor, animate = true) {
    const view = read()
    const previous = animation?.to.scale ?? view.scale
    const scale = Math.min(max, Math.max(min, previous * factor))
    if (scale === previous && target === anchor) return
    const ratio = scale / view.scale
    moveTo({ x: target.x + (view.x - anchor.x) * ratio, y: target.y + (view.y - anchor.y) * ratio, scale }, animate)
  }

  function wheel(event: WheelEvent, anchor: Anchor) {
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 320 : 1
    const delta = event.deltaY * units * (event.ctrlKey ? 0.01 : 0.002)
    zoomBy(Math.exp(-Math.max(-1, Math.min(1, delta))), anchor)
  }

  return {
    moveTo,
    zoomBy,
    wheel,
    cancel,
    get active() {
      return !!animation
    }
  }
}
