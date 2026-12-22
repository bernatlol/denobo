import { describe, expect, it } from "vitest";
import type { Analisis, Oido, Pieza } from "../api/tipos";
import { duracionProyecto, esquemaProyecto, finDe, type Proyecto, volumenEn } from "../proyecto/modelo";
import {
	type CancionAuto,
	cambiarBloque,
	DESEOS_NORMALES,
	huella,
	montarPlan,
	planear,
	respiro,
	tonosComunes,
	velocidadComun,
} from "./automatico";

const ESCALA = [0, 2, 3, 5, 7, 8, 10]; // menor
function notas(tonica: number, grado: number): number[] {
	const v = new Array<number>(12).fill(0.02);
	for (const [k, peso] of [
		[0, 1],
		[2, 0.8],
		[4, 0.9],
	] as const)
		v[(tonica + ESCALA[(grado + k) % 7]!) % 12] = peso;
	const s = v.reduce((a, b) => a + b, 0);
	return v.map((x) => x / s);
}
/** Una canción inventada: verso y estribillo de 8 compases, con sus acordes, y la voz que respira en cada compás. */
function cancion(id: string, tempo: number, tonica: number, n = 80): CancionAuto {
	const compases = Array.from({ length: n + 1 }, (_, i) => (i * 240) / tempo);
	const partes = [{ nombre: "Intro", tipo: "intro", desde_compas: 0, hasta_compas: 4 }];
	for (let c = 4, k = 0; c + 8 <= n; c += 8, k++)
		partes.push({ nombre: "P", tipo: k % 2 ? "estribillo" : "verso", desde_compas: c, hasta_compas: c + 8 });
	const voz = Array.from({ length: n }, (_, i) => (i < 4 ? 0 : 1));
	const estribillo = (i: number) =>
		partes.some((p) => p.tipo === "estribillo" && i >= p.desde_compas && i < p.hasta_compas);
	const grados = [0, 5, 2, 6];
	const analisis: Analisis = {
		version: 1,
		duracion: (n * 240) / tempo,
		tempo,
		pulsos_por_compas: 4,
		pulsos: [],
		compases,
		tono: { tonica, modo: "menor", nombre: "", corto: "", camelot: "", fuerza: 1 },
		partes: partes.map((p) => ({ ...p, desde: 0, hasta: 0 })),
		voz_por_compas: voz,
		energia_por_compas: voz.map((_, i) => (estribillo(i) ? 1 : 0.6)),
		sonoridad: {},
	};
	const fuerza = Object.fromEntries(
		(["voz", "bateria", "bajo", "melodia"] as Pieza[]).map((p) => [
			p,
			voz.map((v, i) => (p === "voz" ? (v ? -18 : -80) : estribillo(i) ? -18 : -24)),
		]),
	) as Record<Pieza, number[]>;
	const oido: Oido = {
		rejilla_n: 0,
		por_compas: 16,
		notas_voz: voz.map((v, i) => (v ? notas(tonica, grados[i % 4]!) : new Array(12).fill(0))),
		notas_musica: voz.map((_, i) => notas(tonica, grados[i % 4]!)),
		fuerza,
		voz_fina: Array.from({ length: n * 16 }, (_, i) => (i < 64 ? -90 : i % 16 >= 14 ? -70 : -18)),
	};
	return { id, nombre: id.toUpperCase(), analisis, oido };
}

const A = cancion("a", 100, 9);
const B = cancion("b", 92, 11);
const paraTodos = (hacer: (p: Proyecto, semilla: number) => void) => {
	for (let s = 0; s < 24; s++)
		for (const voz of ["primera", "repartida", "segunda"] as const)
			for (const largo of ["corto", "normal", "largo"] as const)
				for (const fuerza of ["tranquila", "normal", "fuerte"] as const)
					hacer(montarPlan(A, B, planear(A, B, s, { voz, largo, fuerza })), s);
};

describe("velocidad y tono", () => {
	it("busca una velocidad a medio camino, aunque una esté medida al doble", () => {
		expect(velocidadComun(100, 90)).toBe(95);
		expect(velocidadComun(180, 90)).toBe(90);
		expect(velocidadComun(128, 128)).toBe(128);
	});
	it("mueve las dos canciones para que acaben en el mismo tono", () => {
		const [a, b] = tonosComunes(A, B);
		expect(b - a).toBe(-2);
		expect([a, b]).toEqual([1, -1]);
	});
});

it("corta la voz donde respira", () => {
	expect(respiro(A.oido, 12, 0.5, 0.2)).toBeCloseTo(12 - 1 / 16, 6);
});

describe("mashup entero", () => {
	it("siempre sale un proyecto válido, sin trozos que se pisen ni compases que no existen", () => {
		paraTodos((p) => {
			expect(huella(esquemaProyecto.parse(JSON.parse(JSON.stringify(p))))).toBe(huella(p));
			for (const x of p.pistas) {
				const c = x.cancion === "a" ? A : B;
				for (const [i, t] of x.trozos.entries()) {
					expect(t.duracion).toBeGreaterThan(0);
					expect(t.inicio).toBeGreaterThanOrEqual(0);
					expect(t.desdeCompas).toBeGreaterThanOrEqual(0);
					expect(t.desdeCompas + t.duracion / 4).toBeLessThanOrEqual(c.analisis.compases.length - 1 + 1.01);
					if (i > 0) expect(t.inicio).toBeGreaterThanOrEqual(finDe(x.trozos[i - 1]!) - 1e-6);
				}
			}
		});
	});
	it("nunca cantan las dos voces a la vez, y se oyen las dos", () => {
		paraTodos((p) => {
			const voces = p.pistas.filter((x) => x.pieza === "voz");
			const [a, b] = voces.map((x) => x.trozos) as [(typeof voces)[0]["trozos"], (typeof voces)[0]["trozos"]];
			expect(a.length).toBeGreaterThan(0);
			expect(b.length).toBeGreaterThan(0);
			for (const x of a)
				for (const y of b) expect(Math.min(finDe(x), finDe(y)) - Math.max(x.inicio, y.inicio)).toBeLessThan(0.3);
		});
	});
	it("no se queda en silencio salvo en un parón", () => {
		paraTodos((p) => {
			for (let x = 0.5; x < duracionProyecto(p); x += 1) {
				const suena = p.pistas.some((q) =>
					q.trozos.some((t) => t.inicio <= x && finDe(t) > x && volumenEn(t.puntos, x - t.inicio) > 0.01),
				);
				if (!suena) expect(x % 4).toBeGreaterThan(2);
			}
		});
	});
	it("con la misma semilla sale el mismo, y con otra, otro", () => {
		const uno = (s: number) => huella(montarPlan(A, B, planear(A, B, s, DESEOS_NORMALES)));
		expect(uno(3)).toBe(uno(3));
		expect(new Set([0, 1, 2, 3, 4, 5].map(uno)).size).toBe(6);
	});
	it("«más voz de» cumple", () => {
		const pulsos = (voz: "primera" | "segunda", id: string) => {
			let n = 0;
			for (let s = 0; s < 8; s++)
				for (const x of montarPlan(A, B, planear(A, B, s, { ...DESEOS_NORMALES, voz })).pistas)
					if (x.pieza === "voz" && x.cancion === id) for (const t of x.trozos) n += t.duracion;
			return n;
		};
		expect(pulsos("primera", "a")).toBeGreaterThan(2 * pulsos("primera", "b"));
		expect(pulsos("segunda", "b")).toBeGreaterThan(2 * pulsos("segunda", "a"));
	});
	it("cambiar un bloque deja los demás igual", () => {
		const plan = planear(A, B, 1, DESEOS_NORMALES);
		for (let vez = 1; vez <= 6; vez++)
			for (const i of plan.bloques.keys()) {
				const nuevo = cambiarBloque(A, B, plan, i, vez);
				expect(nuevo.bloques.filter((_, k) => k !== i)).toEqual(plan.bloques.filter((_, k) => k !== i));
				esquemaProyecto.parse(montarPlan(A, B, nuevo));
			}
	});
});
