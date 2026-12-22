# Arrancar Denobo desde el código

Para usar Denobo no hace falta nada de esto: [descarga el instalador](../README.md#instalarlo). Esta guía es para verlo por dentro o cambiarlo; lo que se le pide a un cambio está en [CONTRIBUTING.md](../CONTRIBUTING.md).

Está hecho y probado en Windows 11. El servidor y la pantalla no usan nada propio de Windows, pero en Linux y macOS no se han probado.

## Lo que hace falta

- **Python 3.11** (justo esa versión).
- **Node.js 24**.
- **ffmpeg** en el PATH. En Windows también vale el de `winget install Gyan.FFmpeg`.
- Unos 7 GB libres con NVIDIA, o unos 3 GB sin ella.

## 1. La pantalla

```
git clone https://github.com/bernatlol/denobo.git
cd denobo/app
npm ci
npx vite build
```

`npm ci` también prepara la copia de signalsmith-stretch que usa Denobo (`app/scripts/parchear-stretch.mjs`).

## 2. El servidor

```
cd ../servidor
py -3.11 -m venv .venv
```

PyTorch va primero, y depende del PC. Con una tarjeta **NVIDIA**:

```
.venv\Scripts\python -m pip install torch==2.11.0 torchaudio==2.11.0 torchvision==0.26.0 --index-url https://download.pytorch.org/whl/cu128
```

**Sin ella**:

```
.venv\Scripts\python -m pip install torch==2.11.0 torchaudio==2.11.0 torchvision==0.26.0 --index-url https://download.pytorch.org/whl/cpu
```

Y después, el resto:

```
.venv\Scripts\python -m pip install -r requirements.txt -c restricciones.txt
```

## 3. Encenderlo

En `servidor/`:

```
.venv\Scripts\python -m estudio
```

Abre **http://127.0.0.1:5170**. La primera canción tarda más, porque descarga los modelos de IA (unos 420 MB): los de Demucs, en `biblioteca/_modelos`, y el de beat_this, en la carpeta `.cache/torch` de tu usuario.

Tus canciones y tus mashups se guardan en `biblioteca/`, `proyectos/`, `entrada/` y `exportados/`, dentro del repositorio pero fuera de git. Para usar otra carpeta u otro puerto, pon antes `ESTUDIO_DATOS` y `ESTUDIO_PUERTO`.

## Cambiar la pantalla

Con el servidor encendido:

```
cd app
npm run dev
```

Se abre en http://localhost:5171 y se actualiza sola al guardar.

## Comprobar los cambios

```
cd app
npx tsc -p .
npx biome check src
npx vitest run
```

```
cd servidor
.venv\Scripts\python -m pytest
```

## Cómo se reparte

| | |
|---|---|
| `app/src/audio` | El motor de sonido: qué suena, cuándo y con qué volumen |
| `app/src/musica` | Velocidad, tono, parejas que encajan y el modo Simple |
| `app/src/proyecto` | El formato de un mashup y cómo se guarda |
| `app/src/pantallas` y `app/src/componentes` | Lo que se ve |
| `servidor/estudio/separar.py` | Separar cada canción en sus cuatro piezas |
| `servidor/estudio/analizar.py` y `ritmo_vivo.py` | El ritmo, el tono y las partes |
| `servidor/estudio/partes.py` | Las descargas de la aplicación de Windows |
| `servidor/estudio/main.py` | Lo que la pantalla le puede pedir al servidor |

Si cambias el formato de un mashup (`app/src/proyecto/modelo.ts`), los antiguos tienen que seguir abriéndose: lo nuevo, opcional o con su migración.

El código, los comentarios y la interfaz están en español.

## Hacer la aplicación de Windows y el instalador

Está en [`windows/LEEME.md`](../windows/LEEME.md).
