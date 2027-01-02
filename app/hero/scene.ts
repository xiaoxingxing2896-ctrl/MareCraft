import {
  DirectionalLight, Group, HemisphereLight, MathUtils, OrthographicCamera,
  BasicShadowMap, Raycaster, Scene, Vector2, WebGLRenderer
} from 'three'
import type { ResolvedTheme } from '#shared/theme'
import { createField } from './pins'
import { createLetters, introEnd, landing, wordWidth } from './lettering'

const stillTime = landing + 4.4

export function mountHero(canvas: HTMLCanvasElement, theme: ResolvedTheme, onIntroEnd: () => void) {
  const style = getComputedStyle(canvas)
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false })
  const renderer = context && new WebGLRenderer({ canvas, context })
  if (renderer) {
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = BasicShadowMap
  }

  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 600)
  camera.position.z = 300
  camera.updateMatrixWorld()
  const scene = new Scene()
  const stage = new Group()
  const sun = new DirectionalLight()
  sun.position.set(-45, 64, 105)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 512)
  Object.assign(sun.shadow.camera, { left: -69, right: 69, top: 35, bottom: -35, near: 35, far: 220 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.08
  const sky = new HemisphereLight()
  sky.position.set(0, 0, 1)
  scene.add(stage, sky, sun)
  const letters = createLetters()

  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const aim = new Vector2()
  const tilt = new Vector2()
  const ray = new Raycaster()
  let field: ReturnType<typeof createField>
  let time = renderer ? 0 : stillTime
  let introFinished = false
  let frame = 0
  let last = 0
  let visible = true
  let stillScale = 1

  function setTheme(next: ResolvedTheme) {
    const dark = next === 'dark'
    renderer?.setClearColor(style.getPropertyValue('--hero-ground').trim())
    sun.color.set(dark ? '#fff4e8' : '#fff')
    sun.intensity = dark ? 1.85 : 2
    sky.color.set(dark ? '#e3edff' : '#fffdf8')
    sky.groundColor.set(dark ? '#b1c2e4' : '#e4ddd3')
    sky.intensity = dark ? 1.58 : 1.42
    if (!field) return
    field.setPalette(style)
    if (!renderer || reduced.matches) draw(0)
  }
  setTheme(theme)

  function resize() {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width || !height) return
    const portrait = matchMedia('(max-aspect-ratio: 9/10)').matches
    const scale = Math.min(width * (portrait ? 0.88 : 0.7), height * 1.34) / wordWidth
    const viewWidth = width / scale
    const viewHeight = height / scale
    camera.left = -viewWidth / 2
    camera.right = viewWidth / 2
    const wordCenter = parseFloat(style.getPropertyValue('--word-center')) / 100
    camera.top = viewHeight * wordCenter
    camera.bottom = camera.top - viewHeight
    camera.updateProjectionMatrix()
    const ratio = Math.min(window.devicePixelRatio, 2, Math.sqrt(3500000 / (width * height)))

    field?.dispose()
    // Extra rows cover the corners when the camera tilts with the pointer.
    field = createField(
      viewWidth * 1.1 + viewHeight * 0.16,
      Math.max(camera.top, -camera.bottom) * 2.4 + viewWidth * 0.16,
      letters
    )
    field.setPalette(style)
    if (!renderer) {
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      stillScale = scale * ratio
    } else {
      renderer.setPixelRatio(ratio)
      renderer.setSize(width, height, false)
      stage.add(field.surface, field.mesh)
    }
    sync()
  }

  function draw(dt: number) {
    tilt.lerp(aim, 1 - Math.exp(-dt * 5))
    const turn = MathUtils.smootherstep(time, landing - 0.38, landing + 0.95)
    sun.shadow.intensity = 0.52 * turn
    // Compensate for the height of the lettering as the field tilts into view.
    stage.position.y = -turn * 1.2
    stage.rotation.set((-0.43 + tilt.y * 0.065) * turn, tilt.x * 0.08 * turn, 0, 'YXZ')
    field.animate(time, camera.top)
    if (renderer) renderer.render(scene, camera)
    else field.draw2D(canvas, stillScale, camera.top)
    if (!introFinished && time >= introEnd) {
      introFinished = true
      onIntroEnd()
    }
  }

  function tick(now: number) {
    const dt = last ? Math.min((now - last) / 1000, 0.25) : 0
    last = now
    time += dt
    draw(dt)
    // The 2D fallback only needs an animation loop while a ripple is active.
    frame = renderer || field.hasRipples ? requestAnimationFrame(tick) : 0
  }

  function sync() {
    cancelAnimationFrame(frame)
    frame = 0
    last = 0
    if (!visible || document.hidden || !field) return
    if (reduced.matches) {
      field.clearRipples()
      for (const letter of letters) letter.hit = -Infinity
      aim.set(0, 0)
      tilt.set(0, 0)
      time = stillTime
      draw(0)
    } else if (!renderer && !field.hasRipples) {
      draw(0)
    } else {
      frame = requestAnimationFrame(tick)
    }
  }

  function point(event: PointerEvent) {
    if (reduced.matches) return
    const box = canvas.getBoundingClientRect()
    aim.set((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2)
    if (event.type !== 'pointerdown' || event.button !== 0 || !field) return
    ray.setFromCamera(aim, camera)
    field.tap(ray, time)
    if (!frame) sync()
  }

  const resetAim = () => aim.set(0, 0)
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  const visibility = new IntersectionObserver(entries => {
    visible = entries[0]!.isIntersecting
    sync()
  })
  visibility.observe(canvas)
  document.addEventListener('visibilitychange', sync)
  reduced.addEventListener('change', sync)
  canvas.addEventListener('pointermove', point)
  canvas.addEventListener('pointerdown', point)
  canvas.addEventListener('pointerleave', resetAim)

  function dispose() {
    observer.disconnect()
    visibility.disconnect()
    cancelAnimationFrame(frame)
    document.removeEventListener('visibilitychange', sync)
    reduced.removeEventListener('change', sync)
    canvas.removeEventListener('pointermove', point)
    canvas.removeEventListener('pointerdown', point)
    canvas.removeEventListener('pointerleave', resetAim)
    field?.dispose()
    sun.dispose()
    renderer?.dispose()
  }
  return { setTheme, dispose }
}
