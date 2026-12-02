# Single Salon Hairstyle Try On Plan

## Goal

Build a photo based hairstyle try on tool for **one salon**. Customers use a salon tablet or their own phone while on site to take or upload a photo, preview hairstyles the salon offers, and show a preferred style to a stylist. The preview uses prepared transparent hairstyle images, face alignment, and compositing. It uses **no generative AI**.

Face landmarks and hair segmentation can use pre trained, non generative computer vision models. If the requirement is no machine learning of any kind, use manual positioning and masking instead.

## Customer journey

1. Open the tool on the salon tablet or scan a QR code with a phone.
2. Read a short photo privacy notice; take or upload a front facing photo.
3. Follow guidance for one visible face and even lighting; retake if needed.
4. Browse salon approved hairstyles by length, texture, or service.
5. Try a style, adjust its position and size, then compare two options.
6. Show the chosen style and service details to a stylist. Download or share only by explicit customer action.
7. Tap **Finish** to clear the shared tablet; an idle timer also resets it.

## First release

| Area | Scope |
| --- | --- |
| Devices | Responsive installable web app for a salon tablet and modern phones. |
| Photo | Camera, upload, crop, retake, and basic quality guidance. |
| Try on | Front facing still photo, 10 to 20 styles, automatic initial placement, and manual drag, scale, and rotate. |
| Catalog | Salon managed style name, image, length, texture suitability, service description, and optional price or time range. |
| Consultation | Before and after toggle, side by side comparison, and a style card for the stylist. |
| Privacy | Device side processing by default, no customer account, explicit export, visible reset, and idle reset. |
| Staff setup | Versioned catalog file and asset folder for one salon; no tenant accounts or tenant database. |

Defer live video, side views, realistic recoloring, booking, payments, and personalized recommendations until the photo flow has been tested in the salon.

## Preview method

1. Normalize photo size and orientation in the browser.
2. Detect the face, eyes, temples, forehead, and head tilt. [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker) is a possible device side implementation.
3. Optionally identify the customer's existing hair for better layering. [MediaPipe Image Segmenter](https://developers.google.cn/edge/mediapipe/solutions/vision/image_segmenter) includes hair segmentation models.
4. Position a pre cut transparent hairstyle image using stored anchor points. Render it on a canvas with soft edges and appropriate face occlusion.
5. Let the customer correct placement. If face detection or masking fails, fall back to manual positioning.

The preview is a consultation aid. A front photo cannot show the back or sides, and actual results depend on existing length, density, texture, and the stylist's assessment.

## Hairstyle assets

- Begin with 10 to 20 styles the salon can deliver, using salon owned or properly licensed photos.
- Prepare clean transparent cutouts at a consistent front angle and lighting. Make variants where a different parting or head shape materially changes the fit.
- Store anchor points, scale limits, category, and service details alongside each asset.
- Have stylists approve the images and confirm that each depicts a service they offer.

Asset quality is a major visual constraint. Poor cutouts or mismatched angles will remain obvious even when face alignment is accurate.

## Architecture and privacy

- Use an installable responsive web app. Browser camera access requires user permission and a secure context such as HTTPS; see [MDN camera documentation](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).
- Run landmark detection, masking, and rendering on the device. Hold the photo in memory for the active session; do not upload it by default.
- Cache app assets and models for reliable in salon use. A service worker can support offline resources; verify actual behavior on the chosen devices. See [MDN offline PWA guidance](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation).
- Start with a versioned catalog file and asset folder. Add a staff editor only if updates become frequent enough to justify it.
- On the shared tablet, clear photos and results on **Finish** and after an agreed idle interval. Make any save or share action deliberate.

## Delivery phases

| Phase | Work | Exit check |
| --- | --- | --- |
| 1. Confirm needs | Choose target devices, branding, first styles, asset rights, and customer photo policy. | Salon approves the device list and initial catalog. |
| 2. Visual prototype | Build capture or upload, one overlay, and manual positioning. Test varied hair, face shapes, skin tones, glasses, and lighting. | Stylists find the preview useful for consultation. |
| 3. MVP | Add landmarks, optional hair mask, catalog, comparison, responsive layout, and reset. | A customer completes the flow without an account. |
| 4. Pilot | Run supervised sessions and record fit failures and confusing steps without retaining photos by default. | Staff can run sessions independently. |
| 5. Launch | Set up secure hosting, tablet, QR code, catalog update process, and support checklist. | Camera, export, reset, and privacy behavior pass on target devices. |

A working estimate is **4 to 6 weeks for a small team**, assuming hairstyle assets and salon review time are available. Revisit this after the visual prototype; asset production and device testing may drive the schedule.

## Acceptance criteria

- A customer can reach a first preview in about two minutes on the salon's target devices.
- A customer can retake the photo and fix placement without staff help.
- Every catalog style is salon approved and shows a service the stylist can identify.
- Finishing or idle timeout clears the previous customer's photo and preview from the shared tablet.
- No photo is uploaded or retained without a clear customer initiated action.
- Manual placement keeps the tool usable when detection or masking fails.

## Decisions before implementation

1. Which tablet and browsers will the salon use? Should phone access work outside the salon?
2. Does “without AI” mean no generative AI only, or no machine learning at all?
3. Who will supply and approve the hairstyle cutouts?
4. Should customers download or share results, or only show them to a stylist?
5. What idle reset interval should the shared tablet use?
