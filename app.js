import { landmarks, portraitMask, faceFrame, isolatePortrait, blendHairline, releaseVision } from './vision.js';

const $ = id => document.getElementById(id);
const crop = $('crop');
const W = crop.width, H = crop.height;
const idleLimit = 300000;
const images = new Map();
const generated = new Map();
const fits = new Map();
const fittedLayers = new Map();
const fallback = { x: W / 2, y: H * .43, width: 265, height: 330, angle: 0 };
let catalog = [], selected, mode = 'after', pinned;
let photo, cleanPortrait, frame, stream, drag, inputVersion = 0, inSession = false;
let idleTimer, deadline, noticeTimer;

function show(id) {
  for (const view of ['welcome', 'capture', 'studio']) $(view).hidden = id !== view;
  $('finish').hidden = id === 'welcome';
  window.scrollTo(0, 0);
}
function notify(message) {
  $('notice').textContent = message;
  $('notice').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => $('notice').hidden = true, 4500);
}
function activity() {
  if (!inSession) return;
  if (Date.now() >= deadline) return finish();
  deadline = Date.now() + idleLimit;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(finish, idleLimit);
}
for (const event of ['pointerdown','keydown','input','wheel']) {
  document.addEventListener(event, activity, { capture: true, passive: true });
}
document.addEventListener('visibilitychange', () => {
  if (inSession && Date.now() >= deadline) finish();
});
function stopCamera() {
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  $('video').srcObject = null;
  $('video').hidden = $('shutter').hidden = true;
}
function clearPortrait() {
  photo?.close?.();
  generated.clear();
  photo = null;
  cleanPortrait = frame = pinned = drag = null;
  fittedLayers.clear();
  fits.clear();
  for (const canvas of document.querySelectorAll('canvas')) canvas.width = canvas.width;
  $('crop').hidden = $('cropTools').hidden = $('fit').hidden = true;
  $('fit').disabled = false;
  $('file').value = '';
  $('empty').hidden = false;
  $('captureStatus').textContent = '';
}
function finish() {
  inputVersion++;
  inSession = false;
  clearTimeout(idleTimer);
  stopCamera();
  releaseVision();
  clearPortrait();
  $('card').close();
  $('filter').value = '';
  $('notice').hidden = true;
  show('welcome');
}
function begin() {
  inSession = true;
  deadline = Date.now() + idleLimit;
  activity();
  show('capture');
}
$('start').onclick = begin;
$('finish').onclick = $('end').onclick = finish;
window.addEventListener('pagehide', finish);
$('change').onclick = () => show('capture');
$('upload').onclick = () => $('file').click();

async function takeInput(getSource, autoFit = false) {
  const run = ++inputVersion;
  stopCamera();
  clearPortrait();
  $('captureStatus').textContent = 'Opening portrait…';
  try {
    const source = await getSource();
    if (run !== inputVersion) { source.close?.(); return; }
    photo = source;
    $('zoom').value = 100;
    $('panX').value = $('panY').value = 0;
    $('crop').hidden = $('cropTools').hidden = $('fit').hidden = false;
    $('empty').hidden = true;
    $('captureStatus').textContent = 'Adjust the frame, then fit hairstyles.';
    renderCrop();
    if (autoFit) await fitPhoto();
  } catch {
    if (run === inputVersion) $('captureStatus').textContent = 'Could not open this image. Choose a JPG, PNG or WebP portrait.';
  }
}
$('file').onchange = () => {
  const file = $('file').files[0];
  if (file) takeInput(() => createImageBitmap(file, {imageOrientation:'from-image'}));
};
$('demo').onclick = () => {
  begin();
  takeInput(async () => {
    const response = await fetch('assets/demo/before.jpg');
    if (!response.ok) throw Error('Missing studio portrait');
    return createImageBitmap(await response.blob());
  }, true);
};
$('openCamera').onclick = async () => {
  const run = ++inputVersion;
  stopCamera();
  clearPortrait();
  $('captureStatus').textContent = 'Waiting for camera permission…';
  try {
    const media = await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:1200}}});
    if (run !== inputVersion) { media.getTracks().forEach(track => track.stop()); return; }
    stream = media;
    $('video').srcObject = media;
    await $('video').play();
    if (run !== inputVersion) return;
    $('empty').hidden = true;
    $('video').hidden = $('shutter').hidden = false;
    $('captureStatus').textContent = 'Center your face and take the photo.';
  } catch {
    if (run === inputVersion) {
      stopCamera();
      $('captureStatus').textContent = 'Camera unavailable. Allow camera access on HTTPS or choose an existing photo.';
    }
  }
};
$('shutter').onclick = () => {
  const video = $('video');
  if (!video.videoWidth) return;
  const still = document.createElement('canvas');
  still.width = video.videoWidth; still.height = video.videoHeight;
  const ctx = still.getContext('2d');
  ctx.translate(still.width, 0); ctx.scale(-1, 1); ctx.drawImage(video, 0, 0);
  takeInput(() => createImageBitmap(still));
};
function renderCrop() {
  if (!photo) return;
  const scale = Math.max(W / photo.width, H / photo.height) * $('zoom').value / 100;
  const width = photo.width * scale, height = photo.height * scale;
  const x = (W - width) * (1 - $('panX').value / 100) / 2;
  const y = (H - height) * (1 - $('panY').value / 100) / 2;
  crop.getContext('2d').drawImage(photo, x, y, width, height);
}
for (const id of ['zoom','panX','panY']) $(id).oninput = () => {
  inputVersion++; $('fit').disabled = false; renderCrop();
};
async function fitPhoto() {
  if (!photo || !catalog.length) return notify('The style library is loading. Please try again.');
  const run = ++inputVersion;
  $('fit').disabled = true;
  $('captureStatus').textContent = 'Finding your face and separating hair…';
  await new Promise(resolve => setTimeout(resolve, 50));
  let fit = null, layer = null;
  let message = 'Manual fit. Drag the hair into place and adjust its size and angle.';
  try {
    const faces = await landmarks(crop);
    if (run !== inputVersion) return;
    if (faces.length > 1) {
      $('captureStatus').textContent = 'Several faces found. Choose one face or crop closer.';
      $('fit').disabled = false;
      return;
    }
    if (faces.length === 1) {
      fit = faceFrame(faces[0], W, H);
      message = 'Fitted to your face. Drag the hair to fine tune its position.';
      await portraitMask(crop, masks => {
        if (run === inputVersion) layer = isolatePortrait(crop, masks);
      });
    }
  } catch {
    if (fit) message = 'Face fitted. The original background is available on this device.';
  }
  if (run !== inputVersion) return;
  fittedLayers.clear();
  frame = fit ?? fallback;
  cleanPortrait = layer;
  fits.clear(); pinned = null;
  $('isolate').disabled = !layer;
  $('isolate').checked = !!layer;
  $('fitStatus').textContent = message;
  $('fit').disabled = false;
  $('captureStatus').textContent = 'Adjust the frame or choose another photo.';
  setMode('after');
  select(catalog[0]);
  show('studio');
}
$('fit').onclick = fitPhoto;

$('tryStyle').onclick = async () => {
  if (!photo || !selected || !apiReady) return notify('Set XAI_API_KEY on the server to enable Grok.');
  const style = selected, run = inputVersion;
  const button = $('tryStyle');
  button.disabled = true; button.textContent = 'Grok is fitting the style…';
  $('fitStatus').textContent = 'Your portrait and selected cut are being sent to xAI. This can take a minute.';
  try {
    const portraitCanvas = document.createElement('canvas'); portraitCanvas.width = W; portraitCanvas.height = H;
    const base = $('isolate').checked && cleanPortrait ? cleanPortrait.base : crop;
    portraitCanvas.getContext('2d').drawImage(base, 0, 0, W, H);
    const hair = images.get(style.id);
    const hairCanvas = document.createElement('canvas'); hairCanvas.width = hair.naturalWidth; hairCanvas.height = hair.naturalHeight;
    hairCanvas.getContext('2d').drawImage(hair, 0, 0);
    const response = await fetch('/api/try-on', {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({portrait:portraitCanvas.toDataURL('image/jpeg',.92),hairstyle:hairCanvas.toDataURL('image/png')})});
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Grok could not complete the try-on.');
    const image = new Image(); image.src = result.image; await image.decode();
    if (run !== inputVersion || !inSession) return;
    generated.set(style.id, image);
    $('fitStatus').textContent = 'Grok try-on ready. The generated portrait stays in this session.';
    render(); select(style);
  } catch(error) {
    if (run === inputVersion && inSession) { $('fitStatus').textContent = error.message; button.disabled = false; button.innerHTML = 'Retry Grok try-on <b>↗</b>'; }
  }
};

let apiReady = false;
fetch('/api/status').then(response => response.json()).then(status => {
  apiReady = Boolean(status.ready);
  if (!apiReady) { $('aiConsent').textContent = 'Grok is not configured yet. Start the server with XAI_API_KEY set. Your portrait is only sent to xAI after you press the try-on button.'; $('tryStyle').disabled = true; }
  else if (selected) select(selected);
}).catch(() => { $('aiConsent').textContent = 'Start the local server with XAI_API_KEY set to enable Grok image editing.'; $('tryStyle').disabled = true; });

function fitFor(style) {
  if (!fits.has(style.id)) fits.set(style.id, {x:0, y:0, scale:1, angle:0});
  return fits.get(style.id);
}
function draw(canvas, style, original = false) {
  const ctx = canvas.getContext('2d');
  ctx.drawImage(original || !$('isolate').checked || !cleanPortrait ? crop : cleanPortrait.base, 0, 0);
  if (original || !style || !frame) return;
  const generatedImage = generated.get(style.id);
  if (generatedImage) { ctx.drawImage(generatedImage, 0, 0, canvas.width, canvas.height); return; }
  const source = style.frame, adjust = fitFor(style);
  // Work in the coordinate systems of the two faces. This removes donor roll
  // before scaling the temple span and the forehead-to-chin distance independently.
  const studio = $('isolate').checked && cleanPortrait;
  const key = style.id + (studio ? '-studio' : '-original');
  if (!fittedLayers.has(key)) {
    const layer = document.createElement('canvas');
    layer.width = W; layer.height = H;
    const brush = layer.getContext('2d', {willReadFrequently:true});
    brush.translate(frame.x, frame.y);
    brush.rotate(frame.angle);
    brush.scale(frame.width/source.width, frame.height/source.height);
    brush.rotate(-source.angle);
    brush.drawImage(images.get(style.id), -source.x, -source.y);
    brush.resetTransform();
    if (studio) blendHairline(layer, cleanPortrait.matte, frame);
    // Bound session memory on tablets with a large style library.
    if (fittedLayers.size >= 4) fittedLayers.delete(fittedLayers.keys().next().value);
    fittedLayers.set(key, layer);
  }
  ctx.save();
  ctx.translate(frame.x + adjust.x, frame.y + adjust.y);
  ctx.rotate(adjust.angle * Math.PI / 180);
  ctx.scale(adjust.scale, adjust.scale);
  ctx.drawImage(fittedLayers.get(key), -frame.x, -frame.y);
  ctx.restore();
}
function render() {
  if (!selected || !frame) return;
  if (mode !== 'compare') return draw($('mirror'), selected, mode === 'before');
  const first = pinned && pinned !== selected ? pinned : catalog.find(style => style !== selected);
  draw($('left'), first); draw($('right'), selected);
  $('leftName').textContent = first.name;
  $('rightName').textContent = selected.name;
}
function setMode(value) {
  mode = value;
  $('single').hidden = mode === 'compare'; $('pair').hidden = mode !== 'compare';
  for (const button of document.querySelectorAll('[data-mode]')) button.setAttribute('aria-pressed', button.dataset.mode === mode);
  render();
}
for (const button of document.querySelectorAll('[data-mode]')) button.onclick = () => setMode(button.dataset.mode);
function library() {
  const shown = catalog.filter(style => !$('filter').value || style.length === $('filter').value);
  $('count').textContent = shown.length + ' looks';
  $('styles').replaceChildren(...shown.map(style => {
    const button = document.createElement('button'); button.className = 'tile';
    button.setAttribute('aria-pressed', style === selected);
    const img = new Image(); img.src = style.thumbnail; img.alt = '';
    const name = document.createElement('strong'); name.textContent = style.name;
    button.append(img, name); button.onclick = () => select(style);
    return button;
  }));
}
$('filter').onchange = library;
function select(style) {
  selected = style;
  for (const key of ['name','description','service','texture']) $(key).textContent = style[key];
  const fit = fitFor(style);
  $('size').value = 100 * fit.scale; $('angle').value = fit.angle;
  $('sizeValue').textContent = $('size').value + '%'; $('angleValue').textContent = fit.angle + '°';
  $('pin').textContent = pinned === style ? 'Unpin this look' : 'Pin for comparison';
  $('tryStyle').disabled = !apiReady || generated.has(style.id);
  $('tryStyle').textContent = generated.has(style.id) ? 'Try-on ready' : 'Send photo to Grok';
  library(); render();
}
for (const id of ['size','angle']) $(id).oninput = () => {
  const fit = fitFor(selected);
  fit.scale = Number($('size').value) / 100; fit.angle = Number($('angle').value);
  $('sizeValue').textContent = $('size').value + '%'; $('angleValue').textContent = fit.angle + '°';
  if (mode === 'before') setMode('after'); else render();
};
$('isolate').onchange = render;
$('resetFit').onclick = () => {fits.delete(selected.id); select(selected);};
$('pin').onclick = () => {
  pinned = pinned === selected ? null : selected;
  select(selected);
  if (pinned) notify('Look pinned. Select a second style and tap Compare.');
};
const mirror = $('mirror');
mirror.onpointerdown = event => {
  if (mode !== 'after') return;
  const fit = fitFor(selected), rect = mirror.getBoundingClientRect();
  drag = {x:event.clientX, y:event.clientY, startX:fit.x, startY:fit.y, rect};
  mirror.setPointerCapture(event.pointerId);
};
mirror.onpointermove = event => {
  if (!drag) return;
  const fit = fitFor(selected);
  fit.x = drag.startX + (event.clientX - drag.x) * W / drag.rect.width;
  fit.y = drag.startY + (event.clientY - drag.y) * H / drag.rect.height;
  render();
};
mirror.onlostpointercapture = () => drag = null;
mirror.onkeydown = event => {
  if (mode !== 'after' || !event.key.startsWith('Arrow')) return;
  event.preventDefault();
  const fit = fitFor(selected), step = event.shiftKey ? 10 : 2;
  if (event.key === 'ArrowLeft') fit.x -= step;
  if (event.key === 'ArrowRight') fit.x += step;
  if (event.key === 'ArrowUp') fit.y -= step;
  if (event.key === 'ArrowDown') fit.y += step;
  render();
};
$('consult').onclick = () => {
  $('cardName').textContent = selected.name; $('cardService').textContent = selected.service;
  $('cardDescription').textContent = selected.description;
  draw($('result'), selected); $('card').showModal();
};
$('close').onclick = () => $('card').close();
$('save').onclick = () => {
  const run = inputVersion;
  $('result').toBlob(blob => {
    if (!blob || run !== inputVersion) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob); link.download = 'atelier-' + selected.id + '.png';
    link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1500);
  }, 'image/png');
};
for (const button of document.querySelectorAll('[data-cover]')) button.onclick = () => {
  $('cover').src = 'assets/demo/' + button.dataset.cover + '.jpg';
  for (const tab of document.querySelectorAll('[data-cover]')) tab.setAttribute('aria-pressed', String(tab === button));
};
async function loadLibrary() {
  try {
    const data = await (await fetch('./catalog.json')).json();
    const loaded = await Promise.all(data.styles.map(async style => {
      const image = new Image(); image.src = style.image; await image.decode();
      images.set(style.id, image); return style;
    }));
    catalog = loaded;
    $('coverName').textContent = catalog[0].name;
    $('demo').disabled = false;
  } catch { notify('Could not open the style library. Reload to try again.'); }
}
$('demo').disabled = true;
loadLibrary();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./service-worker.js').catch(() => {});
