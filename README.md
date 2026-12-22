<p align="center">
  <img src="docs/cabecera.webp" width="100%" alt="Denobo Studio. Haz mashups con tus canciones">
</p>

<p align="center">
  <a href="https://github.com/bernatlol/denobo/releases/latest/download/Denobo-Studio.exe"><img src="docs/descargar.png" width="300" alt="Descargar para Windows"></a>
  &nbsp;
  <a href="https://denobo.bernat.lol"><img src="docs/web.png" width="300" alt="Ver la página, denobo.bernat.lol"></a>
</p>

<p align="center">
  Gratis · Windows 10 y 11 de 64 bits · Tus canciones no salen de tu PC<br>
  <a href="#instalarlo">Cómo se instala</a> · <a href="CAMBIOS.md">Qué hay de nuevo</a> · <a href="#in-english">In English</a>
</p>

<br>

## Dos canciones entran, una sale

Denobo separa cada canción en **voz, batería, bajo y melodía**. Con esas piezas pones la voz de una sobre la música de otra, juntas dos estribillos o lo que se te ocurra.

<img src="docs/como-funciona.webp" width="100%" alt="Animación: dos canciones se separan en voz, batería, bajo y melodía; la voz de una se junta con la música de la otra y el resultado sale en vídeo y en audio">

También encuentra el ritmo, el tono y las partes de cada canción, y te dice cuáles encajan entre sí. El resultado sale en MP3, WAV o vídeo.

<br>

## Tres maneras de hacerlo

### Directo: tocas como un DJ

Una canción en cada lado y el teclado para quitar y poner piezas, saltar de parte y añadir efectos. Todo entra a tiempo aunque pulses un poco antes o después.

<img src="docs/directo.webp" width="100%" alt="Modo Directo: dos canciones, una en cada lado, con sus piezas y sus partes en teclas">

### Simple: Denobo monta el primero

Eliges dos canciones y Denobo pone la velocidad, el tono, las partes y las transiciones. Si no te convence, le pides otra versión o cambias solo una parte.

<img src="docs/simple.webp" width="100%" alt="Modo Simple: un mashup ya montado que dice, parte por parte, de qué canción son la voz y la música">

### Montaje: cada trozo donde quieras

Arrastras, cortas, subes y bajas el volumen y pones transiciones con un clic. Aquí se abre también lo que grabas en Directo y lo que sale de Simple, para rematarlo.

<img src="docs/montaje.webp" width="100%" alt="Modo Montaje: las piezas de dos canciones colocadas en una línea de tiempo">

<br>

## Instalarlo

1. [Descarga `Denobo-Studio.exe`](https://github.com/bernatlol/denobo/releases/latest/download/Denobo-Studio.exe) y ábrelo. No pide permisos de administrador.
2. La primera vez, Denobo te pregunta con qué separar las canciones y lo descarga:

| | Para quién | Descarga | Ocupa |
|---|---|---|---|
| **Ligera** | Cualquier PC. Cada canción nueva tarda varios minutos | unos 550 MB | unos 840 MB |
| **Completa** | PC con tarjeta NVIDIA de la serie GTX 16, RTX 20 o posterior. Mucho más rápida | unos 3,2 GB | unos 4,8 GB |

Las dos hacen lo mismo y puedes cambiar cuando quieras en **Ajustes › Descargas**. Después ya no hace falta internet.

> **Si Windows avisa** («Windows protegió su PC»), es porque el programa es nuevo y no lleva una firma de pago. Pulsa *Más información* y *Ejecutar de todas formas*. Hazlo solo si lo has descargado de aquí. Algunos antivirus también se paran a mirarlo la primera vez.

Denobo está en sus primeras versiones. Todavía no se ha probado en un Windows recién instalado ni en un PC sin tarjeta NVIDIA, y la descarga completa no se ha probado desde internet con este instalador. Si algo te falla, [cuéntalo](https://github.com/bernatlol/denobo/issues/new/choose).

## Tus canciones y tu privacidad

- **Tus canciones no salen de tu PC.** Se separan y se analizan ahí.
- **No hay cuenta, registro ni estadísticas.** Denobo solo se conecta a internet para descargar lo que separa las canciones, cuando tú se lo pides.
- **Las canciones las pones tú.** Denobo no las busca ni las descarga, y aquí no se aceptan cambios que lo hagan.
- Usa música que tengas derecho a usar. Compartir un mashup puede necesitar el permiso de quien hizo las canciones.

## Cómo está hecho

Una pantalla web y un servidor que solo escucha en tu propio PC, dentro de una ventana de Windows.

| Carpeta | Qué hay | Con qué |
|---|---|---|
| [`app/`](app) | La pantalla y el motor de sonido | TypeScript, React y Web Audio |
| [`servidor/`](servidor) | Lo que separa y analiza las canciones | Python, FastAPI y PyTorch |
| [`windows/`](windows) | La ventana y el instalador | C#, WebView2 e Inno Setup |
| [`web/`](web/denobo) | La página denobo.bernat.lol | Un solo HTML |

Separar la música es cosa de [Demucs](https://github.com/facebookresearch/demucs) (con [audio-separator](https://github.com/nomadkaraoke/python-audio-separator)); el ritmo, de [beat_this](https://github.com/CPJKU/beat_this); el tono, de [essentia.js](https://mtg.github.io/essentia.js/), y cambiar la velocidad sin estropear el sonido, de [signalsmith-stretch](https://signalsmith-audio.co.uk/code/stretch/). Sin ellos no habría Denobo.

Para arrancarlo desde el código, [**docs/DESARROLLO.md**](docs/DESARROLLO.md). Para montar la aplicación de Windows, [windows/LEEME.md](windows/LEEME.md).

## Ayudar

¿Algo falla o se te ocurre una mejora? [Abre un aviso](https://github.com/bernatlol/denobo/issues/new/choose); no hace falta saber programar. Si quieres cambiar el código, empieza por [CONTRIBUTING.md](CONTRIBUTING.md). Los problemas de seguridad se avisan [en privado](SECURITY.md).

## Licencia

El código de Denobo es libre, con la licencia [AGPL 3 o posterior](LICENSE): puedes usarlo, cambiarlo y compartirlo, y si repartes una versión tuya, su código tiene que estar también a la vista. Las piezas de otros y sus licencias están en [TERCEROS.md](TERCEROS.md). Los modelos de Demucs no tienen una licencia clara para uso comercial.

<sub>Los nombres de canciones que se ven en las imágenes son inventados.</sub>

---

## In English

**Denobo Studio** is a free, open-source Windows app for making mashups with songs you already have. It splits each one into vocals, drums, bass and melody on your own PC, finds its tempo, key and sections, and lets you combine them in three ways: live with your keyboard, on a timeline, or with an automatic first draft that you can then edit. Export to MP3, WAV or video.

- **[Download the installer](https://github.com/bernatlol/denobo/releases/latest/download/Denobo-Studio.exe)** · Windows 10 or 11, 64-bit. On first launch it downloads about 550 MB (any PC) or 3.2 GB (NVIDIA GTX 16, RTX 20 or later).
- No account and no analytics. Your songs never leave your computer, and Denobo does not search for or download music.
- The interface and the docs are **in Spanish only** for now.
- Built with TypeScript, React, Python and Demucs. Licensed under [AGPL 3 or later](LICENSE).
