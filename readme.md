# Angel Nails - Static Website

Simple, modern 3-page website for Angel Nails at Roxy Square, Singapore.
Built with plain HTML, CSS, and minimal JavaScript.

## Pages
- `index.html` - Home (hero, quick info, popular services, gallery, reviews, location)
- `services.html` - Services & prices menu
- `contact.html` - Contact details and map

## Assets
- `styles.css` - Global styles and layout
- `script.js` - Navigation toggle, hero chip interactions, gallery modal, mobile gallery toggle
- `landing.css` - Home page only: scroll choreography (reveals, pinned "Perfect for" fan, booking stepper, kinetic text band, card tilt)
- `landing-motion.js` - Home page only: drives the scroll animations and lazy-loads the 3D stage
- `landing-scene.js` - Home page only: Three.js stage (3D press-on nails, pearls, glitter) whose formations follow the scroll. Three.js is bundled locally in vendor/three.min.js (`three@0.187.0`)
- `Assets/Samples/` - Gallery images (1.jpg–12.jpg)

## Key Links
- WhatsApp: `https://wa.me/6596363537`
- Call: `tel:+6596363537`
- Directions: Google Maps search for Roxy Square
- Reviews: `https://g.page/r/CQoE1DGoEiIeEBM/review`

## Customization
Replace or adjust the following directly in the HTML:
- Address / unit number
- Opening hours
- Service prices
- Gallery images (swap `Assets/Samples/*.jpg`)
- Review text
- Google Maps iframe embed

## Home page motion & 3D
- The home loader estimates progress between font, visible image and scene milestones. It reaches 100% when the opening view or its fallback is ready. A 4.5-second timeout releases the page if an asset stalls.
- The hero shows five almond press-ons. Scrolling brings in the other five and paints the swatch fan. Edit the `wear` and `paint` finishes in `NAILS` in `landing-scene.js` to change the set.
- On desktop the 3D stage blends between the formations named by `data-scene` as you scroll.
- On narrow or short screens the canvas moves between the hero, swatch fan and About illustrations. The fan opens as it enters the viewport and the full “Perfect for” list scrolls normally.
- Elements with `data-anchor="..."` tell a formation where to sit, so the 3D follows the responsive layout.
- Reduced motion disables the choreography. If WebGL is unavailable or Data Saver is on, the page skips the 3D scene.

## Local Preview
Serve the folder (the home page uses ES modules), e.g. `python3 -m http.server`, then open `http://localhost:8000/`.


