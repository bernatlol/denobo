// Qué hay en el mashup en cada momento: qué canciones y qué piezas suenan y en qué parte se está.
// Lo usan los dos dibujos del vídeo; no depende de la pantalla.
import { PIEZAS, type Pieza } from "../api/tipos";
import { formas } from "../audio/plan";
import type { ParteEnProyecto } from "../musica/sugerencias";
import type { Pista, Proyecto, Trozo } from "../proyecto/modelo";

export interface CancionEnVideo {
	id: string;
	nombre: string;
	color: string;
	base: boolean;
	pistas: Pista[];
	/** Sus partes (Verso, Estribillo…), medidas en compases de la canción. */
	partes?: { nombre: string; tipo: string; desde: number; hasta: number }[];
	/** Una línea con su velocidad y su tono. */
	detalle?: string;
}

/** Todo lo que necesita un dibujo del vídeo, fijo durante toda la grabación. */
export interface Escena {
	nombre: string;
	tempo: number;
	/** Pulsos que dura el mashup entero. */
	total: number;
	/** Tramo que se graba, en pulsos. */
	desde: number;
	hasta: number;
	canciones: CancionEnVideo[];
	partes: ParteEnProyecto[];
	/** Picos de la onda de cada pieza (50 por segundo), por canción. */
	picos: Record<string, { porSegundo: number; piezas: Partial<Record<Pieza, number[]>> }>;
	/** Para dibujar la onda de un trozo: segundo de su canción en un pulso del proyecto. */
	segundoDe: (pista: Pista, trozo: Trozo, pulso: number) => number;
	/** Compás de su canción que suena en un pulso del proyecto. */
	compasDe: (pista: Pista, trozo: Trozo, pulso: number) => number;
	enlace: string;
}

/** Fuerza con la que suena un trozo en un pulso (0 fuera, sube y baja en sus entradas y salidas). */
export function fuerzaTrozo(t: Trozo, pulso: number): number {
	const dentro = pulso - t.inicio;
	if (dentro < 0 || dentro >= t.duracion) return 0;
	const f = formas(t);
	if (f.entrada > 0 && dentro < f.entrada) return dentro / f.entrada;
	const quedan = t.duracion - dentro;
	if (f.salida > 0 && quedan < f.salida) return quedan / f.salida;
	return 1;
}

/** Fuerza de una pista en un pulso (0 si está callada o no tiene nada ahí). */
export function fuerzaPista(p: Pista, pulso: number): number {
	if (p.silenciada) return 0;
	let m = 0;
	for (const t of p.trozos) m = Math.max(m, fuerzaTrozo(t, pulso));
	return m;
}

/** Piezas que suenan de una canción en un pulso, en el orden de siempre (voz, batería, bajo, melodía). */
export function piezasQueSuenan(c: CancionEnVideo, pulso: number): Pieza[] {
	return PIEZAS.filter((pz) => c.pistas.some((p) => p.pieza === pz && fuerzaPista(p, pulso) > 0.05));
}

/** Fuerza de una canción entera en un pulso (la de su pieza más fuerte). */
export function fuerzaCancion(c: CancionEnVideo, pulso: number): number {
	let m = 0;
	for (const p of c.pistas) m = Math.max(m, fuerzaPista(p, pulso));
	return m;
}

/** Qué partes de una canción suenan en un pulso (sus posiciones en `c.partes`). */
export function partesQueSuenan(
	c: CancionEnVideo,
	pulso: number,
	compasDe: (pista: Pista, trozo: Trozo, pulso: number) => number,
): Set<number> {
	const r = new Set<number>();
	if (!c.partes?.length) return r;
	for (const p of c.pistas) {
		if (p.silenciada) continue;
		for (const t of p.trozos) {
			if (fuerzaTrozo(t, pulso) <= 0.05) continue;
			const compas = compasDe(p, t, pulso);
			const i = c.partes.findIndex((x) => compas >= x.desde && compas < x.hasta);
			if (i >= 0) r.add(i);
		}
	}
	return r;
}

/** La parte de la base en la que se está (Estribillo, Estrofa…), o null. */
export function parteEn(partes: ParteEnProyecto[], pulso: number): ParteEnProyecto | null {
	return partes.find((p) => pulso >= p.inicio && pulso < p.fin) ?? null;
}

export function cancionesDe(
	proyecto: Proyecto,
	nombres: Record<string, string>,
	colores: Record<string, string>,
): CancionEnVideo[] {
	return proyecto.canciones
		.map((id) => ({
			id,
			nombre: nombres[id] ?? "…",
			color: colores[id] ?? "#5db6f5",
			base: id === proyecto.base,
			pistas: proyecto.pistas
				.filter((p) => p.cancion === id)
				.sort((a, b) => PIEZAS.indexOf(a.pieza) - PIEZAS.indexOf(b.pieza)),
		}))
		.filter((c) => c.pistas.some((p) => p.trozos.length > 0));
}

/** Texto corto de lo que falta: «Quedan unos 3 minutos». */
export function textoQuedan(segundos: number): string {
	if (segundos < 50) return "Queda menos de un minuto";
	const min = Math.round(segundos / 60);
	return min <= 1 ? "Queda más o menos un minuto" : `Quedan unos ${min} minutos`;
}

/** Minutos y segundos (1:05). */
export function reloj(segundos: number): string {
	const s = Math.max(0, Math.floor(segundos));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
