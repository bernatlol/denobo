// Plan de una pista: qué hace su nodo y cuándo (en pulsos del proyecto). Sin audio: se puede probar.
import type { Analisis } from "../api/tipos";
import { pasoDeCompas, tramos } from "../musica/rejilla";
import { finDe, type Pista, type Trozo } from "../proyecto/modelo";

export type Evento =
	| { tipo: "empieza"; pulso: number; entrada: number; velocidad: number; trozo: Trozo }
	| { tipo: "compas"; pulso: number; entrada: number; velocidad: number; trozo: Trozo }
	| { tipo: "sale"; pulso: number; velocidad: number; trozo: Trozo }
	| { tipo: "acaba"; pulso: number; trozo: Trozo };

/** `tonoCancion`: semitonos que se mueve la canción entera; se suman al afinado de cada trozo. */
export function eventosDePista(pista: Pista, analisis: Analisis, tempo: number, tonoCancion = 0): Evento[] {
	const paso = pasoDeCompas(analisis.tempo, tempo);
	const trozos = [...pista.trozos].sort((a, b) => a.inicio - b.inicio);
	const salida: Evento[] = [];
	trozos.forEach((original, i) => {
		const trozo = tonoCancion ? { ...original, tono: original.tono + tonoCancion } : original;
		const lista = tramos({ ...trozo, paso }, analisis.compases, tempo);
		const sale = duracionSalida(trozo) > 0 ? finDe(trozo) - duracionSalida(trozo) : null;
		// El frenazo lleva su propia velocidad: los compases que caen dentro no la tocan
		const corta = sale !== null && trozo.salida === "frenazo" ? sale : Number.POSITIVE_INFINITY;
		let velocidad = 1;
		lista.forEach((t, k) => {
			if (k === 0) salida.push({ tipo: "empieza", pulso: t.pulso, entrada: t.entrada, velocidad: t.velocidad, trozo });
			else if (k < lista.length - 1 && t.pulso < corta - 1e-9)
				salida.push({ tipo: "compas", pulso: t.pulso, entrada: t.entrada, velocidad: t.velocidad, trozo });
			if (sale !== null && t.pulso <= sale + 1e-9) velocidad = t.velocidad;
		});
		if (sale !== null) {
			// Va detrás de los eventos de su mismo pulso
			let j = salida.length;
			while (j > 0 && salida[j - 1]!.pulso > sale + 1e-9) j--;
			salida.splice(j, 0, { tipo: "sale", pulso: sale, velocidad, trozo });
		}
		const siguiente = trozos[i + 1];
		// Si el siguiente empieza justo donde acaba este, no hace falta pararse
		if (!siguiente || siguiente.inicio > finDe(trozo) + 1e-6)
			salida.push({ tipo: "acaba", pulso: finDe(trozo), trozo });
	});
	return salida;
}

/** Dónde está la canción (segundos) en un pulso que cae dentro de un trozo, y a qué velocidad va. */
export function estadoEn(
	eventos: Evento[],
	pulso: number,
	tempo: number,
): { entrada: number; velocidad: number; trozo: Trozo } | null {
	let ultimo: Extract<Evento, { tipo: "empieza" | "compas" }> | null = null;
	for (const e of eventos) {
		if (e.pulso > pulso + 1e-9) break;
		if (e.tipo === "acaba") ultimo = null;
		else if (e.tipo !== "sale") ultimo = e;
	}
	if (!ultimo || pulso >= finDe(ultimo.trozo) - 1e-9) return null;
	const sxp = 60 / tempo;
	return {
		entrada: ultimo.entrada + (pulso - ultimo.pulso) * sxp * ultimo.velocidad,
		velocidad: ultimo.velocidad,
		trozo: ultimo.trozo,
	};
}

/** Lo que dura cada tipo de entrada si no se elige otra cosa, en pulsos. */
function entradaNormal(t: Trozo): number {
	switch (t.entrada) {
		case "limpia":
			return Math.min(1, t.duracion / 4);
		case "filtro":
			return t.duracion / 3;
		case "graves":
			return t.duracion / 2;
		default:
			return 0;
	}
}

/** Lo que dura cada tipo de salida si no se elige otra cosa, en pulsos. */
function salidaNormal(t: Trozo): number {
	switch (t.salida) {
		case "suave":
		case "eco":
			return Math.min(1, t.duracion / 4);
		case "largo":
			return Math.min(8, t.duracion / 2);
		case "filtro":
			return Math.min(8, t.duracion / 3);
		case "frenazo":
			return Math.min(2, t.duracion / 2);
		case "subida":
			return Math.min(8, t.duracion / 2);
		default:
			return 0;
	}
}

/** Cuánto duran la entrada y la salida de un trozo, en pulsos. Nunca se pisan: manda la entrada. */
export function formas(t: Trozo): { entrada: number; salida: number } {
	const entrada = t.entrada === "golpe" ? 0 : Math.min(t.duracion, Math.max(0, t.largoEntrada ?? entradaNormal(t)));
	const tipo = t.salida ?? "golpe";
	const salida = tipo === "golpe" ? 0 : Math.min(t.duracion - entrada, Math.max(0, t.largoSalida ?? salidaNormal(t)));
	return { entrada, salida };
}

/** Duración de la entrada, en pulsos (lo usan el motor y la pantalla). */
export function duracionEntrada(t: Trozo): number {
	return formas(t).entrada;
}

/** Duración de la salida, en pulsos. */
export function duracionSalida(t: Trozo): number {
	return formas(t).salida;
}
