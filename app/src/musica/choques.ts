// Avisos de choque: los tramos donde suenan a la vez dos voces o dos bajos de canciones distintas.
// No cuentan los fundidos (cuando una entra y la otra sale a la vez es a propósito) ni lo que está callado.
import type { Pieza } from "../api/tipos";
import { duracionEntrada, duracionSalida } from "../audio/plan";
import { finDe, type Proyecto } from "../proyecto/modelo";

export const PIEZAS_QUE_CHOCAN = ["voz", "bajo"] as const satisfies readonly Pieza[];
export type PiezaQueChoca = (typeof PIEZAS_QUE_CHOCAN)[number];

/** Menos que esto (en pulsos) no se avisa: medio compás. */
const MINIMO = 2;
const CALLADO = 0.05;

export interface Choque {
	pieza: PiezaQueChoca;
	/** Pulsos del proyecto */
	desde: number;
	hasta: number;
	/** Las canciones que chocan */
	canciones: string[];
	/** Los trozos que chocan; el último que empieza va el último */
	trozos: string[];
}

interface Lleno {
	cancion: string;
	trozo: string;
	inicio: number;
	desde: number;
	hasta: number;
}

export function choques(p: Proyecto): Choque[] {
	const r: Choque[] = [];
	const ignorados = new Set(p.ignoradas);
	for (const pieza of PIEZAS_QUE_CHOCAN) {
		const llenos: Lleno[] = [];
		for (const pista of p.pistas) {
			if (pista.pieza !== pieza || pista.silenciada || pista.volumen < CALLADO) continue;
			for (const t of pista.trozos) {
				if (t.volumen < CALLADO) continue;
				const desde = t.inicio + duracionEntrada(t);
				const hasta = finDe(t) - duracionSalida(t);
				if (hasta - desde > 1e-6) llenos.push({ cancion: pista.cancion, trozo: t.id, inicio: t.inicio, desde, hasta });
			}
		}
		const bordes = [...new Set(llenos.flatMap((l) => [l.desde, l.hasta]))].sort((a, b) => a - b);
		let abierto: Choque | null = null;
		for (let i = 0; i + 1 < bordes.length; i++) {
			const a = bordes[i]!;
			const b = bordes[i + 1]!;
			const suenan = llenos.filter((l) => l.desde <= a + 1e-6 && l.hasta >= b - 1e-6);
			const canciones = [...new Set(suenan.map((l) => l.cancion))];
			const choca = canciones.length >= 2 && !suenan.some((l) => ignorados.has(l.trozo));
			if (!choca) {
				abierto = cerrar(abierto, r);
				continue;
			}
			const trozos = [...suenan].sort((x, y) => x.inicio - y.inicio).map((l) => l.trozo);
			if (abierto && Math.abs(abierto.hasta - a) < 1e-6 && mismas(abierto.trozos, trozos)) abierto.hasta = b;
			else {
				cerrar(abierto, r);
				abierto = { pieza, desde: a, hasta: b, canciones, trozos };
			}
		}
		cerrar(abierto, r);
	}
	return r.sort((x, y) => x.desde - y.desde);
}

function cerrar(c: Choque | null, r: Choque[]): null {
	if (c && c.hasta - c.desde >= MINIMO - 1e-6) r.push(c);
	return null;
}

function mismas(a: string[], b: string[]): boolean {
	return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** «compás 9», «compases 9 a 16». */
export function compasesDe(c: Pick<Choque, "desde" | "hasta">): string {
	const c1 = Math.floor(c.desde / 4) + 1;
	const c2 = Math.max(c1, Math.ceil(c.hasta / 4));
	return c1 === c2 ? `compás ${c1}` : `compases ${c1} a ${c2}`;
}
