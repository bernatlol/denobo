# Lo que Denobo usa de otros

El código de Denobo es libre, con la licencia [AGPL 3 o posterior](LICENSE). Estas son las piezas de otras personas que lleva o que descarga, tal como las publican. Solo una lleva cambios: signalsmith-stretch, con tres arreglos que están explicados en [`app/scripts/parchear-stretch.mjs`](app/scripts/parchear-stretch.mjs).

## Lo que viene en el instalador

Los textos completos van en la carpeta `licencias`, al lado de `Denobo.exe`. Los de las librerías de Python, además, en la carpeta de cada una (`motor\python\Lib\site-packages\<nombre>.dist-info`).

| Qué | Para qué | Licencia |
|---|---|---|
| [Python 3.11](https://www.python.org) | El servidor | PSF |
| [FFmpeg](https://ffmpeg.org) (compilado por [gyan.dev](https://www.gyan.dev/ffmpeg/builds/)) | Leer y guardar audio y vídeo | GPL 3 |
| [Node.js](https://nodejs.org) | Calcular el tono con essentia.js | MIT y otras |
| [essentia.js](https://mtg.github.io/essentia.js/) | Saber en qué tono está cada canción | AGPL 3 |
| [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) | La ventana | La del SDK, tipo BSD |
| Visual C++ de Microsoft | Lo piden varias librerías | La de Microsoft, que permite repartirlas |
| [audio-separator](https://github.com/nomadkaraoke/python-audio-separator) | Separar cada canción | MIT |
| [beat_this](https://github.com/CPJKU/beat_this) | Encontrar el ritmo | MIT |
| [librosa](https://librosa.org), [NumPy](https://numpy.org), [SciPy](https://scipy.org), [scikit-learn](https://scikit-learn.org), [FastAPI](https://fastapi.tiangolo.com) y otras | El análisis y el servidor | ISC, BSD, MIT, Apache 2 |
| [python-soxr](https://github.com/dofuuz/python-soxr) y [libsndfile](https://libsndfile.github.io/libsndfile/) | Cambiar de frecuencia y leer audio | LGPL 2.1 |
| [certifi](https://github.com/certifi/python-certifi) y [tqdm](https://github.com/tqdm/tqdm) | Descargas seguras | MPL 2 |
| [signalsmith-stretch](https://signalsmith-audio.co.uk/code/stretch/) | Cambiar velocidad y tono sin estropear el sonido | MIT |
| [React](https://react.dev), [React Aria](https://react-spectrum.adobe.com/react-aria/), [Zustand](https://zustand.docs.pmnd.rs), [Immer](https://immerjs.github.io/immer/), [Zod](https://zod.dev) | La pantalla | MIT, Apache 2 |
| Inter, Figtree, Nunito, Rubik, Outfit, Lexend, JetBrains Mono, Pixelify Sans y Tiny5 | Las letras | SIL OFL 1.1 |

El instalador se hace con [Inno Setup](https://jrsoftware.org/isinfo.php).

## Lo que Denobo descarga cuando se lo pides

No está ni en el instalador ni en este repositorio. Lo baja tu PC, directamente de la web de sus autores, y se comprueba que ha llegado igual.

| Qué | De dónde | Licencia |
|---|---|---|
| [PyTorch](https://pytorch.org) | download.pytorch.org | BSD |
| Las librerías de NVIDIA que lleva PyTorch, solo en la versión completa | download.pytorch.org | [La de CUDA, de NVIDIA](https://docs.nvidia.com/cuda/eula/index.html) (no es libre) |
| Los modelos de [Demucs](https://github.com/facebookresearch/demucs) (`htdemucs_ft`) | dl.fbaipublicfiles.com, de Meta | **Sin licencia clara**: el código de Demucs es MIT, pero sus autores publicaron los modelos para investigación |
| El modelo de [beat_this](https://github.com/CPJKU/beat_this) | cloud.cp.jku.at, de sus autores | MIT |

Si vas a usar Denobo para algo comercial, mira antes la situación de los modelos de Demucs.

## Permiso adicional

Como permiso adicional de la sección 7 de la AGPL, puedes juntar el código propio de Denobo con las librerías CUDA y cuDNN de NVIDIA, y repartir el resultado. Vale para el código de Denobo, no para el de otros.
