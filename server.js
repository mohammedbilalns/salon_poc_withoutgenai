import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { extname, resolve, sep } from 'node:path';

const root = process.cwd();
const port = Number(process.env.PORT || 8000);
const apiKey = process.env.XAI_API_KEY;
const maxRequest = 14 * 1024 * 1024;
const mime = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8', '.webmanifest':'application/manifest+json', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.ttf':'font/ttf', '.task':'application/octet-stream', '.tflite':'application/octet-stream', '.wasm':'application/wasm' };

function json(res, status, body) {
  res.writeHead(status, { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' });
  res.end(JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolveBody, reject) => {
    let body = '', length = 0;
    req.on('data', chunk => {
      length += chunk.length;
      if (length > maxRequest) { reject(Object.assign(Error('Photo is too large. Try a smaller image.'), { status:413 })); req.destroy(); return; }
      body += chunk.toString();
    });
    req.on('end', () => { try { resolveBody(JSON.parse(body)); } catch { reject(Object.assign(Error('Invalid request.'), { status:400 })); } });
    req.on('error', reject);
  });
}
function imageData(value) {
  if (typeof value !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/i.test(value)) throw Object.assign(Error('The portrait could not be read. Choose it again.'), {status:400});
  return value;
}
async function edit(req, res) {
  if (!apiKey) return json(res, 503, { error:'Add your xAI API key as XAI_API_KEY, then restart the server.' });
  let body;
  try { body = await readBody(req); } catch (error) { if (!res.destroyed) json(res, error.status || 400, {error:error.message}); return; }
  let portrait, hairstyle;
  try { portrait = imageData(body.portrait); hairstyle = imageData(body.hairstyle); }
  catch (error) { return json(res, error.status, {error:error.message}); }
  const prompt = `Make a realistic salon hairstyle try-on by editing image 1 with the hairstyle shown in image 2. Image 1 is the client and is the base image. Image 2 is a reference for the haircut only. Transfer the cut silhouette, length, parting, bangs, texture and natural hair color from image 2 onto the client's head. Fit the hair naturally to the client's exact head shape, visible hairline, head angle, pose, lighting and camera perspective. Blend the hairline convincingly. Keep the same client, face, expression, skin tone, facial details, eyewear, ears, neck, clothing, body, pose, background, crop and photo framing exactly as in image 1. Do not change age, face, makeup, identity or background. Do not copy the face, skin, pose, clothing or backdrop of image 2. Do not add people, jewelry, text or graphic effects. Output one photorealistic portrait in the original composition.`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 150000);
  try {
    const upstream = await fetch('https://api.x.ai/v1/images/edits', {
      method:'POST', signal:controller.signal,
      headers:{ authorization:`Bearer ${apiKey}`, 'content-type':'application/json' },
      body:JSON.stringify({ model:'grok-imagine-image-2.0', prompt, images:[
        {type:'image_url',url:portrait}, {type:'image_url',url:hairstyle}
      ] })
    });
    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const detail = result.error?.message || result.message || `xAI returned ${upstream.status}.`;
      return json(res, upstream.status === 401 ? 502 : 502, {error:detail});
    }
    const item = result.data?.[0];
    if (item?.b64_json) return json(res, 200, {image:`data:${item.mime_type || 'image/png'};base64,${item.b64_json}`});
    if (!item?.url) return json(res, 502, {error:result.error?.message || 'xAI returned no image.'});
    const image = await fetch(item.url, {signal:controller.signal});
    if (!image.ok) return json(res, 502, {error:'Could not retrieve the generated image.'});
    const bytes = Buffer.from(await image.arrayBuffer());
    if (bytes.length > 20 * 1024 * 1024) return json(res, 502, {error:'The generated image exceeds the local size limit.'});
    const type = image.headers.get('content-type')?.split(';')[0] || 'image/jpeg';
    return json(res, 200, {image:`data:${type};base64,${bytes.toString('base64')}`});
  } catch (error) {
    return json(res, 502, {error:error.name === 'AbortError' ? 'Grok took too long. Try again.' : 'Could not reach the xAI image API.'});
  } finally { clearTimeout(timeout); }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname === '/api/status' && req.method === 'GET') return json(res, 200, {ready:Boolean(apiKey), model:'grok-imagine-image-2.0'});
  if (url.pathname === '/api/try-on' && req.method === 'POST') return edit(req, res);
  if (url.pathname.startsWith('/api/')) return json(res, 404, {error:'Unknown API route.'});
  if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
  let path = decodeURIComponent(url.pathname);
  if (path === '/') path = '/index.html';
  const file = resolve(root, `.${path}`);
  if (!file.startsWith(root + sep) || file === root) { res.writeHead(403).end(); return; }
  try {
    const info = await stat(file);
    if (!info.isFile()) throw Error();
    res.writeHead(200, { 'content-type':mime[extname(file)] || 'application/octet-stream', 'content-length':info.size, 'cache-control':'no-cache' });
    if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
  } catch { res.writeHead(404).end('Not found'); }
});
server.listen(port, '0.0.0.0', () => console.log(`Atelier listening on http://localhost:${port}${apiKey ? '' : ' (set XAI_API_KEY to enable Grok try-on)'}`));
