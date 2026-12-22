import { describe, expect, it } from "vitest";
import type { Analisis } from "../api/tipos";
import type { Pista } from "../proyecto/modelo";
import { estadoEn, eventosDePista, formas } from "./plan";

const analisis = { tempo: 120, compases: Array.from({ length: 40 }, (_, i) => 1 + i * 2) } as unknown as Analisis;
const trozo = (id: string, inicio: number, duracion: number, desdeCompas: number) => ({
	id,
	inicio,
	duracion,
	desdeCompas,
	tono: 0,
	volumen: 1,
	entrada: "limpia" as const,
});

describe("plan de una pista", () => {
	const pista: Pista = {
		id: "p",
		cancion: "c",
		pieza: "voz",
		volumen: 1,
		silenciada: false,
		trozos: [trozo("b", 16, 8, 10), trozo("a", 0, 8, 2), trozo("c", 24, 4, 0)],
	};
	const ev = eventosDePista(pista, analisis, 120);
	it("eventos en orden, sin parar entre trozos pegados", () => {
		expect(ev.map((e) => `${e.tipo}@${e.pulso}`)).toEqual([
			"empieza@0",
			"compas@4",
			"acaba@8",
			"empieza@16",
			"compas@20",
			"empieza@24",
			"acaba@28",
		]);
		expect(ev[0]).toMatchObject({ entrada: 5, velocidad: 1 });
	});
	it("estado a mitad de un trozo", () => {
		expect(estadoEn(ev, 6, 120)).toMatchObject({ entrada: 8, velocidad: 1 });
		expect(estadoEn(ev, 10, 120)).toBeNull();
		expect(estadoEn(ev, 24, 120)?.trozo.id).toBe("c");
		expect(estadoEn(ev, 30, 120)).toBeNull();
	});
	it("a otro tempo la canción se estira", () => {
		const e = eventosDePista(pista, analisis, 100);
		expect(e[0]).toMatchObject({ velocidad: 100 / 120 });
	});
});

describe("salidas", () => {
	const base = { id: "t", inicio: 0, duracion: 16, desdeCompas: 0, tono: 0, volumen: 1, entrada: "golpe" as const };
	it("sin salida, como antes: se corta al final", () => {
		expect(formas(base)).toEqual({ entrada: 0, salida: 0 });
	});
	it("cada salida tiene su duración normal y se puede cambiar", () => {
		expect(formas({ ...base, salida: "suave" }).salida).toBe(1);
		expect(formas({ ...base, salida: "largo" }).salida).toBe(8);
		expect(formas({ ...base, salida: "frenazo" }).salida).toBe(2);
		expect(formas({ ...base, salida: "largo", largoSalida: 4 }).salida).toBe(4);
		expect(formas({ ...base, salida: "golpe", largoSalida: 4 }).salida).toBe(0);
	});
	it("la entrada y la salida nunca se pisan", () => {
		const f = formas({ ...base, entrada: "limpia", largoEntrada: 12, salida: "largo", largoSalida: 8 });
		expect(f).toEqual({ entrada: 12, salida: 4 });
	});
	it("la salida es un evento antes del final, y el frenazo se salta los compases de dentro", () => {
		const pista: Pista = {
			id: "p",
			cancion: "c",
			pieza: "voz",
			volumen: 1,
			silenciada: false,
			trozos: [{ ...base, salida: "frenazo", largoSalida: 6 }],
		};
		const ev = eventosDePista(pista, analisis, 120);
		expect(ev.map((e) => `${e.tipo}@${e.pulso}`)).toEqual(["empieza@0", "compas@4", "compas@8", "sale@10", "acaba@16"]);
		const suave = eventosDePista({ ...pista, trozos: [{ ...base, salida: "suave" }] }, analisis, 120);
		expect(suave.map((e) => `${e.tipo}@${e.pulso}`)).toEqual([
			"empieza@0",
			"compas@4",
			"compas@8",
			"compas@12",
			"sale@15",
			"acaba@16",
		]);
		expect(estadoEn(suave, 15.5, 120)?.trozo.id).toBe("t");
	});
});
