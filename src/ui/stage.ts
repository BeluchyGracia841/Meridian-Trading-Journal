import { AmbientLight, BufferGeometry, DirectionalLight, Float32BufferAttribute, Group, HemisphereLight, PerspectiveCamera, PointLight, Points, PointsMaterial, Scene as World, WebGLRenderer, type Material, type Mesh } from 'three'
import { SCENES, type Colors, type Scene } from './scenes'

const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()
const free = (g: Group) => g.traverse(o => { const m = o as Mesh; m.geometry?.dispose(); for (const x of [m.material].flat()) (x as Material | undefined)?.dispose() })
const COLS = 64, ROWS = 14

/** One renderer for the whole app: pages swap the object on stage. */
export class Stage {
  private r: WebGLRenderer; private world = new World(); private cam = new PerspectiveCamera(30, 1, .1, 60); private rig = new Group(); private cur?: Scene; private old?: { s: Scene; at: number }
  private floor!: Points; private raf = 0; private born = 0; private last = 0; private mx = 0; private my = 0; private seen = true; private stop: (() => void)[] = []
  constructor(private canvas: HTMLCanvasElement, private still: boolean, private centred = false) {
    this.r = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
    this.r.setPixelRatio(Math.min(devicePixelRatio, 1.6)); this.cam.position.z = 13; this.world.add(this.rig)
    const on = (t: EventTarget, e: string, f: (x: any) => void) => { t.addEventListener(e, f, { passive: true }); this.stop.push(() => t.removeEventListener(e, f)) }
    on(window, 'pointermove', (e: PointerEvent) => { this.mx = e.clientX / innerWidth - .5; this.my = e.clientY / innerHeight - .5 })
    on(document, 'visibilitychange', () => this.run())
    const ro = new ResizeObserver(() => this.size()); ro.observe(canvas); this.stop.push(() => ro.disconnect())
    const io = new IntersectionObserver(e => { this.seen = e.at(-1)!.isIntersecting; this.run() }); io.observe(canvas); this.stop.push(() => io.disconnect())
  }
  show(route: string) {
    const c: Colors = { accent: css('--accent-3d') || css('--accent'), gain: css('--gain'), loss: css('--loss'), ink: css('--muted'), panel: css('--piece') }, dark = document.documentElement.dataset.theme === 'dark'
    if (this.old) this.drop(this.old.s)
    this.old = this.cur && !this.still ? { s: this.cur, at: performance.now() } : undefined
    if (this.cur && !this.old) this.drop(this.cur)
    this.world.children.filter(x => x !== this.rig).forEach(x => { this.world.remove(x); if (x === this.floor) free(x as unknown as Group) })
    const key = new DirectionalLight('#fff', dark ? 2.1 : 2.4), rim = new PointLight(c.accent, dark ? 60 : 25, 30); key.position.set(3, 5, 7); rim.position.set(-4, 2, -3)
    this.world.add(new AmbientLight('#fff', dark ? .55 : 1.1), new HemisphereLight('#fff', c.accent, dark ? .7 : .9), key, rim)
    this.floor = new Points(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(new Float32Array(COLS * ROWS * 3), 3)), new PointsMaterial({ color: c.accent, size: .075, transparent: true, opacity: dark ? .4 : .6 })); this.floor.frustumCulled = false; this.world.add(this.floor)
    this.cur = (SCENES[route] ?? SCENES['/'])(c); this.rig.add(this.cur.g); this.born = performance.now(); this.size(); this.run()
  }
  private drop(s: Scene) { s.g.removeFromParent(); free(s.g) }
  private size() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return
    this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix()
    // Place the object by pixels, so it sits beside the page title at every width.
    const k = 2 * this.cam.position.z * Math.tan(Math.PI / 12) / h, small = w < 700
    if (this.centred) { this.rig.position.set(0, 0, 0); this.rig.scale.setScalar(Math.min(w, h) * .72 * k / 3.4) }
    else { this.rig.position.set((w / 2 - (small ? 84 : Math.max(230, w * .19))) * k, (h / 2 - (small ? 78 : 138)) * k, 0); this.rig.scale.setScalar((small ? 122 : 236) * k / 3) }
    this.draw(performance.now())
  }
  private run() { cancelAnimationFrame(this.raf); if (this.still) return this.draw(performance.now()); if (!document.hidden && this.seen) this.raf = requestAnimationFrame(this.loop) }
  private loop = (now: number) => { this.raf = requestAnimationFrame(this.loop); if (now - this.last > 30) { this.last = now; this.draw(now) } }
  private draw(now: number) {
    if (!this.cur) return
    // A still image shows the scene once everything has landed. A frame can carry a time from just before the scene was created.
    const t = this.still ? 6 : Math.max(0, now - this.born) / 1000, inn = this.still ? 1 : 1 - (1 - Math.min(1, t / .9)) ** 4
    this.cur.tick(t); this.cur.g.scale.setScalar(Math.max(.001, inn))
    if (this.old) { const k = 1 - (now - this.old.at) / 280; if (k <= 0) { this.drop(this.old.s); this.old = undefined } else this.old.s.g.scale.setScalar(k) }
    if (!this.still) { this.rig.rotation.y += (this.mx * .5 - this.rig.rotation.y) * .06; this.rig.rotation.x += (this.my * .3 - this.rig.rotation.x) * .06 }
    const p = this.floor.geometry.attributes.position, span = 15 * this.cam.aspect
    for (let i = 0, n = 0; i < COLS; i++) for (let j = 0; j < ROWS; j++, n++) { const x = (i / (COLS - 1) - .5) * span; p.setXYZ(n, x, -1.2 + j * .26 + Math.sin(x * .7 + t * .6) * .22 + Math.sin(j * .8 + t * .8) * .16, 1 - j * .9) }
    p.needsUpdate = true; this.r.render(this.world, this.cam)
  }
  dispose() { cancelAnimationFrame(this.raf); this.stop.forEach(f => f()); if (this.cur) this.drop(this.cur); if (this.old) this.drop(this.old.s); if (this.floor) free(this.floor as unknown as Group); this.r.dispose(); this.r.forceContextLoss() }
}
