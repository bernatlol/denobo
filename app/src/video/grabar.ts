// Grabar el vídeo del mashup sin depender de lo rápido que vaya el ordenador:
// 1. el sonido se mezcla como al exportar la canción (más rápido que en tiempo real);
// 2. cada fotograma se dibuja para su instante exacto (el fotograma n es el segundo n/fps del sonido),
//    así imagen y sonido van a tempo aunque el ordenador vaya cargado: solo tarda más;
// 3. el navegador comprime la imagen (WebCodecs, H.264) y el estudio lo junta con el sonido en un MP4 (ffmpeg).
import type { Analisis, Picos } from "../api/tipos";
import { aWav, renderizar } from "../audio/exportar";
import { pasoDeCompas, segundosDeCompas } from "../musica/rejilla";
import { partesEnProyecto } from "../musica/sugerencias";
import { numero } from "../musica/velocidad";
import { duracionProyecto, limpiarNombre, type Proyecto } from "../proyecto/modelo";
import {
	aCalidad,
	cargarLetras,
	dibujarMezcla,
	dibujarRedes,
	type Lienzo2D,
	leerPaleta,
	MEZCLA,
	type Momento,
	type Paleta,
	resolverColor,
	tamanoRedes,
} from "./dibujo";
import { cancionesDe, type Escena } from "./escena";
import { Lector, type Lectura } from "./senal";

export type TipoVideo = "mezcla" | "redes";
export type FormaVideo = "vertical" | "horizontal";
/** «alta»: 1080 líneas; «ligera»: 720, pesa un tercio menos. */
export type CalidadVideo = "alta" | "ligera";

export interface OpcionesVideo {
	tipo: TipoVideo;
	forma: FormaVideo;
	calidad?: CalidadVideo;
	/** Tramo en pulsos del proyecto, o null para el mashup entero. */
	tramo: { desde: number; hasta: number } | null;
	enlace: string;
	fps?: number;
}

export interface DatosVideo {
	proyecto: Proyecto;
	analisis: Record<string, Analisis>;
	picos: Record<string, Picos>;
	nombres: Record<string, string>;
	colores: Record<string, string>;
}

export type Avance =
	| { fase: "sonido"; f: number }
	| {
			fase: "imagen";
			f: number;
			fotograma: number;
			total: number;
			/** Segundos que faltan, calculados con lo que va tardando cada fotograma (null al principio). */
			quedan: number | null;
	  }
	| { fase: "guardando" };

export interface VideoHecho {
	wav: Blob;
	imagen: Blob;
	codigo: Codigo;
	fps: number;
	segundos: number;
	fotogramas: number;
}

type Codigo = "h264" | "vp9" | "vp8";

/** Tamaño del diseño (siempre el de 1080 líneas). */
export function tamanoVideo(o: Pick<OpcionesVideo, "tipo" | "forma">): { ancho: number; alto: number } {
	return o.tipo === "mezcla" ? { ...MEZCLA } : tamanoRedes(o.forma);
}

/** Tamaño de verdad del vídeo según la calidad. */
export function tamanoFinal(o: Pick<OpcionesVideo, "tipo" | "forma" | "calidad">): { ancho: number; alto: number } {
	return aCalidad(tamanoVideo(o), o.calidad);
}

export function crearEscena(d: DatosVideo, o: Pick<OpcionesVideo, "tramo" | "enlace">): Escena {
	const { proyecto, analisis, picos } = d;
	const total = duracionProyecto(proyecto);
	const colores = Object.fromEntries(Object.entries(d.colores).map(([k, v]) => [k, resolverColor(v)]));
	const compasDe: Escena["compasDe"] = (pista, trozo, pulso) => {
		const a = analisis[pista.cancion];
		const paso = a ? pasoDeCompas(a.tempo, proyecto.tempo) : 1;
		return trozo.desdeCompas + ((pulso - trozo.inicio) / 4) * paso;
	};
	const canciones = cancionesDe(proyecto, d.nombres, colores).map((c) => {
		const a = analisis[c.id];
		if (!a) return c;
		return {
			...c,
			partes: a.partes.map((p) => ({ nombre: p.nombre, tipo: p.tipo, desde: p.desde_compas, hasta: p.hasta_compas })),
			detalle: [`Velocidad normal ${numero(Math.round(a.tempo * 2) / 2)}`, a.tono?.nombre].filter(Boolean).join(" · "),
		};
	});
	return {
		nombre: limpiarNombre(proyecto.nombre),
		tempo: proyecto.tempo,
		total,
		desde: o.tramo?.desde ?? 0,
		hasta: o.tramo?.hasta ?? total,
		canciones,
		partes: partesEnProyecto(proyecto, analisis),
		picos: Object.fromEntries(
			Object.entries(picos).map(([k, v]) => [k, { porSegundo: v.por_segundo, piezas: v.piezas }]),
		),
		segundoDe: (pista, trozo, pulso) => {
			const a = analisis[pista.cancion];
			if (!a) return 0;
			return segundosDeCompas(a.compases, compasDe(pista, trozo, pulso));
		},
		compasDe,
		enlace: o.enlace.trim(),
	};
}

/** Dibuja un fotograma. */
export function dibujar(
	g: Lienzo2D,
	escena: Escena,
	o: Pick<OpcionesVideo, "tipo" | "forma">,
	m: Momento,
	paleta: Paleta = leerPaleta(),
	escala = 1,
): void {
	g.setTransform(escala, 0, 0, escala, 0, 0);
	if (o.tipo === "mezcla") dibujarMezcla(g, escena, m, paleta);
	else dibujarRedes(g, escena, m, paleta, o.forma);
}

/** Una lectura quieta (para la vista previa, antes de tener el sonido). */
export function lecturaDeMuestra(): Lectura {
	const bandas = new Float32Array(48);
	for (let b = 0; b < bandas.length; b++) bandas[b] = 0.25 + 0.55 * Math.abs(Math.sin(b * 0.55 + 1)) * (1 - b / 70);
	const onda = new Float32Array(512);
	for (let i = 0; i < onda.length; i++) onda[i] = 0.45 * Math.sin(i / 9) * Math.sin(i / 61);
	return { nivel: [0.72, 0.68], tope: [0.8, 0.77], bandas, onda };
}

/** El mejor modo de comprimir la imagen que tenga este navegador: H.264 (MP4 directo) o, si no, VP9 o VP8. */
async function elegirCompresion(
	ancho: number,
	alto: number,
	fps: number,
): Promise<{ codigo: Codigo; config: VideoEncoderConfig } | null> {
	if (typeof VideoEncoder === "undefined") return null;
	// Unos 8 Mb/s a 1080 líneas y algo más de la mitad a 720
	const bitrate = Math.round((8_000_000 * Math.max(ancho, alto)) / 1920 / 100_000) * 100_000;
	const base = { width: ancho, height: alto, framerate: fps, bitrate, bitrateMode: "variable" as const };
	const opciones: { codigo: Codigo; config: VideoEncoderConfig }[] = [];
	for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.42e028"])
		for (const hardwareAcceleration of ["prefer-hardware", "no-preference"] as const)
			opciones.push({
				codigo: "h264",
				config: { ...base, codec, hardwareAcceleration, avc: { format: "annexb" }, latencyMode: "quality" },
			});
	opciones.push({ codigo: "vp9", config: { ...base, codec: "vp09.00.40.08" } });
	opciones.push({ codigo: "vp8", config: { ...base, codec: "vp8" } });
	for (const o of opciones) {
		try {
			const r = await VideoEncoder.isConfigSupported(o.config);
			if (r.supported) return o;
		} catch {}
	}
	return null;
}

/** ¿Puede este navegador grabar vídeos? (y si saldrá MP4 directo o el estudio tendrá que convertirlo) */
export async function puedeGrabar(): Promise<"mp4" | "convertir" | "no"> {
	const c = await elegirCompresion(1920, 1080, 30);
	return !c ? "no" : c.codigo === "h264" ? "mp4" : "convertir";
}

/** Cabecera IVF (el envoltorio más sencillo para VP8 y VP9). */
function cabeceraIvf(codigo: Codigo, ancho: number, alto: number, fps: number, fotogramas: number): Uint8Array {
	const b = new DataView(new ArrayBuffer(32));
	const letras = (o: number, t: string) => {
		for (let i = 0; i < t.length; i++) b.setUint8(o + i, t.charCodeAt(i));
	};
	letras(0, "DKIF");
	b.setUint16(4, 0, true);
	b.setUint16(6, 32, true);
	letras(8, codigo === "vp9" ? "VP90" : "VP80");
	b.setUint16(12, ancho, true);
	b.setUint16(14, alto, true);
	b.setUint32(16, fps, true);
	b.setUint32(20, 1, true);
	b.setUint32(24, fotogramas, true);
	return new Uint8Array(b.buffer);
}

export async function grabarVideo(
	d: DatosVideo,
	o: OpcionesVideo,
	alAvanzar: (a: Avance) => void,
	senal: AbortSignal,
): Promise<VideoHecho> {
	const fps = o.fps ?? 30;
	const { ancho, alto } = tamanoFinal(o);
	const escala = ancho / tamanoVideo(o).ancho;
	const compresion = await elegirCompresion(ancho, alto, fps);
	if (!compresion)
		throw new Error("Este navegador no sabe crear vídeos. Abre el estudio con Chrome o Edge al día para grabarlo.");
	await cargarLetras();

	// 1. El sonido
	const sonido = await renderizar(d.proyecto, d.analisis, (f) => alAvanzar({ fase: "sonido", f }), {
		desde: o.tramo?.desde,
		hasta: o.tramo?.hasta,
		senal,
	});
	senal.throwIfAborted();

	// 2. La imagen, fotograma a fotograma
	const escena = crearEscena(d, o);
	const segundos = sonido.duration;
	const total = Math.max(1, Math.round(segundos * fps));
	const canales = [sonido.getChannelData(0), sonido.getChannelData(1)];
	const lector = new Lector(canales, sonido.sampleRate, fps);
	// Se dibuja siempre al tamaño del diseño (con medidas enteras, lo más rápido) y, en la calidad ligera,
	// se reduce la imagen entera de una vez al tamaño del vídeo
	const diseno = tamanoVideo(o);
	const lienzoDiseno = new OffscreenCanvas(diseno.ancho, diseno.alto);
	const g = lienzoDiseno.getContext("2d", { alpha: false });
	const lienzo = escala === 1 ? lienzoDiseno : new OffscreenCanvas(ancho, alto);
	const gFinal = escala === 1 ? g : lienzo.getContext("2d", { alpha: false });
	if (!g || !gFinal) throw new Error("No he podido preparar el dibujo del vídeo");
	gFinal.imageSmoothingQuality = "medium";

	const trozos: Uint8Array[] = [];
	if (compresion.codigo !== "h264") trozos.push(cabeceraIvf(compresion.codigo, ancho, alto, fps, total));
	let fallo: Error | null = null;
	let n = 0;
	const codificador = new VideoEncoder({
		output: (trozo) => {
			const datos = new Uint8Array(trozo.byteLength);
			trozo.copyTo(datos);
			if (compresion.codigo !== "h264") {
				const cab = new DataView(new ArrayBuffer(12));
				cab.setUint32(0, datos.length, true);
				cab.setUint32(4, n, true);
				trozos.push(new Uint8Array(cab.buffer));
				n++;
			}
			trozos.push(datos);
		},
		error: (e) => {
			fallo = e instanceof Error ? e : new Error(String(e));
		},
	});
	codificador.configure(compresion.config);
	const cancelar = () => codificador.state !== "closed" && codificador.close();
	senal.addEventListener("abort", cancelar, { once: true });

	try {
		const sxp = 60 / d.proyecto.tempo;
		const desde = o.tramo?.desde ?? 0;
		const paleta = leerPaleta();
		let antes = performance.now();
		const empezo = antes;
		for (let i = 0; i < total; i++) {
			senal.throwIfAborted();
			if (fallo) throw fallo;
			const t = i / fps;
			dibujar(g, escena, o, { t, pulso: desde + t / sxp, lectura: lector.en(t) }, paleta);
			if (gFinal !== g) gFinal.drawImage(lienzoDiseno, 0, 0, ancho, alto);
			const cuadro = new VideoFrame(lienzo, {
				timestamp: Math.round((i * 1e6) / fps),
				duration: Math.round(1e6 / fps),
			});
			codificador.encode(cuadro, { keyFrame: i % (fps * 2) === 0 });
			cuadro.close();
			// No acumular más de unos pocos fotogramas esperando (no llenar la memoria) y dejar respirar a la pantalla
			while (codificador.encodeQueueSize > 4 && !fallo && !senal.aborted)
				await new Promise((r) => codificador.addEventListener("dequeue", r, { once: true }));
			if (performance.now() - antes > 80) {
				// Lo que falta, al ritmo que lleva (en cuanto hay unos segundos para medirlo)
				const pasado = (performance.now() - empezo) / 1000;
				const quedan = pasado > 3 && i > 0 ? (pasado / i) * (total - i) : null;
				alAvanzar({ fase: "imagen", f: i / total, fotograma: i, total, quedan });
				await new Promise((r) => setTimeout(r, 0));
				antes = performance.now();
			}
		}
		await codificador.flush();
		if (fallo) throw fallo;
	} finally {
		senal.removeEventListener("abort", cancelar);
		cancelar();
	}
	senal.throwIfAborted();
	alAvanzar({ fase: "imagen", f: 1, fotograma: total, total, quedan: 0 });
	return {
		wav: aWav(sonido),
		imagen: new Blob(trozos as BlobPart[], { type: "application/octet-stream" }),
		codigo: compresion.codigo,
		fps,
		segundos,
		fotogramas: total,
	};
}
