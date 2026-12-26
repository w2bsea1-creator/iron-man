import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const port = Number(process.env.PORT) || 4175
const host = process.env.HOST || '0.0.0.0'

createServer(async (request, response) => {
  const path = (request.url || '/').split('?')[0]
  if (!['GET', 'HEAD'].includes(request.method) || !['/', '/index.html'].includes(path)) {
    return response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found')
  }
  try {
    const html = await readFile(new URL('./dist/index.html', import.meta.url))
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': html.length,
      'Cache-Control': 'no-store'
    })
    response.end(request.method === 'HEAD' ? undefined : html)
  } catch {
    response.writeHead(503, { 'Content-Type': 'text/plain' })
      .end('Run npm run build first.')
  }
}).listen(port, host, () => {
  console.log(`IRON STRIKE http://${host}:${port}/`)
})
