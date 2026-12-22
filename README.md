![Denobo Studio: haz mashups con tus canciones](docs/cabecera.png)

# Denobo Studio

Denobo separa cada canción en **voz, batería, bajo y melodía** y te deja juntarlas como quieras: la voz de una con la música de otra, dos estribillos seguidos o lo que se te ocurra. Es un programa para Windows, gratis y de código abierto, y tus canciones no salen de tu PC.

**[Descargar para Windows](https://github.com/bernatlol/denobo/releases/latest)** · [denobo.bernat.lol](https://denobo.bernat.lol) · [Qué hay de nuevo](CAMBIOS.md)

![El Montaje: las piezas de dos canciones en una línea de tiempo](web/denobo/capturas/montaje.webp)

## Tres maneras de hacer un mashup

| | |
|---|---|
| **Directo** | Tocas como un DJ. Una canción en cada lado, y el teclado para poner, quitar y repetir trozos. Todo entra a tiempo aunque pulses un poco antes o después. |
| **Simple** | Eliges dos canciones y Denobo monta el mashup. Escucha qué partes encajan y decide la velocidad, el tono y las entradas. |
| **Montaje** | Colocas cada trozo donde quieres: arrastras, cortas, subes y bajas el volumen, y pones transiciones con un clic. |

Es el mismo mashup en los tres. Puedes empezar en Simple y terminarlo a mano en el Montaje.

<table>
<tr>
<td><img src="web/denobo/capturas/directo.webp" alt="El modo Directo, con una canción en cada plato"></td>
<td><img src="web/denobo/capturas/simple.webp" alt="El modo Simple, con un mashup hecho por Denobo"></td>
</tr>
</table>

Además:

- **Encuentra solo** el ritmo, el tono y las partes de cada canción (intro, verso, estribillo…), aunque la canción cambie de velocidad.
- **Te dice qué canciones encajan** y te propone velocidad y tono. Tú decides si le haces caso.
- **Exporta** en WAV o MP3, y en vídeo con el mashup moviéndose.

## Instalarlo

1. Descarga `Denobo-Studio.exe` de [la última versión](https://github.com/bernatlol/denobo/releases/latest) y ábrelo.
2. La primera vez, Denobo te pregunta con qué separar las canciones y lo descarga:

| | Para quién | Descarga | Ocupa |
|---|---|---|---|
| **Ligera** | Cualquier PC. Cada canción nueva tarda varios minutos | unos 550 MB | unos 840 MB |
| **Completa** | PC con tarjeta NVIDIA de la serie GTX 16, RTX 20 o posterior. Mucho más rápida | unos 3,2 GB | unos 4,8 GB |

Las dos hacen lo mismo, y puedes cambiar cuando quieras en **Ajustes › Descargas**. Después ya no hace falta internet.

**Si Windows avisa** («Windows protegió su PC») es porque el programa es nuevo y no lleva una firma de pago. Pulsa *Más información* y *Ejecutar de todas formas*. Hazlo solo si lo has descargado de aquí. Algunos antivirus también se paran a mirarlo la primera vez.

Hace falta Windows 10 u 11 de 64 bits.

## Tus canciones y tu privacidad

- No hay cuenta, ni registro, ni estadísticas. El programa solo se conecta a internet para descargar lo de arriba, cuando se lo pides.
- Las canciones las pones tú. Denobo no las busca ni las descarga, y aquí no se aceptan cambios que lo hagan.
- Usa música que tengas derecho a usar. Compartir un mashup puede necesitar el permiso de quien hizo las canciones.

## Cómo está hecho

| Carpeta | Qué hay |
|---|---|
| [`app/`](app) | La pantalla y el motor de sonido: React, TypeScript y Web Audio |
| [`servidor/`](servidor) | Lo que separa y analiza las canciones: Python, FastAPI y PyTorch. Solo escucha en tu propio PC |
| [`windows/`](windows) | La ventana (`Denobo.exe`), el montaje y el instalador. Está explicado en [`windows/LEEME.md`](windows/LEEME.md) |
| [`web/`](web/denobo) | La página denobo.bernat.lol |

Para arrancarlo desde el código, sigue [**docs/DESARROLLO.md**](docs/DESARROLLO.md).

Separar la música es cosa de [Demucs](https://github.com/facebookresearch/demucs) (con [audio-separator](https://github.com/nomadkaraoke/python-audio-separator)); el ritmo, de [beat_this](https://github.com/CPJKU/beat_this); el tono, de [essentia.js](https://mtg.github.io/essentia.js/), y cambiar la velocidad sin estropear el sonido, de [signalsmith-stretch](https://signalsmith-audio.co.uk/code/stretch/). Sin ellos no habría Denobo.

## Ayudar

¿Algo falla o se te ocurre una mejora? [Abre un aviso](https://github.com/bernatlol/denobo/issues) y cuenta qué hacías y qué pasó. Para un cambio grande en el código, abre antes un aviso y lo hablamos. No subas canciones ni enlaces para descargarlas.

## Licencia

El código de Denobo es libre, con la licencia [AGPL 3 o posterior](LICENSE): puedes usarlo, cambiarlo y compartirlo, y si repartes una versión tuya, su código tiene que estar también a la vista. Las piezas de otros y sus licencias están en [TERCEROS.md](TERCEROS.md). Los modelos de Demucs no tienen una licencia clara para uso comercial.

---

**In English:** Denobo Studio is a free, open-source Windows app for making mashups. It splits your songs into vocals, drums, bass and melody on your own PC, then lets you mix them live, on a timeline or automatically. The app and its docs are in Spanish for now.
