// Tono del mashup: cuánto se mueve cada canción entera para que encajen, con tres opciones a un clic
// (el tono de una, el de la otra o a medio camino), igual que con la velocidad.
import type { Analisis } from "../api/tipos";
import { type Proyecto, tonoDeCancion } from "../proyecto/modelo";
import { type Clave, encaje, mejorAfinado, nombre as nombreClave, transponer } from "./tono";

export function claveDe(a: Analisis | undefined): Clave | null {
	return a?.tono ? { tonica: a.tono.tonica, menor: a.tono.modo === "menor" } : null;
}

export interface TonoCancion {
	id: string;
	original: Clave;
	/** Semitonos que se mueve la canción entera */
	semitonos: number;
	ahora: Clave;
}

/** El tono de cada canción del mashup (las que tienen tono medido), en el orden del proyecto. */
export function tonosCanciones(p: Proyecto, analisis: Record<string, Analisis>): TonoCancion[] {
	const r: TonoCancion[] = [];
	for (const id of p.canciones) {
		const original = claveDe(analisis[id]);
		if (!original) continue;
		const semitonos = tonoDeCancion(p, id);
		r.push({ id, original, semitonos, ahora: transponer(original, semitonos) });
	}
	return r;
}

/** Si las canciones encajan entre sí, tal como están ahora (sin contar el afinado de cada trozo). */
export function encajanTodas(p: Proyecto, analisis: Record<string, Analisis>): boolean {
	const ts = tonosCanciones(p, analisis);
	for (let i = 0; i < ts.length; i++)
		for (let j = i + 1; j < ts.length; j++) if (!encaje(ts[i]!.ahora, ts[j]!.ahora)) return false;
	return true;
}

/** Pulsos de voz de una canción en el mashup: la voz cambiada de tono es lo que más se nota. */
export function pulsosDeVoz(p: Proyecto, cancion: string): number {
	let n = 0;
	for (const pista of p.pistas)
		if (pista.cancion === cancion && pista.pieza === "voz") for (const t of pista.trozos) n += t.duracion;
	return n;
}

export interface OpcionTono {
	titulo: string;
	/** Semitonos de cada canción (las que no salen, 0) */
	tonos: Record<string, number>;
	/** Lo que más se mueve una canción, contando más las que tienen voz */
	peor: number;
	recomendada: boolean;
}

/** Cuánto «cuesta» mover canciones: los semitonos de la que más se mueve, y un poco más si tiene voz. */
function coste(p: Proyecto, tonos: Record<string, number>): number {
	let peor = 0;
	for (const [id, s] of Object.entries(tonos)) {
		const peso = pulsosDeVoz(p, id) > 0 ? 1.25 : 1;
		peor = Math.max(peor, Math.abs(s) * peso);
	}
	return peor;
}

/**
 * Opciones de un clic: sin tocar, el tono de cada canción y, con dos canciones, a medio camino.
 * Si el reparto no es justo, se mueve más la canción con menos voz en el mashup.
 */
export function opcionesTono(
	p: Proyecto,
	analisis: Record<string, Analisis>,
	nombres: Record<string, string>,
): OpcionTono[] {
	const ts = tonosCanciones(p, analisis);
	if (ts.length < 2) return [];
	const lista: { titulo: string; tonos: Record<string, number> }[] = [];
	const ceros = Object.fromEntries(ts.map((t) => [t.id, 0]));
	if (ts.every((a, i) => ts.every((b, j) => j <= i || encaje(a.original, b.original))))
		lista.push({ titulo: "Su tono de siempre", tonos: ceros });
	for (const x of ts) {
		const tonos: Record<string, number> = { ...ceros };
		for (const y of ts) if (y.id !== x.id) tonos[y.id] = mejorAfinado(x.original, y.original)?.semitonos ?? 0;
		lista.push({ titulo: `En el tono de ${nombres[x.id] ?? "esta canción"}`, tonos });
	}
	if (ts.length === 2) {
		const [a, b] = ts as [TonoCancion, TonoCancion];
		const s = mejorAfinado(a.original, b.original)?.semitonos ?? 0;
		if (Math.abs(s) >= 2) {
			const grande = Math.ceil(Math.abs(s) / 2) * Math.sign(s);
			const chico = Math.floor(Math.abs(s) / 2) * Math.sign(s);
			// b se mueve hacia a (s) y a hacia b (−s); la de menos voz se lleva la parte grande
			const bMasMovida = pulsosDeVoz(p, b.id) <= pulsosDeVoz(p, a.id);
			lista.push({
				titulo: "A medio camino",
				tonos: { [a.id]: bMasMovida ? -chico : -grande, [b.id]: bMasMovida ? grande : chico },
			});
		}
	}
	const unicas: typeof lista = [];
	for (const o of lista) if (!unicas.some((u) => mismos(u.tonos, o.tonos))) unicas.push(o);
	const conCoste = unicas.map((o) => ({ ...o, peor: coste(p, o.tonos), recomendada: false }));
	const mejor = conCoste.reduce((m, o) => (o.peor < m.peor - 1e-9 ? o : m), conCoste[0]!);
	mejor.recomendada = true;
	return conCoste;
}

function mismos(a: Record<string, number>, b: Record<string, number>): boolean {
	const ids = new Set([...Object.keys(a), ...Object.keys(b)]);
	for (const id of ids) if ((a[id] ?? 0) !== (b[id] ?? 0)) return false;
	return true;
}

/** Si el proyecto ya está en estos tonos. */
export function estaEn(p: Proyecto, tonos: Record<string, number>): boolean {
	return p.canciones.every((id) => tonoDeCancion(p, id) === (tonos[id] ?? 0));
}

/** Los tonos a guardar en el proyecto: sin los ceros (sin poner = su tono de siempre). */
export function limpiarTonos(tonos: Record<string, number>): Record<string, number> | undefined {
	const r = Object.fromEntries(Object.entries(tonos).filter(([, s]) => s !== 0));
	return Object.keys(r).length ? r : undefined;
}

/** «su tono», «2 semitonos más agudo», «1 semitono más grave». */
export function textoSemitonos(s: number): string {
	if (s === 0) return "su tono";
	const n = Math.abs(s);
	return `${n} ${n === 1 ? "semitono" : "semitonos"} más ${s > 0 ? "agudo" : "grave"}`;
}

/** Hasta 1 semitono casi no se nota; 2-3 se nota algo; 4 o más, mucho (sobre todo en la voz). */
export function nivelSemitonos(s: number): "bien" | "se-nota" | "mucho" {
	const n = Math.abs(s);
	return n <= 1 ? "bien" : n <= 3 ? "se-nota" : "mucho";
}

export { nombreClave };
