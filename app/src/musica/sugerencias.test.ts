import { describe, expect, it } from "vitest";
import type { Analisis } from "../api/tipos";
import { buscarTrozo, colocarParte, grupoDe, type Proyecto, pistaDe, proyectoNuevo } from "../proyecto/modelo";
import { partesEnProyecto, principiosDeFrase, sugerencias } from "./sugerencias";

function analisis(tempo: number, tonica: number, menor: boolean): Analisis {
	const compas = 240 / tempo;
	const compases = Array.from({ length: 65 }, (_, i) => i * compas);
	return {
		version: 1,
		duracion: 64 * compas,
		tempo,
		tempo_estable: true,
		pulsos_por_compas: 4,
		pulsos: [],
		compases,
		tono: { tonica, modo: menor ? "menor" : "mayor", nombre: "", corto: "", camelot: "", fuerza: 1 },
		partes: [
			{ nombre: "Intro", tipo: "intro", desde_compas: 0, hasta_compas: 8, desde: 0, hasta: 8 * compas },
			{
				nombre: "Estribillo",
				tipo: "estribillo",
				desde_compas: 8,
				hasta_compas: 24,
				desde: 8 * compas,
				hasta: 24 * compas,
			},
			{ nombre: "Verso", tipo: "verso", desde_compas: 24, hasta_compas: 64, desde: 24 * compas, hasta: 64 * compas },
		],
		voz_por_compas: [],
		energia_por_compas: [],
		sonoridad: { mezcla: -9, voz: -14, bateria: -12, bajo: -13, melodia: -15 },
	};
}

function montar(
	tempoB: number,
	tonicaB: number,
	vozB: number,
): { p: Proyecto; id: string; an: Record<string, Analisis> } {
	const an = {
		A: analisis(96, 9, true),
		B: {
			...analisis(tempoB, tonicaB, true),
			sonoridad: { mezcla: -8, voz: vozB, bateria: -12, bajo: -13, melodia: -15 },
		},
	};
	const p = proyectoNuevo(
		{ id: "A", nombre: "Uno – Luciérnagas", tempo: 96, compases: 64 },
		{ id: "B", nombre: "Dos – La Marea" },
	);
	const [id] = colocarParte(p, {
		cancion: "B",
		piezas: ["voz"],
		desdeCompas: 8,
		hastaCompas: 16,
		inicio: 34,
		paso: 1,
		nombre: "Estribillo",
	});
	return { p, id: id!, an };
}

const nombres = { A: "Luciérnagas", B: "La Marea" };

describe("sugerencias", () => {
	it("propone velocidad, sitio, tono, volumen y que no se pisen las voces", () => {
		const { p, id, an } = montar(104, 3, -8); // 104 BPM, Mi♭ menor (choca con La menor), voz 6 dB más fuerte
		const s = sugerencias(p, id, an, nombres);
		expect(s.map((x) => x.tipo)).toEqual(["velocidad", "sitio", "tono", "volumen", "pisan"]);
		expect(s.find((x) => x.tipo === "sitio")!.boton).toBe("Mover al compás 9");
	});

	it("cada sugerencia, al aplicarse, desaparece", () => {
		const { p, id, an } = montar(104, 3, -8);
		let actual = structuredClone(p);
		for (const tipo of ["velocidad", "sitio", "tono", "volumen", "pisan"] as const) {
			const s = sugerencias(actual, id, an, nombres).find((x) => x.tipo === tipo)!;
			const copia = structuredClone(actual);
			s.aplicar(copia);
			actual = copia;
			expect(sugerencias(actual, id, an, nombres).some((x) => x.tipo === tipo)).toBe(false);
		}
		// La voz de la base se ha quitado justo donde entra la otra (compases 9 a 16)
		const vozA = pistaDe(actual, "A", "voz")!;
		expect(vozA.trozos.map((t) => [t.inicio, t.inicio + t.duracion])).toEqual([
			[0, 32],
			[64, 256],
		]);
		expect(buscarTrozo(actual, id)!.trozo.inicio).toBe(32);
	});

	it("si todo encaja, no sugiere nada", () => {
		const { p, an } = montar(96, 9, -14);
		const [id] = colocarParte(p, {
			cancion: "B",
			piezas: ["voz"],
			desdeCompas: 8,
			hastaCompas: 16,
			inicio: 32,
			paso: 1,
		});
		const voz = pistaDe(p, "A", "voz")!;
		voz.silenciada = true;
		expect(sugerencias(p, id!, an, nombres)).toEqual([]);
	});

	it("agrupa los trozos colocados juntos", () => {
		const p = proyectoNuevo({ id: "A", nombre: "A", tempo: 96, compases: 64 }, { id: "B", nombre: "B" });
		const ids = colocarParte(p, {
			cancion: "B",
			piezas: ["voz", "melodia"],
			desdeCompas: 8,
			hastaCompas: 16,
			inicio: 32,
			paso: 1,
		});
		expect(
			grupoDe(p, ids[0]!)
				.map((g) => g.trozo.id)
				.sort(),
		).toEqual([...ids].sort());
	});
});

describe("partes de la base en el proyecto", () => {
	it("al empezar, la base suena entera desde su principio", () => {
		const p = proyectoNuevo({ id: "A", nombre: "Base", tempo: 120, compases: 64 });
		const an = { A: analisis(120, 9, true) };
		expect(principiosDeFrase(p, an)).toEqual([0, 32, 96]);
	});

	it("con el estribillo puesto en el compás 1, ahí está el estribillo (y no la intro)", () => {
		const p = proyectoNuevo({ id: "A", nombre: "Base", tempo: 120, compases: 64 });
		const an = { A: analisis(120, 9, true) };
		for (const pista of p.pistas) pista.trozos = [];
		colocarParte(p, {
			cancion: "A",
			piezas: ["voz", "bateria"],
			desdeCompas: 8,
			hastaCompas: 24,
			inicio: 0,
			paso: 1,
			nombre: "Estribillo",
		});
		const partes = partesEnProyecto(p, an);
		expect(partes.map((x) => [x.parte.nombre, x.inicio, x.fin])).toEqual([["Estribillo", 0, 64]]);
		expect(principiosDeFrase(p, an)).toEqual([0]);
	});

	it("un trozo que coge una parte por la mitad no cuenta como principio de frase", () => {
		const p = proyectoNuevo({ id: "A", nombre: "Base", tempo: 120, compases: 64 });
		const an = { A: analisis(120, 9, true) };
		for (const pista of p.pistas) pista.trozos = [];
		colocarParte(p, {
			cancion: "A",
			piezas: ["bateria"],
			desdeCompas: 4,
			hastaCompas: 12,
			inicio: 16,
			paso: 1,
			nombre: "",
		});
		const partes = partesEnProyecto(p, an);
		expect(partes.map((x) => [x.parte.nombre, x.inicio, x.fin, x.empieza])).toEqual([
			["Intro", 16, 32, false],
			["Estribillo", 32, 48, true],
		]);
		expect(principiosDeFrase(p, an)).toEqual([32]);
	});
});
