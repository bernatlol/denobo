import { describe, expect, it } from "vitest";
import type { Analisis, Pieza } from "../api/tipos";
import { eventosDePista } from "../audio/plan";
import { colocarParte, esquemaProyecto, type Proyecto, proyectoNuevo } from "../proyecto/modelo";
import { encajanTodas, estaEn, limpiarTonos, opcionesTono, pulsosDeVoz, tonosCanciones } from "./tonoMashup";

function analisis(tonica: number, menor: boolean): Analisis {
	const compas = 240 / 100;
	return {
		version: 1,
		duracion: 64 * compas,
		tempo: 100,
		tempo_estable: true,
		pulsos_por_compas: 4,
		pulsos: [],
		compases: Array.from({ length: 65 }, (_, i) => i * compas),
		tono: { tonica, modo: menor ? "menor" : "mayor", nombre: "", corto: "", camelot: "", fuerza: 1 },
		partes: [],
		voz_por_compas: [],
		energia_por_compas: [],
		sonoridad: { mezcla: -9, voz: -14, bateria: -12, bajo: -13, melodia: -15 },
	};
}

/** A en La menor (la base, con su voz entera) y B con el tono que se diga y la pieza que se diga. */
function montar(tonicaB: number, piezaB: Pieza): { p: Proyecto; an: Record<string, Analisis> } {
	const p = proyectoNuevo({ id: "A", nombre: "A", tempo: 100, compases: 64 }, { id: "B", nombre: "B" });
	colocarParte(p, { cancion: "B", piezas: [piezaB], desdeCompas: 8, hastaCompas: 16, inicio: 32, paso: 1 });
	return { p, an: { A: analisis(9, true), B: analisis(tonicaB, true) } };
}

const nombres = { A: "Luciérnagas", B: "La Marea" };

describe("tono del mashup", () => {
	it("si ya encajan, lo mejor es dejarlas como están", () => {
		const { p, an } = montar(9, "voz");
		const o = opcionesTono(p, an, nombres);
		expect(o[0]!.titulo).toBe("Su tono de siempre");
		expect(o[0]!.recomendada).toBe(true);
		expect(encajanTodas(p, an)).toBe(true);
	});

	it("da el tono de cada una y a medio camino, que mueve menos", () => {
		const { p, an } = montar(0, "voz"); // Do menor con La menor: chocan; B tendría que bajar 3
		expect(encajanTodas(p, an)).toBe(false);
		const o = opcionesTono(p, an, nombres);
		expect(o.map((x) => x.titulo)).toEqual(["En el tono de Luciérnagas", "En el tono de La Marea", "A medio camino"]);
		expect(o[0]!.tonos).toEqual({ A: 0, B: -3 });
		expect(o[1]!.tonos).toEqual({ A: 3, B: 0 });
		const medio = o[2]!;
		expect(medio.tonos.B! - medio.tonos.A!).toBe(-3);
		expect(Math.max(Math.abs(medio.tonos.A!), Math.abs(medio.tonos.B!))).toBe(2);
		expect(medio.recomendada).toBe(true);
	});

	it("a medio camino, se mueve más la canción con menos voz", () => {
		const conVoz = montar(0, "voz");
		// B tiene 8 compases de voz y A la voz entera: B se mueve 2 y A 1
		expect(pulsosDeVoz(conVoz.p, "B")).toBeLessThan(pulsosDeVoz(conVoz.p, "A"));
		const m1 = opcionesTono(conVoz.p, conVoz.an, nombres).find((x) => x.titulo === "A medio camino")!;
		expect(m1.tonos).toEqual({ A: 1, B: -2 });
		// Sin la voz de A, la que tiene menos voz es A: ahora A se mueve 2 y B 1
		const sinVozA = montar(0, "voz");
		for (const pista of sinVozA.p.pistas) if (pista.cancion === "A" && pista.pieza === "voz") pista.trozos = [];
		const m2 = opcionesTono(sinVozA.p, sinVozA.an, nombres).find((x) => x.titulo === "A medio camino")!;
		expect(m2.tonos).toEqual({ A: 2, B: -1 });
	});

	it("los tonos aplicados encajan, y se guardan sin ceros", () => {
		const { p, an } = montar(0, "voz");
		for (const o of opcionesTono(p, an, nombres)) {
			p.tonos = limpiarTonos(o.tonos);
			expect(estaEn(p, o.tonos)).toBe(true);
			expect(encajanTodas(p, an)).toBe(true);
		}
		expect(limpiarTonos({ A: 0, B: 0 })).toBeUndefined();
		p.tonos = { B: -2 };
		expect(tonosCanciones(p, an).map((t) => t.semitonos)).toEqual([0, -2]);
	});

	it("el motor suma el tono de la canción al afinado de cada trozo", () => {
		const { p, an } = montar(0, "voz");
		const pista = p.pistas.find((x) => x.cancion === "B" && x.pieza === "voz")!;
		pista.trozos[0]!.tono = 1;
		const ev = eventosDePista(pista, an.B!, 100, -3).find((e) => e.tipo === "empieza")!;
		expect(ev.trozo.tono).toBe(-2);
		expect(pista.trozos[0]!.tono).toBe(1);
	});

	it("los proyectos sin tonos se abren igual", () => {
		const { p } = montar(0, "voz");
		const { tonos: _t, ...viejo } = p;
		expect(esquemaProyecto.parse(viejo).tonos).toBeUndefined();
		expect(esquemaProyecto.parse({ ...viejo, tonos: { B: -2 } }).tonos).toEqual({ B: -2 });
	});
});
