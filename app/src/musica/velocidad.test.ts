import { describe, expect, it } from "vitest";
import type { Analisis } from "../api/tipos";
import { proyectoNuevo } from "../proyecto/modelo";
import { nivelCambio, opcionesVelocidad, peorCambio, textoCambio, velocidades } from "./velocidad";

const analisis = (tempo: number): Analisis => ({
	version: 1,
	duracion: 200,
	tempo,
	pulsos_por_compas: 4,
	pulsos: [],
	compases: Array.from({ length: 80 }, (_, i) => (i * 240) / tempo),
	tono: null,
	partes: [],
	voz_por_compas: [],
	energia_por_compas: [],
	sonoridad: {},
});

const p = () => {
	const x = proyectoNuevo(
		{ id: "luciernagas", nombre: "LUCIÉRNAGAS", tempo: 130, compases: 104 },
		{ id: "marea", nombre: "LA MAREA" },
	);
	return x;
};
const an = { luciernagas: analisis(130), marea: analisis(92) };
const nombres = { luciernagas: "LUCIÉRNAGAS", marea: "LA MAREA" };

describe("velocidad del mashup", () => {
	it("cuenta cuánto cambia cada canción", () => {
		const vs = velocidades(p(), an);
		expect(vs.map((v) => Math.round(v.cambio * 100))).toEqual([0, 41]);
		expect(textoCambio(vs[1]!.cambio)).toBe("un 41 % más rápida");
		expect(textoCambio(-0.157)).toBe("un 16 % más lenta");
		expect(textoCambio(0.002)).toBe("a su velocidad");
	});
	it("ofrece la de cada canción y la de en medio, y recomienda la de en medio", () => {
		const o = opcionesVelocidad(p(), an, nombres);
		expect(o.map((x) => [x.titulo, x.tempo])).toEqual([
			["Como LUCIÉRNAGAS", 130],
			["Como LA MAREA", 92],
			["A medio camino", 109.5],
		]);
		expect(o.find((x) => x.recomendada)?.titulo).toBe("A medio camino");
		expect(Math.round(peorCambio(p(), an, 109.5) * 100)).toBe(19);
	});
	it("una canción al doble de velocidad no se cuenta como el doble de rápida", () => {
		const x = p();
		const vs = velocidades(x, { luciernagas: analisis(130), marea: analisis(250) });
		expect(Math.round(vs[1]!.normal)).toBe(125);
	});
	it("niveles", () => {
		expect(nivelCambio(0.02)).toBe("bien");
		expect(nivelCambio(-0.07)).toBe("se-nota");
		expect(nivelCambio(0.19)).toBe("mucho");
	});
});
