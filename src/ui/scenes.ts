import { BoxGeometry, BufferGeometry, CatmullRomCurve3, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, IcosahedronGeometry, LatheGeometry, Line, LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial, Path, PlaneGeometry, Points, PointsMaterial, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3, WireframeGeometry, type Object3D } from 'three'

export interface Colors { accent: string; gain: string; loss: string; ink: string; panel: string }
/** An object about 3 units tall, centred on the origin, and its movement over time in seconds. */
export interface Scene { g: Group; tick: (t: number) => void }
type Build = (c: Colors) => Scene

const TAU = Math.PI * 2, { sin, cos, abs, floor, max, min, PI } = Math
const rnd = (n: number) => { const x = sin(n * 127.1 + 311.7) * 43758.5453; return x - floor(x) }
const ease = (x: number) => { const v = max(0, min(1, x)); return v * v * (3 - 2 * v) }
const mat = (color: string, o: object = {}) => new MeshStandardMaterial({ color, roughness: .42, metalness: .12, ...o })
const glass = (color: string, opacity = .28) => mat(color, { transparent: true, opacity, side: DoubleSide, depthWrite: false })
const put = <T extends Object3D>(p: Object3D, o: T, x = 0, y = 0, z = 0) => { o.position.set(x, y, z); p.add(o); return o }
const box = (p: Object3D, w: number, h: number, d: number, m: MeshStandardMaterial, x = 0, y = 0, z = 0) => put(p, new Mesh(new BoxGeometry(w, h, d), m), x, y, z)
const ball = (p: Object3D, r: number, m: MeshStandardMaterial, x = 0, y = 0, z = 0) => put(p, new Mesh(new SphereGeometry(r, 28, 18), m), x, y, z)
const cyl = (p: Object3D, r: number, h: number, m: MeshStandardMaterial, x = 0, y = 0, z = 0, top = r) => put(p, new Mesh(new CylinderGeometry(top, r, h, 40), m), x, y, z)
const ring = (p: Object3D, r: number, tube: number, m: MeshStandardMaterial, x = 0, y = 0, z = 0, arc = TAU) => put(p, new Mesh(new TorusGeometry(r, tube, 14, 72, arc), m), x, y, z)
const lathe = (p: Object3D, pts: [number, number][], m: MeshStandardMaterial, x = 0, y = 0, z = 0) => put(p, new Mesh(new LatheGeometry(pts.map(a => new Vector2(...a)), 48), m), x, y, z)
const group = (p: Object3D, x = 0, y = 0, z = 0) => put(p, new Group(), x, y, z)
const line = (p: Object3D, pts: Vector3[], color: string, opacity = .6) => { const l = new Line(new BufferGeometry().setFromPoints(pts), new LineBasicMaterial({ color, transparent: true, opacity })); p.add(l); return l }
const tube = (p: Object3D, pts: Vector3[], r: number, m: MeshStandardMaterial) => { const curve = new CatmullRomCurve3(pts); p.add(new Mesh(new TubeGeometry(curve, 90, r, 10), m)); return curve }
const extrude = (p: Object3D, s: Shape, depth: number, m: MeshStandardMaterial) => { const e = new ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: .04, bevelThickness: .04, bevelSegments: 3, curveSegments: 24 }); e.translate(0, 0, -depth / 2); const o = new Mesh(e, m); p.add(o); return o }

/** A run of candles whose closes follow a smooth path. */
function candles(p: Object3D, c: Colors, n: number, gap: number, seed = 1) {
  const up = mat(c.gain), dn = mat(c.loss), out: Group[] = []; let y = -.7
  for (let i = 0; i < n; i++) {
    const d = (rnd(i + seed * 50) - .4) * .62, a = y, b = max(-1.3, min(1.35, y + d)), g = group(p, (i - (n - 1) / 2) * gap, 0, 0), m = b >= a ? up : dn
    box(g, gap * .62, max(.07, abs(b - a)), gap * .62, m, 0, (a + b) / 2, 0); box(g, .035, abs(b - a) + .22 + rnd(i) * .3, .035, m, 0, (a + b) / 2, 0)
    out.push(g); y = b
  }
  return out
}
function gear(teeth: number, r: number, hole: number) {
  const s = new Shape(), k = TAU / teeth
  for (let i = 0; i < teeth; i++) for (const [f, q] of [[0, r], [.22, r], [.3, r * 1.2], [.68, r * 1.2], [.78, r]] as const) { const a = (i + f) * k; i || f ? s.lineTo(cos(a) * q, sin(a) * q) : s.moveTo(cos(a) * q, sin(a) * q) }
  s.closePath(); s.holes.push(new Path().absarc(0, 0, hole, 0, TAU, true)); return s
}
const sheet = (p: Object3D, c: Colors, x = 0, y = 0, z = 0, bars = true) => {
  const g = group(p, x, y, z); box(g, 1.5, 2, .05, mat(c.panel)); box(g, .7, .1, .03, mat(c.accent), -.27, .75, .04)
  if (bars) [.35, .6, .45, .9].forEach((h, i) => box(g, .2, h, .05, mat(i === 2 ? c.loss : c.gain), -.45 + i * .3, -.75 + h / 2, .05))
  else for (let i = 0; i < 5; i++) box(g, 1.1 - (i % 3) * .2, .05, .03, mat(c.ink, { transparent: true, opacity: .45 }), -.2 + (1.1 - (i % 3) * .2 - .7) / 2 - .07, .42 - i * .25, .04)
  return g
}

const dashboard: Build = c => {
  const g = new Group(), k = candles(g, c, 11, .4), pts = k.map((x, i) => new Vector3(x.position.x, sin(i * .8) * .25 + i * .13 - .4, .55)), curve = tube(g, pts, .03, mat(c.accent)), dot = ball(g, .1, mat(c.accent, { emissive: c.accent, emissiveIntensity: .7 }))
  return { g, tick: t => { g.rotation.y = -.35 + sin(t * .3) * .18; k.forEach((x, i) => { x.scale.y = ease(t * 1.4 - i * .12) * (1 + sin(t * 1.3 + i) * .05) || .001 }); dot.position.copy(curve.getPoint((t * .12) % 1)) } }
}
const journal: Build = c => {
  const g = new Group(), cover = mat(c.accent), paper = mat(c.panel), pages: Group[] = []; g.rotation.x = -.75
  for (const s of [-1, 1]) { box(g, 1.55, 2.1, .08, cover, s * .79, 0, -.1); box(g, 1.45, 1.95, .14, paper, s * .74, 0, 0); for (let i = 0; i < 5; i++) box(g, 1 - (i % 2) * .25, .05, .02, mat(i ? c.ink : c.accent, { transparent: true, opacity: .5 }), s * .74, .6 - i * .28, .08) }
  for (let i = 0; i < 3; i++) { const p = group(g, 0, 0, .1); box(p, 1.42, 1.92, .012, paper, .72, 0, 0); pages.push(p) }
  return { g, tick: t => { g.rotation.z = -.18 + sin(t * .4) * .06; g.position.y = sin(t * .8) * .06; pages.forEach((p, i) => { p.rotation.y = -PI * ease(((t * .22 + i * .33) % 1) * 1.6) }) } }
}
const planner: Build = c => {
  const g = new Group(); g.rotation.set(.35, -.5, 0)
  for (const [y, col] of [[1.15, c.gain], [0, c.ink], [-.7, c.loss]] as const) { const m = put(g, new Mesh(new PlaneGeometry(3.2, 1.5), glass(col, y ? .3 : .13)), 0, y, 0); m.rotation.x = -PI / 2; for (const z of [-.75, .75]) line(g, [new Vector3(-1.6, y, z), new Vector3(1.6, y, z)], col, .9) }
  const curve = tube(g, [[-1.6, .35], [-1, .5], [-.55, 0], [-.2, -.35], [.2, .2], [.6, .1], [1, .75], [1.5, 1.15]].map(a => new Vector3(a[0], a[1], 0)), .035, mat(c.accent)), b = ball(g, .14, mat(c.accent, { emissive: c.accent, emissiveIntensity: .5 }))
  return { g, tick: t => { g.rotation.y = -.5 + sin(t * .35) * .2; b.position.copy(curve.getPoint(ease((t * .2) % 1.25))) } }
}
/** A plan on a clipboard: its rules are ticked one after the other. */
const tradingPlan: Build = c => {
  const g = new Group(), ticks: Group[] = []; box(g, 2.1, 2.8, .12, mat(c.accent)); box(g, 1.84, 2.45, .05, mat('#F6F4EE'), 0, -.08, .09); box(g, .8, .24, .16, mat(c.ink, { metalness: .5 }), 0, 1.36, .08); ring(g, .13, .035, mat(c.ink, { metalness: .5 }), 0, 1.52, .08)
  for (let i = 0; i < 4; i++) {
    const y = .72 - i * .52, w = .95 - (i % 2) * .22; box(g, w, .09, .03, mat('#7C8B90'), -.12 + w / 2, y, .13); box(g, .34, .34, .03, mat('#DDE3E1'), -.56, y, .13)
    const k = group(g, -.56, y, .2), m = mat(c.gain, { emissive: c.gain, emissiveIntensity: .25 }), a = box(k, .17, .07, .06, m, -.08, -.04, 0), b = box(k, .34, .07, .06, m, .07, .04, 0); a.rotation.z = -PI / 4; b.rotation.z = PI / 4; ticks.push(k)
  }
  const pen = group(g, .95, -.6, .5); cyl(pen, .06, 1.2, mat(c.loss)); cyl(pen, .06, .2, mat(c.ink), 0, -.7, 0, .06).rotation.x = 0; put(pen, new Mesh(new ConeGeometry(.06, .16, 20), mat(c.accent)), 0, -.87, 0).rotation.x = PI; pen.rotation.z = -.5
  return { g, tick: t => { g.rotation.set(-.12, -.35 + sin(t * .4) * .22, .03); g.position.y = sin(t * .8) * .05; ticks.forEach((k, i) => k.scale.setScalar(.001 + ease((t % 9 - .5 - i * .8) * 2.5) * (1 - ease((t % 9 - 8.3) * 2)))); pen.position.y = -.6 + sin(t * 1.6) * .1 } }
}
const calendar: Build = c => {
  const g = new Group(), cells: Mesh[] = []; g.rotation.x = .75
  for (let i = 0; i < 35; i++) { const w = i % 7 > 4, r = rnd(i + 3), m = box(g, .4, 1, .4, mat(w ? c.panel : r > .38 ? c.gain : c.loss), (i % 7 - 3) * .47, 0, (floor(i / 7) - 2) * .47); m.userData.h = w ? .08 : .15 + r * .75; cells.push(m) }
  return { g, tick: t => { g.rotation.y = -.45 + sin(t * .3) * .2; cells.forEach((m, i) => { const h = m.userData.h * (.75 + .25 * sin(t * 1.4 + i * .5)) * ease(t * 1.5 - i * .03) + .03; m.scale.y = h; m.position.y = h / 2 - .3 }) } }
}
const news: Build = c => {
  const g = new Group(), globe = group(g), waves: Mesh[] = []; ball(globe, 1.1, mat(c.panel)); globe.add(new LineSegments(new WireframeGeometry(new SphereGeometry(1.12, 18, 12)), new LineBasicMaterial({ color: c.accent, transparent: true, opacity: .35 })))
  for (let i = 0; i < 7; i++) { const a = rnd(i) * TAU, b = rnd(i + 9) * 1.8 - .9, v = new Vector3(cos(a) * cos(b), sin(b), sin(a) * cos(b)), w = ring(globe, .16, .018, mat(i % 3 ? c.accent : c.loss, { transparent: true, emissive: i % 3 ? c.accent : c.loss, emissiveIntensity: .6 })); w.position.copy(v.clone().multiplyScalar(1.15)); w.lookAt(v.clone().multiplyScalar(3)); ball(globe, .05, mat(i % 3 ? c.accent : c.loss)).position.copy(v.multiplyScalar(1.14)); waves.push(w) }
  const o = ring(g, 1.6, .015, mat(c.ink)); o.rotation.x = 1.25; const s = ball(g, .09, mat(c.accent))
  return { g, tick: t => { globe.rotation.y = t * .25; s.position.set(cos(t * .7) * 1.6, -sin(t * .7) * 1.6 * cos(1.25), sin(t * .7) * 1.6 * sin(1.25)); waves.forEach((w, i) => { const k = (t * .6 + i * .37) % 1; w.scale.setScalar(.3 + k * 2.2); (w.material as MeshStandardMaterial).opacity = 1 - k }) } }
}
const analytics: Build = c => {
  const g = new Group(), H = [.3, .55, 1, 1.5, 1.9, 1.35, .8, .45, .2], b = H.map((h, i) => { const m = box(g, .3, 1, .3, mat(i < 3 ? c.loss : c.gain), (i - 4) * .38, 0, 0); m.userData.h = h; return m }), pie = group(g, .9, 1.05, -1.2)
  ring(pie, .6, .16, mat(c.accent), 0, 0, 0, TAU * .62); const rest = ring(pie, .6, .16, mat(c.panel), 0, 0, 0, TAU * .35); rest.rotation.z = TAU * .635
  tube(g, H.map((h, i) => new Vector3((i - 4) * .38, h - .95, .25)), .025, mat(c.accent))
  return { g, tick: t => { g.rotation.y = -.4 + sin(t * .3) * .2; pie.rotation.z = t * .3; b.forEach((m, i) => { const h = m.userData.h * ease(t - i * .1) + .01; m.scale.y = h; m.position.y = h / 2 - 1.05 }) } }
}
const calculator: Build = c => {
  const g = new Group(), beam = group(g, 0, .85, 0), m = mat(c.accent); cyl(g, .07, 2.1, m, 0, -.2, 0); cyl(g, .6, .12, m, 0, -1.25, 0, .5); box(beam, 2.7, .08, .1, m); ball(g, .13, m, 0, .87, 0)
  const pans = [-1, 1].map(s => { const p = group(beam, s * 1.3, 0, 0); for (const a of [0, TAU / 3, TAU * 2 / 3]) line(p, [new Vector3(), new Vector3(cos(a) * .5, -.9, sin(a) * .5)], c.ink, .6); cyl(p, .5, .06, mat(c.panel), 0, -.92, 0, .56); if (s < 0) box(p, .4, .4, .4, mat(c.loss), 0, -.69, 0); else for (let i = 0; i < 3; i++) cyl(p, .3, .11, mat(c.gain), 0, -.83 + i * .14, 0); return p })
  return { g, tick: t => { const a = sin(t * .9) * .17; beam.rotation.z = a; pans.forEach(p => { p.rotation.z = -a }); g.rotation.y = -.35 + sin(t * .3) * .2 } }
}
const risk: Build = c => {
  const g = new Group(), s = new Shape(); s.moveTo(0, 1.3); s.quadraticCurveTo(.55, 1.05, 1.05, 1); s.bezierCurveTo(1.1, -.1, .7, -.95, 0, -1.4); s.bezierCurveTo(-.7, -.95, -1.1, -.1, -1.05, 1); s.quadraticCurveTo(-.55, 1.05, 0, 1.3)
  extrude(g, s, .22, mat(c.accent)); const inner = extrude(g, s, .1, mat(c.panel)); inner.scale.set(.8, .8, 1); inner.position.z = .16; const k = new Shape(); [[-.45, 0], [-.3, .15], [-.1, -.08], [.33, .42], [.48, .27], [-.1, -.4]].forEach(([x, y], i) => i ? k.lineTo(x, y) : k.moveTo(x, y)); const tick = extrude(g, k, .08, mat(c.gain)); tick.position.z = .28
  const hits = Array.from({ length: 9 }, () => ball(g, .07, mat(c.loss)))
  return { g, tick: t => { g.rotation.y = sin(t * .5) * .45; hits.forEach((h, i) => { const k = (t * .35 + i / 9) % 1, a = i * 2.4, r = k < .5 ? 3 - k * 3 : 1.5 + (k - .5) * 2.4; h.position.set(cos(a) * r, sin(a) * r * .8, .5); h.scale.setScalar(k < .5 ? 1 : max(.01, 2 - k * 2)) }) } }
}
const accounts: Build = c => {
  const g = new Group(), cards = [c.panel, c.gain, c.accent].map((col, i) => { const p = group(g, 0, 0, i * .35 - .35), s = new Shape(), w = 1.15, h = .72, r = .14; s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.absarc(w - r, -h + r, r, -PI / 2, 0); s.lineTo(w, h - r); s.absarc(w - r, h - r, r, 0, PI / 2); s.lineTo(-w + r, h); s.absarc(-w + r, h - r, r, PI / 2, PI); s.lineTo(-w, -h + r); s.absarc(-w + r, -h + r, r, PI, PI * 1.5); extrude(p, s, .03, mat(col)); box(p, .34, .26, .03, mat(c.ink), -.72, .12, .07); for (let j = 0; j < 4; j++) box(p, .3, .06, .02, mat(c.ink, { transparent: true, opacity: .6 }), -.72 + j * .42, -.38, .06); return p })
  return { g, tick: t => { g.rotation.set(-.15, -.45 + sin(t * .35) * .22, .1); cards.forEach((p, i) => { const k = .75 + sin(t * .8) * .25; p.position.y = (i - 1) * -.52 * k; p.position.x = (i - 1) * .28 * k; p.rotation.z = (i - 1) * -.1 * k }) } }
}
const copier: Build = c => {
  const g = new Group(), core = box(g, .8, .8, .8, mat(c.accent)), sat = Array.from({ length: 6 }, (_, i) => { const a = i / 6 * TAU, v = new Vector3(cos(a) * 1.5, sin(a * 2) * .55, sin(a) * 1.5); line(g, [new Vector3(), v], c.accent, .5); const b = box(g, .42, .42, .42, mat(i === 4 ? c.loss : c.panel)); b.position.copy(v); return { b, v, p: ball(g, .075, mat(c.gain, { emissive: c.gain, emissiveIntensity: .6 })) } })
  return { g, tick: t => { g.rotation.set(.35, t * .2, 0); core.scale.setScalar(1 + max(0, sin(t * 2.2)) * .1); sat.forEach((s, i) => { const k = (t * .35) % 1; s.p.position.copy(s.v).multiplyScalar(ease(k * 1.3)); s.b.scale.setScalar(k > .75 ? 1.18 - (k - .75) * .72 : 1); s.b.rotation.y = i } ) } }
}
const prop: Build = c => {
  const g = new Group(), m = mat(c.accent, { side: DoubleSide, metalness: .35, roughness: .28 }); lathe(g, [[0, -.25], [.14, -.22], [.36, .0], [.62, .4], [.74, .95], [.78, 1.25], [.7, 1.25], [.64, .9], [.5, .45], [0, .1]], m); cyl(g, .09, .6, m, 0, -.5, 0); cyl(g, .5, .16, m, 0, -.85, 0, .35); box(g, 1.15, .4, 1.15, mat(c.panel), 0, -1.13, 0)
  for (const s of [-1, 1]) { const h = ring(g, .36, .06, m, s * .74, .72, 0, PI); h.rotation.z = s > 0 ? -PI / 2 : PI / 2 }
  const bits = Array.from({ length: 26 }, (_, i) => box(g, .09, .09, .02, mat([c.gain, c.accent, c.ink][i % 3])))
  return { g, tick: t => { g.rotation.y = t * .35; bits.forEach((b, i) => { const k = (t * .16 + rnd(i)) % 1; b.position.set((rnd(i + 40) - .5) * 3.4, 1.7 - k * 3.2, (rnd(i + 80) - .5) * 2.4); b.rotation.set(t * 2 + i, t + i, 0) }) } }
}
const payouts: Build = c => {
  const g = new Group(), coins = Array.from({ length: 15 }, (_, i) => { const p = group(g), col = floor(i / 5); cyl(p, .42, .13, mat(c.accent, { metalness: .4, roughness: .3 })); ring(p, .33, .02, mat(c.panel), 0, .07, 0).rotation.x = PI / 2; p.userData = { x: (col - 1) * .95, y: -1.1 + (i % 5) * .16 * (1 + col * .35), at: i * .16 }; return p })
  return { g, tick: t => { g.rotation.set(.35, -.4 + sin(t * .3) * .2, 0); const T = t % 9; coins.forEach((p, i) => { const k = ease((T - p.userData.at) * 1.6), away = ease((T - 7.6) * 1.2); p.position.set(p.userData.x, p.userData.y + (1 - k) * 2.6 + away * 3, 0); p.rotation.z = (1 - k) * 2; p.scale.setScalar(max(.001, min(k * 3, 1 - away))); p.rotation.y = i }) } }
}
const psychology: Build = c => {
  const g = new Group(), halves = [-1, 1].map(s => { const geo = new IcosahedronGeometry(1, 7), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = 1 + sin(x * 9 + sin(y * 7) * 1.8) * sin(z * 8 + y * 5) * .075; p.setXYZ(i, x * .62 * f, y * .82 * f, z * 1.05 * f) } geo.computeVertexNormals(); return put(g, new Mesh(geo, mat(s < 0 ? c.accent : c.panel, { roughness: .55 })), s * .56, .1, 0) }), stem = cyl(g, .16, .7, mat(c.accent), 0, -.85, -.3); stem.rotation.x = .3
  const sparks = Array.from({ length: 14 }, (_, i) => ball(g, .05, mat(i % 2 ? c.gain : c.accent, { emissive: i % 2 ? c.gain : c.accent, emissiveIntensity: .8 })))
  return { g, tick: t => { g.rotation.y = .75 + sin(t * .3) * .4; const b = 1 + sin(t * .9) * .025; halves.forEach(h => h.scale.setScalar(b)); sparks.forEach((s, i) => { const a = i * 2.4 + t * (.2 + rnd(i) * .3), y = (rnd(i + 5) - .5) * 1.9; s.position.set(cos(a) * 1.55, y + .1, sin(a) * 1.55); s.scale.setScalar(.6 + .6 * abs(sin(t * 2 + i))) }) } }
}
const mistakes: Build = c => {
  const g = new Group(); [1.2, .82, .44].forEach((r, i) => { const d = cyl(g, r, .12, mat(i % 2 ? c.panel : c.accent), 0, 0, i * .08); d.rotation.x = PI / 2 }); const eye = cyl(g, .16, .14, mat(c.gain), 0, 0, .25); eye.rotation.x = PI / 2
  const darts = [[.92, .5, c.loss], [-.62, -.78, c.loss], [.03, .02, c.gain]].map(([x, y, col], i) => { const d = group(g, x as number, y as number, .3), m = mat(col as string), body = cyl(d, .035, .9, m, 0, 0, .5); body.rotation.x = PI / 2; const tip = put(d, new Mesh(new ConeGeometry(.05, .2, 16), mat(c.ink)), 0, 0, 0); tip.rotation.x = -PI / 2; box(d, .3, .02, .26, m, 0, 0, .9); box(d, .02, .3, .26, m, 0, 0, .9); d.userData = { i }; return d })
  return { g, tick: t => { g.rotation.set(.1, -.6 + sin(t * .35) * .2, 0); const T = t % 7; darts.forEach((d, i) => { const k = ease((T - i * .9) * 2.4); d.position.z = .3 + (1 - k) * 5; d.scale.setScalar(max(.001, min(k * 2, 1))); d.rotation.z = (1 - k) * 4 + (k >= 1 ? sin((T - i * .9) * 22) * .05 * max(0, 1.6 - T + i * .9) : 0) }) } }
}
const routine: Build = c => {
  const g = new Group(), N = 8, on = mat(c.gain, { emissive: c.gain, emissiveIntensity: .35 }), off = mat(c.panel), dots = Array.from({ length: N }, (_, i) => { const a = PI / 2 - i / N * TAU; return ball(g, .19, off, cos(a) * 1.25, sin(a) * 1.25, 0) }); ring(g, 1.25, .035, mat(c.accent)); const d = cyl(g, .85, .1, mat(c.panel), 0, 0, -.05); d.rotation.x = PI / 2
  const h = group(g, 0, 0, .06), s = group(g, 0, 0, .1); box(h, .08, .85, .05, mat(c.accent), 0, .4, 0); box(s, .06, .5, .05, mat(c.ink), 0, .22, 0); ball(g, .09, mat(c.accent), 0, 0, .1)
  return { g, tick: t => { g.rotation.y = -.4 + sin(t * .3) * .25; const k = (t * .11) % 1; h.rotation.z = -k * TAU; s.rotation.z = -k * TAU / 12 - 1; dots.forEach((m, i) => { const done = i / N <= k; m.material = done ? on : off; m.scale.setScalar(done ? 1 + max(0, .5 - (k - i / N) * 6) : .85) }) } }
}
const weekly: Build = c => {
  const g = new Group(), days = Array.from({ length: 7 }, (_, i) => { const p = group(g), h = .3 + rnd(i + 21) * .8, w = i > 4; box(p, .72, 1.3, .06, mat(w ? c.ink : c.panel, w ? { transparent: true, opacity: .25 } : {})); box(p, .72, .2, .08, mat(c.accent), 0, .56, .01); if (!w) box(p, .26, h, .08, mat(rnd(i + 2) > .35 ? c.gain : c.loss), 0, -.55 + h / 2, .05); return p })
  return { g, tick: t => { g.rotation.x = .22; days.forEach((p, i) => { const a = i / 7 * TAU + t * .28; p.position.set(sin(a) * 1.45, sin(t + i) * .04, cos(a) * 1.45); p.rotation.y = a }) } }
}
const monthly: Build = c => {
  const g = new Group(); ball(g, .62, mat(c.accent, { emissive: c.accent, emissiveIntensity: .25 })); const months = Array.from({ length: 12 }, (_, i) => { const a = i / 12 * TAU, p = group(g, cos(a) * 1.45, 0, sin(a) * 1.45), h = .2 + rnd(i + 8) * .7; const m = box(p, .24, h, .24, mat(rnd(i + 30) > .35 ? c.gain : c.loss), 0, h / 2, 0); p.rotation.y = -a; return m }), o = ring(g, 1.45, .02, mat(c.ink)); o.rotation.x = PI / 2; const moon = ball(g, .17, mat(c.panel))
  return { g, tick: t => { g.rotation.set(.5, t * .15, 0); moon.position.set(cos(t * .8) * .98, .2, sin(t * .8) * .98); months.forEach((m, i) => { m.scale.y = ease(t - i * .08) || .001 }) } }
}
const coach: Build = c => {
  const g = new Group(), N = 900, base: number[] = []; for (let i = 0; i < N; i++) { const y = 1 - i / (N - 1) * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996; base.push(cos(a) * r, y, sin(a) * r) }
  const geo = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([...base], 3)), pts = new Points(geo, new PointsMaterial({ color: c.accent, size: .045 })); g.add(pts); const bot = group(g), dark = mat('#1B2528', { roughness: .25 }), glow = mat(c.accent, { emissive: c.accent, emissiveIntensity: .8 })
  ball(bot, .72, mat(c.panel)).scale.set(1.1, .92, .95); ball(bot, .5, dark, 0, 0, .34).scale.set(1.08, .72, .8); const eyes = [-1, 1].map(s => { const e = ball(bot, .095, glow, s * .2, .02, .73); return e }); cyl(bot, .025, .3, dark, 0, .76, 0); ball(bot, .08, glow, 0, .94, 0); for (const s of [-1, 1]) { const ear = cyl(bot, .2, .12, mat(c.accent), s * .8, 0, 0); ear.rotation.z = PI / 2 }
  const o = [1.5, 1.72].map((r, i) => { const x = ring(g, r, .014, mat(i ? c.gain : c.ink)); x.rotation.x = 1.2 + i * .5; return x })
  return { g, tick: t => { const p = geo.attributes.position, talk = .06 + .09 * max(0, sin(t * .7)); for (let i = 0; i < N; i++) { const x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2], k = 1.12 + talk * sin(y * 9 + t * 5) * sin(x * 5 + t * 2); p.setXYZ(i, x * k, y * k, z * k) } p.needsUpdate = true; pts.rotation.y = t * .2; eyes.forEach(e => { e.scale.y = t % 3.6 > 3.45 ? .12 : 1.5 }); bot.rotation.z = sin(t * .8) * .08; o[0].rotation.z = t * .3; o[1].rotation.y = t * .25; g.rotation.y = sin(t * .4) * .25 } }
}
const reminders: Build = c => {
  const g = new Group(), bell = group(g, 0, 1.1, 0), m = mat(c.accent, { side: DoubleSide, metalness: .3 }); lathe(bell, [[0, 0], [.2, -.03], [.42, -.22], [.55, -.65], [.62, -1.2], [.8, -1.6], [.98, -1.78], [.9, -1.84], [.5, -1.7]], m); ring(bell, .13, .045, m, 0, .1, 0); const clap = ball(bell, .17, mat(c.ink), 0, -1.88, 0)
  const w = Array.from({ length: 6 }, (_, i) => { const a = ring(g, 1, .025, mat(c.accent, { transparent: true }), 0, 0, 0, .9); a.rotation.z = i % 2 ? PI - .45 : -.45; return a })
  return { g, tick: t => { const T = t % 4, a = T < 2.4 ? sin(T * 11) * .3 * (1 - T / 2.4) : 0; bell.rotation.z = a; clap.position.x = -a * .9; g.rotation.y = sin(t * .4) * .3; w.forEach((x, i) => { const k = (T / 2.4 + floor(i / 2) / 3) % 1; x.scale.setScalar(1 + k * .75); (x.material as MeshStandardMaterial).opacity = T < 2.4 ? (1 - k) * (1 - T / 2.4) : 0 }) } }
}
const backtesting: Build = c => {
  const g = new Group(), n = 15, k = candles(g, c, n, .34, 3), scan = put(g, new Mesh(new PlaneGeometry(1.3, 2.8), glass(c.accent, .3))); scan.rotation.y = PI / 2; ring(g, .02, .01, mat(c.accent)); const head = put(g, new Mesh(new ConeGeometry(.16, .3, 24), mat(c.accent))); head.rotation.z = PI
  return { g, tick: t => { g.rotation.y = -.45 + sin(t * .3) * .15; const p = (t * .1 + .35) % 1.12, x = (min(1, p) - .5) * n * .34; scan.position.x = x; head.position.set(x, 1.6, 0); k.forEach(m => { const q = ease((x - m.position.x) * 4 + .3); m.scale.set(q || .001, q || .001, q || .001) }) } }
}
const strategies: Build = c => {
  const g = new Group(); g.rotation.x = .5; const tiles = [mat(c.panel), mat(c.ink, { transparent: true, opacity: .55 })]; for (let i = 0; i < 25; i++) box(g, .58, .12, .58, tiles[i % 2], (i % 5 - 2) * .6, -.9, (floor(i / 5) - 2) * .6)
  const pawn: [number, number][] = [[0, 0], [.24, 0], [.24, .08], [.15, .16], [.09, .5], [.17, .56], [.07, .6], [.17, .74], [.13, .9], [0, .96]], king: [number, number][] = [[0, 0], [.27, 0], [.27, .1], [.17, .22], [.11, .85], [.22, .95], [.12, 1.02], [.22, 1.35], [.1, 1.42], [0, 1.44]]
  const K = lathe(g, king, mat(c.accent), 0, -.84, .6); box(K, .07, .26, .07, mat(c.accent), 0, 1.55, 0); box(K, .2, .07, .07, mat(c.accent), 0, 1.58, 0); [[-1.2, -.6], [.6, -1.2], [1.2, 0]].forEach(([x, z]) => lathe(g, pawn, mat(c.loss), x, -.84, z)); const P = lathe(g, pawn, mat(c.gain), -.6, -.84, .6), stops = [[-.6, .6], [-.6, 0], [0, -.6], [.6, -.6]]
  return { g, tick: t => { g.rotation.y = .5 + sin(t * .3) * .25; const s = (t * .4) % 4, i = floor(s), f = ease((s - i) * 1.8), a = stops[i], b = stops[(i + 1) % 4]; P.position.set(a[0] + (b[0] - a[0]) * f, -.84 + sin(f * PI) * .45, a[1] + (b[1] - a[1]) * f) } }
}
const education: Build = c => {
  const g = new Group(), cap = group(g, 0, .55, 0), m = mat(c.ink); [[c.accent, 2, .1], [c.gain, 1.8, -.12], [c.loss, 1.9, .2]].forEach(([col, w, r], i) => { const b = group(g, 0, -1.15 + i * .34, 0); box(b, w as number, .3, 1.25, mat(col as string)); box(b, (w as number) - .08, .2, 1.27, mat(c.panel), .06, 0, .02); b.rotation.y = r as number })
  cyl(cap, .52, .45, m, 0, 0, 0, .56); const top = box(cap, 1.65, .07, 1.65, m, 0, .28, 0); top.rotation.y = PI / 4; ball(cap, .06, mat(c.accent), 0, .35, 0); const tas = group(cap, .85, .32, 0); line(cap, [new Vector3(0, .34, 0), new Vector3(.85, .32, 0)], c.accent, 1); cyl(tas, .02, .55, mat(c.accent), 0, -.28, 0); cyl(tas, .07, .22, mat(c.accent), 0, -.62, 0, .03)
  return { g, tick: t => { g.rotation.set(.2, sin(t * .35) * .45, 0); cap.position.y = .5 + sin(t * 1.1) * .1; cap.rotation.z = sin(t * .8) * .07; tas.rotation.z = sin(t * 1.6) * .28 } }
}
const gallery: Build = c => {
  const g = new Group(), F = Array.from({ length: 6 }, (_, i) => { const p = group(g); box(p, 1.15, .85, .05, mat(c.accent)); box(p, 1.03, .73, .06, mat(c.panel), 0, 0, .01); const mini = group(p, 0, 0, .08); mini.scale.setScalar(.21); candles(mini, c, 9, .5, i + 5); return p })
  return { g, tick: t => { g.rotation.x = .18; F.forEach((p, i) => { const a = i / 6 * TAU + t * .22; p.position.set(sin(a) * 1.55, (i % 2 - .5) * .5 + sin(t * .9 + i) * .05, cos(a) * 1.3); p.rotation.y = a * 1 }) } }
}
const reports: Build = c => {
  const g = new Group(), S = [0, 1, 2].map(i => sheet(g, c, 0, 0, i * .4 - .4, i === 2)), arrow = group(g, 1.45, 0, .3); cyl(arrow, .07, .6, mat(c.gain), 0, .2, 0); const tip = put(arrow, new Mesh(new ConeGeometry(.2, .32, 24), mat(c.gain)), 0, -.2, 0); tip.rotation.z = PI; box(arrow, .55, .07, .1, mat(c.gain), 0, -.55, 0)
  return { g, tick: t => { g.rotation.set(-.12, -.45 + sin(t * .35) * .2, 0); S.forEach((p, i) => { p.position.x = (i - 1) * .34; p.position.y = (1 - i) * .16 + sin(t + i * .7) * .05; p.rotation.z = (1 - i) * .08 }); arrow.position.y = -.2 + abs(sin(t * 1.8)) * .3 } }
}
const profile: Build = c => {
  const g = new Group(); ball(g, .5, mat(c.accent), 0, .55, 0); lathe(g, [[0, -.95], [.98, -.95], [.98, -.75], [.85, -.35], [.5, -.12], [0, -.05]], mat(c.accent)); const o = [ring(g, 1.45, .025, mat(c.ink)), ring(g, 1.6, .03, mat(c.gain), 0, 0, 0, TAU * .7)], b = ball(g, .1, mat(c.gain))
  return { g, tick: t => { g.rotation.y = sin(t * .5) * .4; o[1].rotation.z = t * .4; b.position.set(cos(t * .4) * 1.6, sin(t * .4) * 1.6, 0) } }
}
const syncing: Build = c => {
  const g = new Group(), m = mat(c.panel), cloud = group(g, 0, .1, 0); [[-.55, -.1, .42], [0, .12, .58], [.55, -.08, .44], [.2, -.15, .5], [-.2, -.15, .48]].forEach(([x, y, r]) => ball(cloud, r, m, x, y, 0)); const arcs = group(g); for (const s of [0, 1]) { const a = group(arcs); ring(a, 1.4, .06, mat(c.accent), 0, 0, 0, PI * .8); const tip = put(a, new Mesh(new ConeGeometry(.17, .34, 24), mat(c.accent)), cos(PI * .8) * 1.4, sin(PI * .8) * 1.4, 0); tip.rotation.z = PI * .8; a.rotation.z = s * PI }
  const bits = Array.from({ length: 8 }, (_, i) => box(g, .11, .11, .11, mat(i % 2 ? c.gain : c.accent)))
  return { g, tick: t => { g.rotation.y = sin(t * .4) * .35; arcs.rotation.z = t * .7; cloud.position.y = .1 + sin(t) * .05; bits.forEach((b, i) => { const k = (t * .3 + i / 8) % 1; b.position.set((i % 4 - 1.5) * .3, i % 2 ? -1.1 + k * .8 : -.3 - k * .8, .3); b.scale.setScalar(max(.01, sin(k * PI))) }) } }
}
const settings: Build = c => {
  const g = new Group(), a = extrude(g, gear(12, .85, .36), .28, mat(c.accent)), b = extrude(g, gear(8, .56, .22), .28, mat(c.panel)), d = extrude(g, gear(6, .42, .16), .28, mat(c.gain)); a.position.set(-.45, -.2, 0); b.position.set(1.07, .35, 0); d.position.set(.1, 1.12, 0)
  return { g, tick: t => { g.rotation.set(-.15, -.4 + sin(t * .3) * .2, 0); a.rotation.z = t * .4; b.rotation.z = -t * .6 + .2; d.rotation.z = -t * .8 + .25 } }
}
/** Welcome screen: the globe that gives the app its name, with the three market sessions circling it. */
const gate: Build = c => {
  const g = new Group(), globe = group(g); ball(globe, 1.15, mat(c.panel)); globe.add(new LineSegments(new WireframeGeometry(new SphereGeometry(1.17, 24, 14)), new LineBasicMaterial({ color: c.accent, transparent: true, opacity: .4 })))
  const o = [c.accent, c.gain, c.loss].map((col, i) => { const p = group(g); p.rotation.set(1.1 + i * .35, i * .7, 0); ring(p, 1.5 + i * .16, .018, mat(col)); const b = ball(p, .1, mat(col, { emissive: col, emissiveIntensity: .5 })); return { b, r: 1.5 + i * .16 } })
  const k = candles(g, c, 7, .24, 9); k.forEach(x => { x.position.z = 1.35; x.scale.setScalar(.6) })
  return { g, tick: t => { globe.rotation.y = t * .18; g.rotation.set(.12, sin(t * .25) * .25, 0); o.forEach((x, i) => { const a = t * (.5 - i * .1) + i * 2; x.b.position.set(cos(a) * x.r, sin(a) * x.r, 0) }) } }
}

export const SCENES: Record<string, Build> = {
  '/': dashboard, '/journal': journal, '/planner': planner, '/calendar': calendar, '/analytics': analytics, '/news': news,
  '/calculator': calculator, '/risk': risk, '/accounts': accounts, '/copier': copier, '/prop': prop, '/payouts': payouts,
  '/coach': coach, '/plan': tradingPlan, '/psychology': psychology, '/mistakes': mistakes, '/routine': routine, '/weekly': weekly, '/monthly': monthly, '/reminders': reminders,
  '/backtesting': backtesting, '/strategies': strategies, '/education': education, '/gallery': gallery, '/reports': reports,
  '/profile': profile, '/sync': syncing, '/settings': settings, gate,
}
