// Sugerencias para el trozo elegido. Nada se cambia solo: cada una trae su botón y se puede ignorar.
import type { Draft } from "immer";
import type { Analisis, Parte, Pieza } from "../api/tipos";
import {
	buscarTrozo,
	finDe,
	grupoDe,
	type Proyecto,
	pistaDe,
	recolocarTrozo,
	tonoDeCancion,
	vaciarHueco,
} from "../proyecto/modelo";
import { pasoDeCompas } from "./rejilla";
import { type Clave, encaje, mejorAfinado, nombre as nombreClave, transponer } from "./tono";

export interface Sugerencia {
	tipo: "velocidad" | "sitio" | "tono" | "volumen" | "pisan";
	titulo: string;
	texto: string;
	boton: string;
	hecho: string;
	/** Nombre del paso en el historial */
	paso: string;
	aplicar: (p: Draft<Proyecto>) => void;
}

const PIEZA_PLURAL: Record<Pieza, string> = { voz: "voces", bateria: "baterías", bajo: "bajos", melodia: "melodías" };
const PIEZA_DE: Record<Pieza, string> = {
	voz: "la voz",
	bateria: "la batería",
	bajo: "el bajo",
	melodia: "la melodía",
};

function clave(a: Analisis | undefined): Clave | null {
	return a?.tono ? { tonica: a.tono.tonica, menor: a.tono.modo === "menor" } : null;
}

const redondear = (x: number, a = 0.5) => Math.round(x / a) * a;
const num = (x: number) => x.toLocaleString("es-ES", { maximumFractionDigits: 1 });

export interface ParteEnProyecto {
	parte: Parte;
	/** Pulsos del proyecto */
	inicio: number;
	fin: number;
	/** La parte empieza aquí (no es un trozo que la coge por la mitad) */
	empieza: boolean;
}

/**
 * Dónde suena cada parte de la base en el proyecto, según dónde están de verdad sus trozos.
 * Si la base aún no tiene trozos, como si sonara desde su principio.
 */
export function partesEnProyecto(p: Proyecto, analisis: Record<string, Analisis>): ParteEnProyecto[] {
	const a = analisis[p.base];
	if (!a) return [];
	const paso = pasoDeCompas(a.tempo, p.tempo);
	const vistos = new Set<string>();
	const tramos: { inicio: number; duracion: number; desdeCompas: number }[] = [];
	for (const pista of p.pistas) {
		if (pista.cancion !== p.base) continue;
		for (const t of pista.trozos) {
			const clave = `${t.inicio}|${t.duracion}|${t.desdeCompas}`;
			if (vistos.has(clave)) continue;
			vistos.add(clave);
			tramos.push(t);
		}
	}
	if (tramos.length === 0) tramos.push({ inicio: 0, duracion: ((a.compases.length - 1) / paso) * 4, desdeCompas: 0 });
	const r: ParteEnProyecto[] = [];
	const ya = new Set<string>();
	for (const t of tramos) {
		const c0 = t.desdeCompas;
		const c1 = c0 + (t.duracion / 4) * paso;
		for (const parte of a.partes) {
			const d = Math.max(parte.desde_compas, c0);
			const h = Math.min(parte.hasta_compas, c1);
			if (h - d < 0.01) continue;
			const inicio = t.inicio + ((d - c0) / paso) * 4;
			const fin = t.inicio + ((h - c0) / paso) * 4;
			const clave = `${inicio.toFixed(3)}|${parte.desde_compas}`;
			if (ya.has(clave)) continue;
			ya.add(clave);
			r.push({ parte, inicio, fin, empieza: parte.desde_compas >= c0 - 0.01 });
		}
	}
	return r.sort((x, y) => x.inicio - y.inicio);
}

/** Pulsos del proyecto donde empieza una frase de la base (para el imán y las sugerencias de sitio). */
export function principiosDeFrase(p: Proyecto, analisis: Record<string, Analisis>): number[] {
	return [
		...new Set(
			partesEnProyecto(p, analisis)
				.filter((x) => x.empieza)
				.map((x) => Math.round(x.inicio * 1000) / 1000),
		),
	];
}

export function sugerencias(
	p: Proyecto,
	trozoId: string,
	analisis: Record<string, Analisis>,
	nombres: Record<string, string>,
): Sugerencia[] {
	const r = buscarTrozo(p, trozoId);
	if (!r) return [];
	const { pista, trozo } = r;
	const cancion = pista.cancion;
	const a = analisis[cancion];
	const base = analisis[p.base];
	if (!a || !base) return [];
	const esBase = cancion === p.base;
	const n = nombres[cancion] ?? "esta canción";
	const nb = nombres[p.base] ?? "la base";
	const grupo = grupoDe(p, trozoId).map((g) => g.trozo.id);
	const paso = pasoDeCompas(a.tempo, p.tempo);
	const lista: Sugerencia[] = [];

	// 1. Velocidad: si una de las dos se estira mucho, proponer un tempo a medio camino
	if (!esBase) {
		const efectivo = a.tempo / paso;
		const efectivoBase = base.tempo / pasoDeCompas(base.tempo, p.tempo);
		const estira = (t: number) => Math.max(Math.abs(efectivo / t - 1), Math.abs(efectivoBase / t - 1));
		const medio = redondear(Math.sqrt(efectivo * efectivoBase));
		if (estira(p.tempo) > 0.03 && estira(p.tempo) - estira(medio) > 0.01) {
			const pct = Math.round(Math.abs(efectivo / p.tempo - 1) * 100);
			lista.push({
				tipo: "velocidad",
				titulo: "Velocidad",
				texto: `${n} va normalmente a velocidad ${num(efectivo)} y ${nb} a ${num(efectivoBase)}. Con el mashup a ${num(p.tempo)}, ${n} cambia un ${pct} % y se puede notar. A ${num(medio)} las dos cambian la mitad.`,
				boton: `Poner la velocidad a ${num(medio)}`,
				hecho: `El mashup va a velocidad ${num(medio)}.`,
				paso: `Velocidad a ${num(medio)}`,
				aplicar: (d) => {
					d.tempo = medio;
				},
			});
		}
	}

	// 2. Sitio: que empiece donde empieza una frase de la base
	const frases = partesEnProyecto(p, analisis).filter((x) => x.empieza);
	if (frases.length) {
		let elegida = frases[0]!;
		for (const f of frases)
			if (Math.abs(f.inicio - trozo.inicio) < Math.abs(elegida.inicio - trozo.inicio)) elegida = f;
		const mejor = Math.round(elegida.inicio * 1000) / 1000;
		const distancia = Math.abs(mejor - trozo.inicio);
		if (distancia >= 0.5 && distancia <= 32) {
			const parte = elegida.parte;
			const compas = Math.round(mejor / 4) + 1;
			lista.push({
				tipo: "sitio",
				titulo: "Sitio",
				texto: `Empieza a mitad de una frase. Si lo mueves al principio de «${parte?.nombre ?? "la frase"}» (compás ${compas}) entra en su sitio.`,
				boton: `Mover al compás ${compas}`,
				hecho: `Empieza en el compás ${compas}.`,
				paso: `Mover al compás ${compas}`,
				aplicar: (d) => {
					for (const id of grupo) {
						const t = buscarTrozo(d as Proyecto, id)?.trozo;
						if (t)
							recolocarTrozo(
								d as Proyecto,
								id,
								{ inicio: mejor, duracion: t.duracion, desdeCompas: t.desdeCompas },
								paso,
							);
					}
				},
			});
		}
	}

	// 3. Tono: si choca con la base, afinarlo
	// (las canciones enteras pueden ir movidas con «Tono del mashup»: el trozo se afina por encima)
	const kbOriginal = clave(base);
	const koOriginal = clave(a);
	const movidaBase = tonoDeCancion(p, p.base);
	const movida = tonoDeCancion(p, pista.cancion);
	const kb = kbOriginal && transponer(kbOriginal, movidaBase);
	const ko = koOriginal && transponer(koOriginal, movida);
	if (!esBase && kb && ko) {
		const ahora = transponer(ko, trozo.tono);
		if (!encaje(kb, ahora)) {
			const m = mejorAfinado(kb, ko);
			if (m && m.semitonos !== trozo.tono) {
				const s = m.semitonos;
				const nueva = nombreClave(transponer(ko, s));
				const mover =
					s === 0
						? "Sin afinar"
						: s > 0
							? `Subiéndolo ${s} ${s === 1 ? "semitono" : "semitonos"}`
							: `Bajándolo ${-s} ${s === -1 ? "semitono" : "semitonos"}`;
				lista.push({
					tipo: "tono",
					titulo: "Tono",
					texto: `${n} está en ${nombreClave(ahora)} y ${nb} en ${nombreClave(kb)}: chocan. ${mover} queda en ${nueva}, que encaja.`,
					boton: s === 0 ? "Quitar la afinación" : s > 0 ? `Subir ${s}` : `Bajar ${-s}`,
					hecho: `Afinado: ahora está en ${nueva}.`,
					paso: s === 0 ? "Quitar afinación" : `Afinar ${s > 0 ? "+" : ""}${s}`,
					aplicar: (d) => {
						for (const id of grupo) {
							const t = buscarTrozo(d as Proyecto, id)?.trozo;
							if (t) t.tono = s;
						}
					},
				});
			}
		}
	}

	// 4. Volumen: igualar con la misma pieza de la base
	if (!esBase) {
		const lb = base.sonoridad[pista.pieza] ?? base.sonoridad.mezcla;
		const lo = a.sonoridad[pista.pieza];
		if (lb != null && lo != null) {
			const objetivo = Math.min(2, Math.max(0.25, 10 ** ((lb - lo) / 20)));
			const dbAhora = 20 * Math.log10(Math.max(1e-3, trozo.volumen));
			const dbObjetivo = 20 * Math.log10(objetivo);
			if (Math.abs(dbObjetivo - dbAhora) > 2.5) {
				const pct = Math.round(objetivo * 100);
				lista.push({
					tipo: "volumen",
					titulo: "Volumen",
					texto: `${PIEZA_DE[pista.pieza].replace(/^./, (c) => c.toUpperCase())} de ${n} suena con ${dbObjetivo < dbAhora ? "más" : "menos"} fuerza que en ${nb}. Al ${pct} % se igualan.`,
					boton: `Ponerlo al ${pct} %`,
					hecho: `Volumen al ${pct} %.`,
					paso: `Volumen al ${pct} %`,
					aplicar: (d) => {
						for (const id of grupo) {
							const t = buscarTrozo(d as Proyecto, id)?.trozo;
							if (t) t.volumen = objetivo;
						}
					},
				});
			}
		}
	}

	// 5. Se pisan: la misma pieza de la base suena a la vez
	if (!esBase) {
		const otra = pistaDe(p, p.base, pista.pieza);
		if (otra && !otra.silenciada) {
			const desde = trozo.inicio;
			const hasta = finDe(trozo);
			const pisa = otra.trozos.some((t) => t.inicio < hasta - 1e-6 && finDe(t) > desde + 1e-6);
			if (pisa) {
				const c1 = Math.floor(desde / 4) + 1;
				const c2 = Math.ceil(hasta / 4);
				const pasoBase = pasoDeCompas(base.tempo, p.tempo);
				lista.push({
					tipo: "pisan",
					titulo: "Se pisan",
					texto: `Las dos ${PIEZA_PLURAL[pista.pieza]} suenan a la vez en los compases ${c1} a ${c2}.`,
					boton: `Quitar ${PIEZA_DE[pista.pieza]} de ${nb} ahí`,
					hecho: `Ahí solo suena ${PIEZA_DE[pista.pieza]} de ${n}.`,
					paso: `Quitar ${PIEZA_DE[pista.pieza]} de ${nb} (c. ${c1}–${c2})`,
					aplicar: (d) => {
						const o = pistaDe(d as Proyecto, p.base, pista.pieza);
						if (o) vaciarHueco(o, desde, hasta, pasoBase);
					},
				});
			}
		}
	}
	return lista;
}
