import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const pages = new Map([
  ['/', 'index.html'],
  ['/play', 'AEGIS.html'],
  ['/AEGIS.html', 'AEGIS.html'],
  ['/lab', 'Motion Lab.html'],
  ['/Motion%20Lab.html', 'Motion Lab.html']
])
const server = createServer(async (req, res) => {
  const urlPath = req.url.split('?')[0]
  if (urlPath.startsWith('/assets/')) {
    if (!['GET','HEAD'].includes(req.method)) return res.writeHead(404).end()
    const assetName = urlPath.slice('/assets/'.length)
    if (!/^[\w.-]+$/.test(assetName)) return res.writeHead(400).end()
    const types = { '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' }
    const type = types[assetName.slice(assetName.lastIndexOf('.'))] || 'application/octet-stream'
    try {
      const data = await readFile(new URL('../dist/assets/' + assetName, import.meta.url))
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length, 'Cache-Control': 'no-store' })
      return res.end(req.method === 'HEAD' ? undefined : data)
    } catch { return res.writeHead(404).end() }
  }
  const name = pages.get(urlPath)
  if (!name || !['GET','HEAD'].includes(req.method)) return res.writeHead(404).end()
  try {
    const data = await readFile(new URL('../dist/' + name, import.meta.url))
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': data.length,
      'Cache-Control': 'no-store'
    })
    res.end(req.method === 'HEAD' ? undefined : data)
  } catch {
    res.writeHead(503).end('Build the game first with npm run build.')
  }
})
server.listen(process.env.PORT || 4173, process.env.HOST || '0.0.0.0', () => console.log('AEGIS http://0.0.0.0:' + (process.env.PORT || 4173) + '/   Motion Lab /lab'))
