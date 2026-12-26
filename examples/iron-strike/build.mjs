import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const read = file => readFileSync(file, 'utf8')
const font = file => 'data:font/woff2;base64,' + readFileSync(file).toString('base64')

const bundle = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  legalComments: 'inline'
})

const js = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
const css = read('style.css')
  .replace('__FONT_OXANIUM_400__', font('fonts/oxanium-latin-400-normal.woff2'))
  .replace('__FONT_OXANIUM_600__', font('fonts/oxanium-latin-600-normal.woff2'))
  .replace('__FONT_BARLOW_400__', font('fonts/barlow-condensed-latin-400-normal.woff2'))
  .replace('__FONT_BARLOW_600__', font('fonts/barlow-condensed-latin-600-normal.woff2'))

const html = read('index.html')
  .replace('/*__STYLE__*/', () => css)
  .replace('__GAME__', () => js)
  .replace(/__FONT_[A-Z0-9_]+__/g, () => { throw new Error('A font marker was left in style.css') })

if (html.includes('__GAME__') || html.includes('/*__STYLE__*/')) {
  throw new Error('Template markers were not replaced')
}

const notice = [
  'IRON STRIKE — a standalone first-person repulsor defense built on Three.js.',
  'Three.js is MIT licensed; its notice is kept in the bundled script.',
  'Inspired by AEGIS by Mnilax — https://github.com/Mnilax/aegis',
  'All meshes, textures, shaders and audio in this game are generated at runtime.'
].join('\n')

const page = html + '\n<!--\n' + notice.replaceAll('--', '—') + '\n-->\n'
mkdirSync('dist', { recursive: true })
writeFileSync('dist/index.html', page)
const kb = (page.length / 1024).toFixed(0)
console.log(`Built dist/index.html (${kb} kB, single file). Run npm start to serve it.`)
