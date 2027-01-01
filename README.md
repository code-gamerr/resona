# Resona — Art for every sense

**Live app:** https://code-gamerr.github.io/resona/

Resona is a browser gallery and creative studio that translates images into sound, spoken descriptions, contour maps, and tactile 3D reliefs. It was created for InnovArt 2027 by Arnav Singh, a CS student and AI engineer (Team Lumen).

## Features

- **Listen:** a left-to-right scan turns an image into stereo music. Higher regions produce higher notes; brightness can drive pitch instead. Color determines timbre. Choose among four scales and adjust tempo and texture.
- **Explore:** use a pointer, touch, or keyboard to hear and read a description of each of 128 regions. Optional speech reads descriptions aloud.
- **Discover:** search, filter, and save 35 real public-domain paintings and prints, or sort by visual similarity to the current work.
- **Make it tactile:** adjust and download a printable STL relief or SVG contour sheet. A raised marker indicates the top-left corner.
- **Color access:** approximate simulations and color enhancement for protanopia, deuteranopia, and tritanopia.
- **Create:** paint by pointer or keyboard, hear every stroke, trace the current artwork, and send the resulting image to the explorer.
- **Bring your own image:** open a PNG, JPEG, or WebP file up to 15 MB. Images are processed locally.
- **Export:** WAV, MIDI, STL, SVG, PNG, and a region-by-region text guide.
- **Learn:** listen to demonstrations of the sound mapping and take a short listening quiz.

## Run locally

No build step or frontend dependencies are required.

```sh
python3 -m http.server 8000
```

Open http://localhost:8000. Serve over HTTP rather than opening the file directly, because the app uses JavaScript modules and fetches its collection data.

## Keyboard controls

| Location | Keys | Action |
| --- | --- | --- |
| Artwork | Arrow keys | Move between regions |
| Artwork | Home / End | Jump to the first or last column |
| Artwork | Space | Play or stop music |
| Artwork | Enter | Speak the selected region |
| Studio | Arrow keys | Move the brush |
| Studio | Space / Enter | Paint a dab |
| Studio | Shift + arrow keys | Draw a line |
| Anywhere | Escape | Stop music and speech |

## How it works

The browser draws each image onto a canvas and measures color, luminance, and brightness gradients. A 16 × 8 grid provides the musical sequence. In each column, Resona selects up to three distinctive regions. Notes are quantized to the chosen musical scale and panned according to horizontal position.

Museum palettes are computed with k-means clustering. Similar works are ranked by comparing their palettes, brightness, contrast, and detail. The relief generator combines smoothed brightness and edges into a closed triangular mesh.

## Tests

```sh
npm test
```

The Node.js test suite (Node 18 or later) checks collection integrity, analysis, sonification, color transforms, exports, and the closed relief mesh.

To run the optional browser tests, install Playwright for Python, start the local server on port 8765, and run:

```sh
python3 tests/browser_test.py http://localhost:8765/
```

Set `CHROME_PATH` to use a specific Chrome executable.

## Data and privacy

The collection was retrieved on 1 January 2027 from the [Cleveland Museum of Art Open Access API](https://openaccess-api.clevelandart.org/). Only works marked CC0 were included. Each entry in `data/artworks.json` links to its museum record and original image and stores checksums. Images were resized for web delivery.

To refetch the collection, install Python packages Pillow, NumPy, and scikit-learn, then run `python3 scripts/fetch_art.py`.

No account, analytics, or external font service is used. Uploaded images never leave the device. Saved favorites and the contrast preference are stored in local browser storage. Spoken descriptions use the browser's speech synthesis; Resona prefers locally installed English voices, but some browsers may use an online voice if no local voice is available.

## Limitations

Descriptions report measurable visual properties; they do not identify objects or interpret the meaning of an artwork. Color-vision transformations are approximations, not clinical simulations. The app has not yet been evaluated in a formal study with blind or low-vision participants.

## License

Code: MIT. Museum images and metadata: CC0 1.0.
