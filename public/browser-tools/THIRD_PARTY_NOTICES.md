# Browser image tool assets

Image pixels are processed in the user's browser. These assets load when their tool is used.

| Asset | Source | License |
| --- | --- | --- |
| `/models/background-remover/runtime/*` | ONNX Runtime Web, copied from the RemoveBG project | MIT |
| `/models/background-remover/u2netp.onnx` | U2Netp, copied from the RemoveBG project | See `/models/background-remover/NOTICE.txt` |
| MI-GAN CDN model | MI-GAN, loaded from the Seed Imagine project’s original CDN | MIT |
| `/workers/background-remover.js` | RemoveBG project browser worker | Project source license |
| `/workers/image-cleanup.js` | Seed Imagine project browser worker | Project source license |

The upscaler uses the browser Canvas API, copied from the Upscayl project's `browser-image-upscaler.ts`, and does not load a neural network model.
