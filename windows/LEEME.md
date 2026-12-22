# La aplicación de Windows de Denobo Studio

Esto es para montar la aplicación desde el código; para usarla basta [el instalador](../README.md#instalarlo). Antes hay que tener todo lo de [docs/DESARROLLO.md](../docs/DESARROLLO.md).

`Denobo.exe` abre el estudio en su propia ventana. Al lado va la carpeta `motor`, con todo lo que necesita.

## Montarla

```
cd app; npx vite build
servidor\.venv\Scripts\python.exe windows\construir.py --datos C:\ruta\a\los\datos
```

- Sale en `windows/salida/Denobo Studio/`, que está fuera de git.
- `--datos` escribe `datos.txt` junto al programa. Sin él, cada usuario tiene los suyos en `%LOCALAPPDATA%\Denobo Studio`, y lo exportado va a `Música\Denobo Studio`.
- `--solo-ventana` solo vuelve a compilar `Denobo.exe`.
- Los archivos grandes van con enlaces duros: aquí la carpeta casi no ocupa aunque diga 6 GB. Para llevarla a otro disco, `--copiar`.
- Ciérrala antes de montarla otra vez.
- Hacen falta tres archivos de Microsoft en `windows/webview2/`: `Microsoft.Web.WebView2.Core.dll`, `Microsoft.Web.WebView2.WinForms.dll` y `WebView2Loader.dll` (x64). Son del paquete `Microsoft.Web.WebView2` (versión 1.0.3856.49) y pywebview también los trae.

## El instalador

```
servidor\.venv\Scripts\python.exe windows\construir.py --base
& "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe" windows\instalador\denobo.iss
```

- **La base** es el programa sin el motor de IA (PyTorch) ni los modelos. Sale en `windows/salida/Denobo Studio base/`. El instalador, en `windows/salida/Denobo-Studio-<versión>.exe`.
- Su pantalla se dibuja en `windows/instalador/dibujo.html`. Tras cambiarla: `node windows/instalador/dibujar.mjs`, que saca los PNG de `img/` a cada tamaño de pantalla de Windows. El código de `denobo.iss` los coloca encima del asistente de Inno, cuyos botones siguen debajo.
- Se instala por usuario, en `%LOCALAPPDATA%\Programs\Denobo Studio`, sin administrador. Al actualizar se conserva lo descargado (`partes`). Al desinstalar se quita, pero no se tocan las canciones ni los mashups.

## Lo que descarga Denobo

- La primera vez (y en Ajustes › Descargas) se elige el motor: el de procesador o el de NVIDIA. Lo baja el servidor (`servidor/estudio/partes.py`) de la web de sus autores, comprueba su huella SHA-256 y lo pone en `partes/<parte>-<versión>`, al lado del programa.
- Cambiar de motor con otro ya en uso necesita encender de nuevo el servidor: sale con el código 75 y `Denobo.exe` lo vuelve a encender. El motor que sobra se borra al arrancar.
- Si cambia la versión de PyTorch del servidor, cambian también las direcciones, las huellas y la versión de `PARTES`.

## La ventana sin barra de Windows

- `WM_NCCALCSIZE` quita solo el marco de arriba: los otros bordes, la sombra y colocarla a un lado siguen siendo de Windows.
- La cabecera de la pantalla lleva `app-region: drag`. Los botones y el borde de arriba mandan mensajes `ventana:…` (`app/src/ventana.ts` y `Orden` en `Denobo.cs`).
- Windows Forms recoloca la ventana al restaurarla y le suma una barra de título que no hay, así que crecería cada vez. `AlCambiarDeSitio` descarta ese segundo cambio.
- El tamaño de la interfaz es el zoom de WebView2. Lo recuerda `Denobo.exe` en `ventana.txt`.
- Solo puede haber un Denobo abierto por carpeta de datos.

## Qué hay dentro

| | |
|---|---|
| `Denobo.exe` | La ventana (`ventana/Denobo.cs`). Se compila con el compilador de C# que trae Windows. |
| `motor/python` | Python 3.11 oficial, tal cual, con sus librerías en `Lib/site-packages`. `python311._pth` hace que no mire ningún otro Python del PC. |
| `motor/servidor`, `motor/app` | El estudio. |
| `motor/herramientas` | ffmpeg y Node (para el tono). |
| `motor/modelos` | Los modelos de IA. No están en la base. |
| `partes` | Lo que ha descargado Denobo: el motor de IA y los modelos. |

## Los antivirus: qué no hay que hacer

Un programa legítimo de Python metido en un `.exe` (PyInstaller, un solo archivo) lo marcan varios antivirus por la forma, no por lo que hace. Por eso:

- **Nada de PyInstaller, Nuitka ni cx_Freeze**, ni de archivo único que se descomprime al abrirse, ni UPX.
- **Los archivos de otros, sin modificar**: así conservan su firma, y los que no la llevan siguen siendo los que se publican para todo el mundo.
- **`Denobo.exe`, pequeño y transparente**: con nombre, versión, icono y manifiesto; sin administrador, sin registro, sin arrancar con Windows y sin PowerShell ni `cmd` por detrás.
- **Lo que se descarga** son los paquetes oficiales de PyTorch y los modelos, con su huella comprobada: nada de programas (`.exe`) ni de servidores propios.
- **El servidor solo escucha en 127.0.0.1** y rechaza lo que venga de otra web.
- Cada vez que se compila, `Denobo.exe` es «nuevo» para los antivirus. Norton lo aísla y lo examina la primera vez, y puede tener el motor parado más de un minuto. También ha llegado a marcar una compilación de prueba como `IDP.Generic`, por su comportamiento, así que hay que probar cada versión un rato antes de publicarla. Por eso `construir.py` guarda el `.exe` y solo lo compila de nuevo si ha cambiado algo suyo.

Comprobarlo con Defender, aunque el PC use otro antivirus:

```
MpCmdRun.exe -Scan -ScanType 3 -File "...\Denobo.exe" -DisableRemediation
```

VirusTotal comparte todo lo que se sube: lo decide quien publica la versión.

## Cómo funciona

- Al abrir, mira si ya hay un Denobo en el 5170 **con los mismos datos** (`/api/vivo`). Si lo hay, lo usa. Si no, enciende el suyo, en el 5170 o en otro puerto libre.
- Al cerrar, avisa a la pantalla (`cerrar`), esta guarda lo pendiente (`guardarYa`) y contesta `cerrado`. Si en 4 segundos no contesta, se cierra igual.
- El servidor vigila a la ventana (`ESTUDIO_PADRE`) y se apaga con ella, aunque se cierre de golpe.
- `ventana.txt`, en la carpeta de datos, recuerda la posición y el tamaño de las cosas (Ctrl + y −).
- Para probarla por dentro: `$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9333'` antes de abrirla, y `node windows/pruebas/cdp.mjs "<expresión>" [captura.png] [--preparar]`.
- `windows/pruebas/foto-instalador.ps1` abre el instalador, le saca una foto y lo cierra. Con `-Instalar`, instala en la carpeta que se le diga y saca otras dos. Lanzarlo desde PowerShell: Git Bash cambia `/ESCRITORIO=no` por una ruta, y entonces la prueba pisa el icono del escritorio.

## Probar sin tocar los datos de verdad

- El servidor admite otra carpeta de datos y otro puerto: `ESTUDIO_DATOS` y `ESTUDIO_PUERTO`. Con una copia de los datos en el 5180, `npx vite --port 5181 --strictPort --mode prueba` (en `app/`) enseña la pantalla en desarrollo sobre esa copia.
- Instalar sin ventanas y en otra carpeta: `"...instalador.exe" /VERYSILENT /SUPPRESSMSGBOXES /ESCRITORIO=no /DIR="C:\ruta"`. Se quita con `unins000.exe /VERYSILENT`.
- **No vuelvas a montar `windows/salida/Denobo Studio` con la aplicación abierta:** lo primero que hace es borrar la carpeta. Si solo ha cambiado la pantalla, basta con copiar `app/dist` a `motor/app/dist`.
