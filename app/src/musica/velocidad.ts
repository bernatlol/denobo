// La velocidad del mashup contada sin jerga: cuánto se acelera o se frena cada canción, y a qué velocidades ponerlo.
import type { Analisis } from "../api/tipos";
import type { Proyecto } from "../proyecto/modelo";
import { pasoDeCompas } from "./rejilla";

/** Lo que se acelera o se frena una canción antes de notarse mucho (sobre todo en la voz). */
export const SE_NOTA = 0.04;
export const SE_NOTA_MUCHO = 0.1;

export interface VelocidadCancion {
	id: string;
	/** Su velocidad normal, en pulsos por minuto (contando si va al doble o a la mitad). */
	normal: number;
	/** Cuánto cambia en el mashup: 0,19 = un 19 % más rápida; −0,16 = un 16 % más lenta. */
	cambio: number;
}

export interface OpcionVelocidad {
	tempo: number;
	titulo: string;
	/** Lo que más cambia una de las canciones con esta velocidad. */
	peor: number;
	recomendada: boolean;
}

export const redondearTempo = (x: number) => Math.round(x * 2) / 2;
export const numero = (x: number) => x.toLocaleString("es-ES", { maximumFractionDigits: 1 });

function normalEn(a: Analisis, tempo: number): number {
	return a.tempo / pasoDeCompas(a.tempo, tempo);
}

/** Cada canción del mashup que ya está analizada, con su velocidad normal y cuánto cambia. */
export function velocidades(p: Proyecto, analisis: Record<string, Analisis>, tempo = p.tempo): VelocidadCancion[] {
	const r: VelocidadCancion[] = [];
	for (const id of p.canciones) {
		const a = analisis[id];
		if (!a) continue;
		const normal = normalEn(a, tempo);
		r.push({ id, normal, cambio: tempo / normal - 1 });
	}
	return r;
}

/** Lo que más cambia una canción del mashup a esta velocidad (en valor absoluto). */
export function peorCambio(p: Proyecto, analisis: Record<string, Analisis>, tempo = p.tempo): number {
	return Math.max(0, ...velocidades(p, analisis, tempo).map((v) => Math.abs(v.cambio)));
}

/**
 * Velocidades a las que poner el mashup con un clic: la de cada canción y la de en medio.
 * La recomendada es la que menos cambia la canción que más cambia.
 */
export function opcionesVelocidad(
	p: Proyecto,
	analisis: Record<string, Analisis>,
	nombres: Record<string, string>,
): OpcionVelocidad[] {
	const vs = velocidades(p, analisis);
	if (vs.length === 0) return [];
	const lista: { tempo: number; titulo: string }[] = vs.map((v) => ({
		tempo: redondearTempo(v.normal),
		titulo: `Como ${nombres[v.id] ?? "esta canción"}`,
	}));
	if (vs.length > 1) {
		const normales = vs.map((v) => v.normal);
		const medio = redondearTempo(Math.sqrt(Math.min(...normales) * Math.max(...normales)));
		lista.push({ tempo: medio, titulo: "A medio camino" });
	}
	const unicas: { tempo: number; titulo: string }[] = [];
	for (const o of lista) if (!unicas.some((u) => Math.abs(u.tempo - o.tempo) < 0.6)) unicas.push(o);
	const conPeor = unicas.map((o) => ({ ...o, peor: peorCambio(p, analisis, o.tempo), recomendada: false }));
	const mejor = conPeor.reduce((m, o) => (o.peor < m.peor - 1e-9 ? o : m), conPeor[0]!);
	mejor.recomendada = true;
	return conPeor;
}

/** «a su velocidad», «un 19 % más rápida», «un 16 % más lenta». */
export function textoCambio(cambio: number): string {
	const pct = Math.round(Math.abs(cambio) * 100);
	if (pct === 0) return "a su velocidad";
	return `un ${pct} % más ${cambio > 0 ? "rápida" : "lenta"}`;
}

export type NivelCambio = "bien" | "se-nota" | "mucho";
export function nivelCambio(cambio: number): NivelCambio {
	const x = Math.abs(cambio);
	return x < SE_NOTA ? "bien" : x < SE_NOTA_MUCHO ? "se-nota" : "mucho";
}
