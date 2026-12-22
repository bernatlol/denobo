// Sugerir qué dos canciones pegan: tempo parecido (contando doble y mitad) y tonos que encajan.
import type { Cancion } from "../api/tipos";
import { corto } from "../proyecto/modelo";
import { pasoDeCompas } from "./rejilla";
import { claveDeCamelot, encaje } from "./tono";

export interface Pareja {
	a: Cancion;
	b: Cancion;
	diferencia: number; // 0.04 = 4 % de diferencia de tempo
	tono: "igual" | "relativo" | "vecino" | "afinando";
}

export function diferenciaTempo(a: number, b: number): number {
	const paso = pasoDeCompas(b, a);
	return Math.abs(1 - b / paso / a);
}

/** El nombre sin adornos, para no emparejar dos copias de la misma canción. */
const sinAdornos = (c: Cancion) =>
	corto(c.nombre)
		.normalize("NFKD")
		.toLowerCase()
		.replace(/[^a-z0-9]/g, "");

/**
 * Las parejas que mejor encajan, de más a menos. Cada canción sale dos veces como mucho, para que haya variedad,
 * y las que ya tienen un mashup juntas (`hechas`) se dejan fuera.
 */
export function mejoresParejas(canciones: Cancion[], cuantas: number, hechas: readonly string[][] = []): Pareja[] {
	const listas = canciones.filter((c) => c.estado === "lista" && c.tempo && c.camelot);
	const todas: (Pareja & { puntos: number })[] = [];
	for (let i = 0; i < listas.length; i++) {
		for (let j = i + 1; j < listas.length; j++) {
			const a = listas[i]!;
			const b = listas[j]!;
			const ka = claveDeCamelot(a.camelot);
			const kb = claveDeCamelot(b.camelot);
			if (!ka || !kb || sinAdornos(a) === sinAdornos(b)) continue;
			if (hechas.some((h) => h.includes(a.id) && h.includes(b.id))) continue;
			const diferencia = diferenciaTempo(a.tempo!, b.tempo!);
			const e = encaje(ka, kb);
			const tono = e ?? "afinando";
			const puntos = diferencia * 10 + { igual: 0, relativo: 0.4, vecino: 1, afinando: 2.5 }[tono];
			if (diferencia <= 0.1) todas.push({ a, b, diferencia, tono, puntos });
		}
	}
	todas.sort((x, y) => x.puntos - y.puntos);
	const veces = new Map<string, number>();
	return todas
		.filter((p) => {
			const [x, y] = [veces.get(p.a.id) ?? 0, veces.get(p.b.id) ?? 0];
			if (x >= 2 || y >= 2) return false;
			veces.set(p.a.id, x + 1);
			veces.set(p.b.id, y + 1);
			return true;
		})
		.slice(0, cuantas);
}

export function textoPareja(p: Pareja): string {
	const t = {
		igual: "Mismo tono",
		relativo: "Tonos que pegan",
		vecino: "Tonos vecinos",
		afinando: "Pegan afinando un poco",
	}[p.tono];
	const v =
		p.diferencia < 0.02
			? "casi la misma velocidad"
			: p.diferencia < 0.06
				? "velocidades parecidas"
				: "velocidades no muy lejanas";
	return `${t} y ${v}.`;
}
