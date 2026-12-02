# Atelier hairstyle fitting room

A photo try-on app powered by Grok Imagine image editing. It sends the client's chosen portrait and one selected, salon hairstyle reference to xAI only after the client presses **Send photo to Grok**. The API key stays in the server process. The xAI service receives the two images and the result is held only in this browser session.

## Start with your xAI key

Use Node.js 20 or later. In the project folder, provide your xAI API key to the server and start it:

```sh
XAI_API_KEY=your_key_here node server.js
```

Open http://localhost:8000. To use a different port, set `PORT`. Do not put the API key in app.js, HTML, or any browser setting. If the key is absent, the photo workflow stays available and the Grok button explains how to enable image generation.

The live site needs HTTPS for camera access on other devices. Localhost is accepted as a secure context by modern browsers. The offline cache includes the app and catalog. Grok generation itself requires internet access and xAI account credits.

## Try a look

1. Choose **Try a studio portrait** for a prepared example or **Use my photo** to upload or capture a portrait.
2. Frame a forward-facing head and shoulders, then open the style library.
3. Select a cut and press **Send photo to Grok**. This action sends the cropped portrait and the selected reference image to xAI. Each try-on can incur an API charge.
4. Compare generated looks, show your stylist the selected result, or explicitly download it.
5. Finish, navigate away, or wait five minutes to clear the photo, generated results, and camera stream.

The local photo-fitting renderer remains available while browsing styles and serves as a preview before generation. Generated results replace the overlay with Grok's edited portrait.

## xAI request

The server calls `POST https://api.x.ai/v1/images/edits` with model `grok-imagine-image-2.0`, the client portrait and selected cut as ordered base64 image inputs, and a prompt that preserves the client's face, pose, clothing and scene. It retrieves a temporary image URL from xAI and returns the bytes directly to the browser. The server does not store the API key, customer images, or generated output. Production deployments should use a private environment secret and HTTPS.

## Hairstyle library and image credits

The ten cutouts in [catalog.json](catalog.json) were extracted from Pexels portraits with MediaPipe's portrait segmentation model. Each style includes a measured face frame, cutout, preview thumbnail, service description, and source page. Replace these examples and salon service details with salon-approved imagery before accepting consultations. The [Pexels license](https://www.pexels.com/license/) covers the reference photography. The featured portrait uses [Pexels image 415829](https://www.pexels.com/photo/415829/).

## Local vision assets

The pre-generated fitting preview uses MediaPipe Face Landmarker for temple span, face height and head tilt. The optional studio backdrop uses MediaPipe Selfie Multiclass. Both models and the WebAssembly runtime ship locally. The models are never sent to xAI. Their upstream download pages are [Face Landmarker](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) and [Selfie Multiclass](https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite). MediaPipe Tasks license: [vendor/vision/LICENSE](vendor/vision/LICENSE). Instrument Serif and DM Sans fonts and their licenses live in assets/type.

Grok edits are generative and may change details outside the hair despite the preservation prompt. Review each result with the client before using it as a consultation reference.
