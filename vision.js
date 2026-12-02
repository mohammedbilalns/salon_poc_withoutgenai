// Both models and the WebAssembly runtime ship with the app.
import { FilesetResolver, FaceLandmarker, ImageSegmenter } from './vendor/vision/vision_bundle.mjs';

let runtime, faceTask, maskTask;

function files() {
  return runtime ??= FilesetResolver.forVisionTasks('./vendor/vision/wasm');
}

export async function landmarks(image) {
  const task = await (faceTask ??= files().then(wasm => FaceLandmarker.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: './assets/models/face_landmarker.task', delegate: 'CPU' },
    runningMode: 'IMAGE', numFaces: 2
  })).catch(error => { faceTask = null; throw error; }));
  return task.detect(image).faceLandmarks;
}

export async function portraitMask(image, read) {
  const task = await (maskTask ??= files().then(wasm => ImageSegmenter.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: './assets/models/portrait.tflite', delegate: 'CPU' },
    runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false
  })).catch(error => { maskTask = null; throw error; }));
  // MediaPipe releases the underlying mask buffers when the callback returns.
  task.segment(image, result => read(result.confidenceMasks));
}

export function releaseVision() {
  for (const task of [faceTask, maskTask]) task?.then(model => model.close()).catch(() => {});
  faceTask = maskTask = null;
}

export function faceFrame(points, width, height) {
  const pt = index => ({x: points[index].x * width, y: points[index].y * height});
  const left = pt(234), right = pt(454), eyeL = pt(33), eyeR = pt(263);
  const angle = Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x);
  return {
    x: (left.x + right.x) / 2, y: (left.y + right.y) / 2,
    width: Math.hypot(left.x - right.x, left.y - right.y),
    height: Math.hypot(pt(10).x - pt(152).x, pt(10).y - pt(152).y), angle
  };
}

// Removes the old silhouette against a neutral studio backdrop. Face, skin,
// clothes and accessories come entirely from the customer's original photo.
export function isolatePortrait(photo, masks) {
  const keep = masks.slice(2).map(mask => mask.getAsFloat32Array());
  const matte = document.createElement('canvas');
  matte.width = masks[0].width;
  matte.height = masks[0].height;
  const context = matte.getContext('2d');
  const alpha = context.createImageData(matte.width, matte.height);
  for (let i = 0; i < keep[0].length; i++) {
    const confidence = keep.reduce((sum, channel) => sum + channel[i], 0);
    alpha.data[i * 4 + 3] = 255 * Math.min(1, Math.max(0, (confidence - .12) / .76));
  }
  context.putImageData(alpha, 0, 0);
  const layer = document.createElement('canvas');
  layer.width = photo.width;
  layer.height = photo.height;
  const ctx = layer.getContext('2d');
  ctx.drawImage(photo, 0, 0);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(matte, 0, 0, layer.width, layer.height);
  ctx.globalCompositeOperation = 'destination-over';
  const tint = ctx.createLinearGradient(0, 0, layer.width, layer.height);
  tint.addColorStop(0, '#e4d6c9');
  tint.addColorStop(1, '#af9d90');
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, layer.width, layer.height);
  ctx.globalCompositeOperation = 'source-over';
  return { base: layer, matte };
}

// Warp just the inner edge of a photographic hair layer towards the visible
// forehead. Sampling along rays keeps flyaways and the outer silhouette fixed.
export function blendHairline(hair, matte, face) {
  const ctx = hair.getContext('2d', {willReadFrequently:true});
  const w = hair.width, h = hair.height;
  const rgba = ctx.getImageData(0, 0, w, h);
  const src = rgba.data, dst = new Uint8ClampedArray(src);
  const mc = matte.getContext('2d'), mw = matte.width, mh = matte.height;
  const skin = mc.getImageData(0, 0, mw, mh).data;
  const rays = 360, radius = face.height * .94;
  const start = new Float32Array(rays), end = new Float32Array(rays);
  const gaps = new Float32Array(rays);
  const cx = face.x, cy = face.y + face.height * .03;
  const tau = Math.PI * 2;
  for (let a=0; a<rays; a++) {
    const rad = a/rays*tau, vx = Math.cos(rad), vy = Math.sin(rad);
    const downward = Math.sin(rad-face.angle);
    if (downward > .65) continue;
    let lastSkin = 0, firstHair = 0, lastHair = 0;
    for (let r=2; r<radius; r+=2) {
      const x=Math.round(cx+vx*r), y=Math.round(cy+vy*r);
      if (x<0 || x>=w || y<0 || y>=h) break;
      const m=(Math.floor(y*mh/h)*mw+Math.floor(x*mw/w))*4+3;
      if (!firstHair && skin[m]>170) lastSkin=r;
      const alpha=src[(y*w+x)*4+3];
      if (alpha>185 && !firstHair) firstHair=r;
      if (alpha>95) lastHair=r;
    }
    if (!firstHair || lastSkin < face.width*.16 || lastHair-firstHair<3) continue;
    start[a]=firstHair; end[a]=lastHair;
    const sideFalloff = Math.min(1, (.65 - downward) / .42);
    gaps[a]=sideFalloff * Math.min(face.width*.25, Math.max(0,firstHair-lastSkin+2));
  }
  // Smooth across adjacent rays so individual curls do not produce radial seams.
  for (const values of [gaps, start, end]) {
    const raw = values.slice();
    for (let i=0;i<rays;i++) {
      if (!raw[i]) continue;
      let sum=0, weight=0;
      for (let n=-3;n<=3;n++) {
        const v=raw[(i+n+rays)%rays], k=4-Math.abs(n);
        if (v) { sum+=v*k; weight+=k; }
      }
      values[i]=sum/weight;
    }
  }
  const x0=Math.max(0,Math.floor(cx-radius)), x1=Math.min(w-1,Math.ceil(cx+radius));
  const y0=Math.max(0,Math.floor(cy-radius)), y1=Math.min(h-1,Math.ceil(cy+radius));
  for (let y=y0;y<=y1;y++) for (let x=x0;x<=x1;x++) {
    const dx=x-cx, dy=y-cy, r=Math.hypot(dx,dy);
    if (r<1 || r>radius) continue;
    const a=(Math.atan2(dy,dx)/tau+1)*rays, k=Math.floor(a)%rays, j=(k+1)%rays, t=a-Math.floor(a);
    const shift=gaps[k]*(1-t)+gaps[j]*t;
    if (shift<1) continue;
    const inner=start[k]*(1-t)+start[j]*t-shift, outer=end[k]*(1-t)+end[j]*t;
    if (r < inner-4 || r>=outer || outer<=inner) continue;
    const sampleR=r+shift*Math.min(1,(outer-r)/(outer-inner));
    const sx=cx+dx*sampleR/r, sy=cy+dy*sampleR/r;
    const ix=Math.floor(sx), iy=Math.floor(sy);
    if (ix<0 || iy<0 || ix>=w-1 || iy>=h-1) continue;
    const fx=sx-ix, fy=sy-iy, pos=(iy*w+ix)*4, out=(y*w+x)*4;
    for (let ch=0;ch<4;ch++) {
      const o=pos+ch;
      dst[out+ch]=(src[o]*(1-fx)+src[o+4]*fx)*(1-fy)+(src[o+w*4]*(1-fx)+src[o+w*4+4]*fx)*fy;
    }
  }
  ctx.putImageData(new ImageData(dst,w,h),0,0);
}
