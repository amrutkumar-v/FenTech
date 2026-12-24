/** npm run build:demo — puts the hosted demonstration together in demo/out. It never reads data/ or .env files. */
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'vite'
import { SECURITY_HEADERS } from '../server/headers.ts'

const root = join(import.meta.dirname, '..')
const out = join(root, 'demo', 'out')
// The link to the hosting project is kept; everything else is made new.
for (const part of ['public', 'api', 'machine', 'vercel.json', 'package.json']) rmSync(join(out, part), { recursive: true, force: true })
mkdirSync(join(out, 'machine'), { recursive: true })

cpSync(join(root, 'dist'), join(out, 'public'), { recursive: true })
cpSync(join(root, 'demo', 'api'), join(out, 'api'), { recursive: true })
cpSync(join(root, 'demo', 'package.json'), join(out, 'package.json'))
cpSync(join(root, 'demo', 'gate.mjs'), join(out, 'machine', 'gate.mjs'))
await build({
  configFile: false, root, logLevel: 'warn', publicDir: false,
  resolve: { alias: { '@': join(root, 'src') } },
  ssr: { noExternal: true },
  build: { ssr: join(root, 'server', 'main.ts'), outDir: join(out, 'machine'), emptyOutDir: false, target: 'node24', rolldownOptions: { output: { entryFileNames: 'server.mjs', codeSplitting: false } } },
})
writeFileSync(join(out, 'vercel.json'), JSON.stringify({
  $schema: 'https://openapi.vercel.sh/vercel.json',
  regions: ['bom1'], framework: null, buildCommand: null, outputDirectory: 'public',
  functions: { 'api/proxy.mjs': { maxDuration: 60, includeFiles: 'machine/**' } },
  rewrites: [{ source: '/api/:path*', destination: '/api/proxy?path=:path*' }, { source: '/((?!assets/|api/|.*\\..*).*)', destination: '/index.html' }],
  headers: [
    { source: '/(.*)', headers: [...Object.entries(SECURITY_HEADERS).map(([key, value]) => ({ key, value })), { key: 'X-Robots-Tag', value: 'noindex' }] },
    { source: '/assets/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
  ],
}, null, 2))
console.log('Ready in demo/out')
