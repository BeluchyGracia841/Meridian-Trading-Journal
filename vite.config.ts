import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import * as calendar from './api/calendar.ts'
import * as account from './api/account.ts'

/** Emits a service worker that precaches every built file, so all screens open offline. */
const offline = () => ({
  name: 'offline', apply: 'build' as const,
  generateBundle(this: any, _o: unknown, bundle: Record<string, unknown>) {
    // Old browsers only use .woff; skip it, along with source maps.
    const files = Object.keys(bundle).filter(f => !/\.(map|woff)$/.test(f) && f !== 'index.html').map(f => '/' + f)
    const list = ['/', '/manifest.webmanifest', '/icon.svg', ...files]
    // The trailing number changes when the worker itself changes.
    const version = createHash('sha256').update(list.join() + '3').digest('hex').slice(0, 10)
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const V='meridian-${version}',F=${JSON.stringify(list)};
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('meridian-')&&x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/'))return;
if(r.mode==='navigate')return e.respondWith(fetch(r).then(x=>{if(x.ok){const c=x.clone();caches.open(V).then(k=>k.put('/',c))}return x}).catch(()=>caches.match('/',{ignoreVary:true})));
e.respondWith(caches.match(r,{ignoreVary:true}).then(h=>h||fetch(r)))});
self.addEventListener('notificationclick',e=>{e.notification.close();const to=typeof e.notification.data==='string'&&e.notification.data.startsWith('/')?e.notification.data:'/';
e.waitUntil(self.clients.matchAll({type:'window'}).then(w=>{if(!w.length)return self.clients.openWindow(to);w[0].postMessage({open:to});return w[0].focus()}))});` })
  },
})
/** Runs the functions in api/ on this computer, as Vercel does once published. */
const localApi = () => {
  const routes: Record<string, Record<string, unknown>> = { '/api/calendar': calendar, '/api/account': account }
  // MERIDIAN_LOCAL_DB=1 gives this computer its own accounts, in a database that ends with the server.
  if (process.env.MERIDIAN_LOCAL_DB) { const pg = import('@electric-sql/pglite').then(m => new m.PGlite()); account.useDatabase(async (q, a) => (await (await pg).query(q, a as any[])).rows as any[]) }
  const mount = (server: { middlewares: { use: (f: (req: any, res: any, next: () => void) => void) => void } }) => {
    server.middlewares.use(async (req, res, next) => {
      const mod = routes[req.url.split('?')[0]]; if (!mod) return next()
      const run = mod[req.method] as ((r: Request) => Promise<Response>) | undefined
      if (!run) { res.statusCode = 405; return res.end() }
      const parts: Buffer[] = []; for await (const c of req) parts.push(c)
      const out = await run(new Request('http://localhost' + req.url, { method: req.method, headers: req.headers, body: req.method === 'GET' ? undefined : Buffer.concat(parts) }))
      res.statusCode = out.status; out.headers.forEach((v, k) => res.setHeader(k, v)); res.end(await out.text())
    })
  }
  return { name: 'local-api', configureServer: mount, configurePreviewServer: mount }
}
export default defineConfig({ plugins: [react(), offline(), localApi()], build: { chunkSizeWarningLimit: 700 }, test: { environment: 'node', setupFiles: ['fake-indexeddb/auto'] } })
