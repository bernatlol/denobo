// El motor de audio del navegador: un AudioContext para todo el estudio, la salida con limitador
// y la carga de piezas (FLAC del servidor → AudioBuffer → nodo de estirar/afinar).
import { api } from "../api/cliente";
import type { Pieza } from "../api/tipos";
import SignalsmithStretch, { type NodoStretch } from "./stretch/SignalsmithStretch.mjs";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

/** Cadena de salida: volumen general → limitador → `destino`. Sirve igual para el directo y para exportar. */
export function crearSalida(c: BaseAudioContext, volumen = 0.9, destino: AudioNode = c.destination): GainNode {
	const entrada = c.createGain();
	entrada.gain.value = volumen;
	const limitador = c.createDynamicsCompressor();
	limitador.threshold.value = -1.5;
	limitador.knee.value = 0;
	limitador.ratio.value = 20;
	limitador.attack.value = 0.002;
	limitador.release.value = 0.12;
	entrada.connect(limitador).connect(destino);
	return entrada;
}

/** Lo que va detrás del limitador y solo cambia lo que oyes tú: graves, agudos y un solo canal. */
let escucha: { hueco: GainNode; graves: BiquadFilterNode; agudos: BiquadFilterNode; canales: GainNode } | null = null;

export function contexto(): AudioContext {
	if (!ctx) {
		ctx = new AudioContext({ latencyHint: "interactive" });
		const hueco = ctx.createGain();
		const graves = ctx.createBiquadFilter();
		graves.type = "lowshelf";
		graves.frequency.value = 140;
		const agudos = ctx.createBiquadFilter();
		agudos.type = "highshelf";
		agudos.frequency.value = 4000;
		const canales = ctx.createGain();
		hueco.connect(graves).connect(agudos).connect(canales).connect(ctx.destination);
		escucha = { hueco, graves, agudos, canales };
		master = crearSalida(ctx, 0.9, hueco);
	}
	return ctx;
}

/** Cómo lo oyes tú (no cambia lo que se exporta). Lo que se sube se compensa bajando el total, para que no sature. */
export function ponerEscucha(graves: number, agudos: number, mono: boolean): void {
	const t = contexto().currentTime;
	const e = escucha!;
	e.graves.gain.setTargetAtTime(graves, t, 0.03);
	e.agudos.gain.setTargetAtTime(agudos, t, 0.03);
	e.hueco.gain.setTargetAtTime(10 ** (-Math.max(0, graves, agudos) / 20), t, 0.03);
	e.canales.channelCount = mono ? 1 : 2;
	e.canales.channelCountMode = mono ? "explicit" : "max";
}

/** Dos notas cortas: algo largo ha terminado. */
export function sonarAviso(): void {
	const c = contexto();
	if (c.state !== "running") return;
	const t0 = c.currentTime + 0.03;
	[659.3, 987.8].forEach((hz, i) => {
		const o = c.createOscillator();
		const g = c.createGain();
		const t = t0 + i * 0.13;
		o.type = "triangle";
		o.frequency.value = hz;
		g.gain.setValueAtTime(0, t);
		g.gain.linearRampToValueAtTime(0.22, t + 0.008);
		g.gain.exponentialRampToValueAtTime(0.0008, t + 0.4);
		o.connect(g).connect(salida());
		o.start(t);
		o.stop(t + 0.42);
	});
}

export function salida(): GainNode {
	contexto();
	return master!;
}

export function ponerVolumen(v: number): void {
	const m = salida();
	m.gain.setTargetAtTime(v, contexto().currentTime, 0.02);
}

/** Los navegadores no dejan sonar nada hasta que el usuario toca algo: lo despertamos en el primer clic. */
export async function despertar(): Promise<void> {
	const c = contexto();
	if (c.state !== "running") await c.resume();
}

/** Retraso entre que algo se programa y se oye (motor + salida), en segundos. */
export function latencia(): { motor: number; salida: number; total: number } {
	const c = contexto();
	const motor = c.baseLatency || 0;
	const sal = c.outputLatency || 0;
	return { motor, salida: sal, total: motor + sal };
}

// ------------------------------------------------------------------ carga de piezas

const crudos = new Map<string, Promise<ArrayBuffer>>();
const decodificados = new Map<string, Promise<AudioBuffer>>();
const ORDEN: string[] = [];
// Cada pieza de 4 minutos ocupa ~85 MB decodificada y el nodo ya guarda su propia copia:
// solo se guardan las últimas por si se vuelven a pedir enseguida.
const MAX_DECODIFICADOS = 2;
const MAX_CRUDOS = 16; // FLAC sin decodificar (~30 MB cada uno)
const ORDEN_CRUDOS: string[] = [];

function bytes(id: string, pieza: Pieza): Promise<ArrayBuffer> {
	const clave = `${id}/${pieza}`;
	let p = crudos.get(clave);
	if (!p) {
		p = fetch(api.urlPieza(id, pieza)).then((r) => {
			if (!r.ok) throw new Error(`No he podido cargar la ${pieza} de esta canción`);
			return r.arrayBuffer();
		});
		p.catch(() => crudos.delete(clave));
		crudos.set(clave, p);
		ORDEN_CRUDOS.push(clave);
		while (ORDEN_CRUDOS.length > MAX_CRUDOS) crudos.delete(ORDEN_CRUDOS.shift()!);
	}
	return p;
}

/** Pieza decodificada (se guardan las últimas para no decodificar dos veces). */
export function cargarPieza(id: string, pieza: Pieza): Promise<AudioBuffer> {
	const clave = `${id}/${pieza}`;
	let p = decodificados.get(clave);
	if (!p) {
		// decodeAudioData se queda con el ArrayBuffer: le damos una copia
		p = bytes(id, pieza).then((b) => contexto().decodeAudioData(b.slice(0)));
		p.catch(() => decodificados.delete(clave));
		decodificados.set(clave, p);
		ORDEN.push(clave);
		while (ORDEN.length > MAX_DECODIFICADOS) decodificados.delete(ORDEN.shift()!);
	} else {
		ORDEN.splice(ORDEN.indexOf(clave), 1);
		ORDEN.push(clave);
	}
	return p;
}

/**
 * Crea un nodo de estirar/afinar con la pieza ya dentro.
 * El audio se transfiere al hilo de audio (sin copia extra en la pantalla).
 */
export async function nodoConPieza(c: BaseAudioContext, buffer: AudioBuffer): Promise<NodoStretch> {
	const nodo = await SignalsmithStretch(c, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
	// Si el procesador del hilo de audio se rompe, la pista se queda muda: que se note
	(nodo as unknown as AudioWorkletNode).addEventListener("processorerror", () => {
		console.error("El procesador de una pista se ha roto");
		window.dispatchEvent(new CustomEvent("estudio:audio-roto"));
	});
	await nodo.configure({ splitComputation: true });
	const canales: Float32Array[] = [];
	for (let i = 0; i < Math.min(2, buffer.numberOfChannels); i++) canales.push(buffer.getChannelData(i).slice());
	if (canales.length === 1) canales.push(canales[0]!.slice());
	await nodo.addBuffers(
		canales,
		canales.map((x) => x.buffer),
	);
	return nodo;
}

/** Margen para programar cambios: el nodo de estirar necesita verlos venir. */
export const MARGEN = 0.15;

// Para revisar el motor desde las herramientas del navegador (solo en desarrollo)
if (import.meta.env.DEV && typeof window !== "undefined")
	Object.assign(window, { __motor: { contexto, salida, latencia } });
