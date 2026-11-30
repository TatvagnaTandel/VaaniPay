import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, copyFile, stat } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import { build } from 'vite'

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json',
  '.mjs': 'text/javascript; charset=utf-8',
  '.gz': 'application/gzip',
  '.txt': 'text/plain; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
}
const directory = '.web-build'
const assets = {}
for (const file of await readdir(directory, { recursive: true })) {
  if (!(await stat(resolve(directory, file))).isFile()) continue
  const type = file.endsWith('/LICENSE') ? mime['.txt'] : mime[extname(file)]
  assert.ok(type, 'Missing MIME type for ' + file)
  assets['/' + file] = [type, (await readFile(resolve(directory, file))).toString('base64')]
}

await build({
  configFile: false,
  publicDir: false,
  build: {
    ssr: 'server/site.mjs',
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: { output: { entryFileNames: 'server/index.js', inlineDynamicImports: true } },
  },
  plugins: [{
    name: 'vaanipay-site-assets',
    resolveId(id) { if (id === 'virtual:site-assets') return '\0site-assets' },
    load(id) { if (id === '\0site-assets') return 'export default ' + JSON.stringify(assets) },
  }],
})
await mkdir('dist/.openai', { recursive: true })
await copyFile('.openai/hosting.json', 'dist/.openai/hosting.json')
const site = (await import('../dist/server/index.js')).default
for (const [path, [type, data]] of Object.entries(assets)) {
  const response = await site.fetch(new Request('https://site.invalid' + (path === '/index.html' ? '/' : path)))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), type)
  assert.equal(Buffer.from(await response.arrayBuffer()).toString('base64'), data)
}
assert.equal((await site.fetch(new Request('https://site.invalid/api/wispr-token'))).status, 405)
console.log('Verified served bytes for ' + Object.keys(assets).length + ' assets and the Wispr API route')
