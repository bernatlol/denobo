// Exportar: el mismo grafo que suena en vivo, pero en un OfflineAudioContext (más rápido que tiempo real).
import type { Analisis } from "../api/tipos";
import { duracionProyecto, efectoDe, finDe, type Proyecto, type Trozo, tonoDeCancion } from "../proyecto/modelo";
import { CadenaPista } from "./cadena";
import { cargarPieza, contexto, crearSalida, nodoConPieza } from "./motor";
import { eventosDePista } from "./plan";
import { limitarPicos } from "./tope";

const ANTES = 0.5; // segundos de margen al principio (el motor de estirar necesita arrancar); luego se recortan
const COLA = 1.5; // segundos después del final, para que acaben las reverbs
const COLA_ECO = 6; // pulsos después del final si el último trozo acaba con eco
const COLA_SALA = 2.5; // segundos después del final si el último trozo lleva sala
const CORTE = 0.02; // segundos de caída al cortar un tramo

/** Un tramo (en pulsos del proyecto): el sonido empieza en `desde` y se corta justo en `hasta`, sin cola. */
export interface OpcionesRender {
	desde?: number;
	hasta?: number;
	/** Para cancelar a medias: la mezcla se queda parada y la promesa falla con AbortError. */
	senal?: AbortSignal;
}

export async function renderizar(
	proyecto: Proyecto,
	analisis: Record<string, Analisis>,
	alAvanzar: (fraccion: number) => void,
	{ desde = 0, hasta, senal }: OpcionesRender = {},
): Promise<AudioBuffer> {
	const sr = contexto().sampleRate;
	const sxp = 60 / proyecto.tempo;
	const fin = hasta ?? duracionProyecto(proyecto);
	if (fin - desde <= 0) throw new Error("El mashup está vacío: no hay nada que exportar");
	const alFinal = (t: Trozo) => finDe(t) >= fin - 1e-6;
	const conEco = proyecto.pistas.some(
		(p) => !p.silenciada && p.trozos.some((t) => alFinal(t) && (t.salida === "eco" || efectoDe(t, "eco") > 0)),
	);
	const conSala = proyecto.pistas.some(
		(p) => !p.silenciada && p.trozos.some((t) => alFinal(t) && efectoDe(t, "sala") > 0),
	);
	const colaLarga = Math.max(conEco ? COLA_ECO * sxp : 0, conSala ? COLA_SALA : 0);
	const cola = hasta === undefined ? Math.max(COLA, colaLarga) : CORTE;
	const segundos = ANTES + (fin - desde) * sxp + cola;
	const c = new OfflineAudioContext({ numberOfChannels: 2, length: Math.ceil(segundos * sr), sampleRate: sr });
	const destino = crearSalida(c, 0.9);

	for (const pista of proyecto.pistas) {
		const a = analisis[pista.cancion];
		if (pista.silenciada || pista.trozos.length === 0 || !a) continue;
		const buffer = await cargarPieza(pista.cancion, pista.pieza);
		const stretch = await nodoConPieza(c, buffer);
		const cadena = new CadenaPista(c, stretch, destino, pista.pieza);
		cadena.vol.gain.value = pista.volumen;
		const eventos = eventosDePista(pista, a, proyecto.tempo, tonoDeCancion(proyecto, pista.cancion));
		const siguiente = cadena.colocarEn(eventos, desde, ANTES, proyecto.tempo);
		for (const ev of eventos.slice(siguiente)) cadena.aplicar(ev, ANTES + (ev.pulso - desde) * sxp, proyecto.tempo);
	}

	senal?.throwIfAborted();
	// Cancelar: no se reanuda la mezcla (se queda parada y se tira) y la espera falla al momento
	const cancelado = new Promise<never>((_, mal) =>
		senal?.addEventListener("abort", () => mal(senal.reason), { once: true }),
	);
	for (let s = 4; s < segundos; s += 4) {
		c.suspend(s).then(() => {
			if (senal?.aborted) return;
			alAvanzar(s / segundos);
			c.resume();
		});
	}
	const todo = await Promise.race([c.startRendering(), cancelado]);
	alAvanzar(1);

	// Quitar el margen del principio (y, en un tramo, lo que sobra del final)
	const inicio = Math.round(ANTES * sr);
	const largo = hasta === undefined ? todo.length - inicio : Math.round((fin - desde) * sxp * sr);
	const final = new AudioBuffer({ numberOfChannels: 2, length: largo, sampleRate: sr });
	const canales = [0, 1].map((ch) => todo.getChannelData(ch).slice(inicio, inicio + largo));
	limitarPicos(canales, sr);
	for (const [ch, datos] of canales.entries()) {
		// Un tramo se corta en seco: una caída cortísima evita el chasquido
		if (hasta !== undefined) {
			const n = Math.min(datos.length, Math.round(CORTE * sr));
			for (let i = 0; i < n; i++) datos[datos.length - 1 - i]! *= i / n;
		}
		final.copyToChannel(datos, ch);
	}
	return final;
}

/** WAV de 16 bits (lo entiende cualquier reproductor). */
export function aWav(buffer: AudioBuffer): Blob {
	const canales = buffer.numberOfChannels;
	const n = buffer.length;
	const datos = new DataView(new ArrayBuffer(44 + n * canales * 2));
	const texto = (o: number, s: string) => {
		for (let i = 0; i < s.length; i++) datos.setUint8(o + i, s.charCodeAt(i));
	};
	texto(0, "RIFF");
	datos.setUint32(4, 36 + n * canales * 2, true);
	texto(8, "WAVE");
	texto(12, "fmt ");
	datos.setUint32(16, 16, true);
	datos.setUint16(20, 1, true);
	datos.setUint16(22, canales, true);
	datos.setUint32(24, buffer.sampleRate, true);
	datos.setUint32(28, buffer.sampleRate * canales * 2, true);
	datos.setUint16(32, canales * 2, true);
	datos.setUint16(34, 16, true);
	texto(36, "data");
	datos.setUint32(40, n * canales * 2, true);
	const chs = Array.from({ length: canales }, (_, i) => buffer.getChannelData(i));
	let o = 44;
	for (let i = 0; i < n; i++) {
		for (const ch of chs) {
			const v = Math.max(-1, Math.min(1, ch[i]!));
			datos.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
			o += 2;
		}
	}
	return new Blob([datos.buffer], { type: "audio/wav" });
}
