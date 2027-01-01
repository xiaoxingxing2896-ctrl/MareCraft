import {
  DirectionalLight, Group, HemisphereLight, MathUtils, OrthographicCamera,
  BasicShadowMap, Raycaster, Scene, Vector2, WebGLRenderer
} from 'three'
import { createField } from './pins'
import { createLetters, landing, wordWidth } from './lettering'

export function mountHero(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false })
  const renderer = context && new WebGLRenderer({ canvas, context })
  if (renderer) {
    renderer.setClearColor('#fff')
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = BasicShadowMap
  }

  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 600)
  camera.position.z = 300
  camera.updateMatrixWorld()
  const scene = new Scene()
  const stage = new Group()
  const sun = new DirectionalLight('#fff', 2)
  sun.position.set(-45, 64, 105)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 512)
  Object.assign(sun.shadow.camera, { left: -69, right: 69, top: 35, bottom: -35, near: 35, far: 220 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.08
  const sky = new HemisphereLight('#fffdf8', '#e4ddd3', 1.42)
  sky.position.set(0, 0, 1)
  scene.add(stage, sky, sun)
  const letters = createLetters()

  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const aim = new Vector2()
  const tilt = new Vector2()
  const ray = new Raycaster()
  let field: ReturnType<typeof createField>
  let time = 0
  let frame = 0
  let last = 0
  let visible = true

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
    const wordCenter = parseFloat(getComputedStyle(canvas).getPropertyValue('--word-center')) / 100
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
    if (!renderer) {
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      field.animate(landing + 4.4, camera.top)
      field.drawStill(canvas, scale * ratio, camera.top)
      return
    }
    renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
    stage.add(field.surface, field.mesh)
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
    renderer?.render(scene, camera)
  }

  function tick(now: number) {
    const dt = last ? Math.min((now - last) / 1000, 0.25) : 0
    last = now
    time += dt
    draw(dt)
    frame = requestAnimationFrame(tick)
  }

  function sync() {
    cancelAnimationFrame(frame)
    last = 0
    if (!visible || document.hidden || !field) return
    if (reduced.matches) {
      for (const letter of letters) letter.hit = -Infinity
      aim.set(0, 0)
      tilt.set(0, 0)
      time = landing + 4.4
      draw(0)
    } else {
      frame = requestAnimationFrame(tick)
    }
  }

  function point(event: PointerEvent) {
    if (reduced.matches) return
    const box = canvas.getBoundingClientRect()
    aim.set((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2)
    if (event.type !== 'pointerdown' || time < landing || !field) return
    ray.setFromCamera(aim, camera)
    field.tap(ray, time)
  }

  const resetAim = () => aim.set(0, 0)
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  if (!renderer) {
    return () => {
      observer.disconnect()
      field?.dispose()
    }
  }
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

  return () => {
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
    renderer.dispose()
  }
}
