import { describe, expect, it } from "vitest";
import type { Analisis } from "../api/tipos";
import { esquemaProyecto, finDe, type Proyecto, type Trozo, volumenEn } from "../proyecto/modelo";
import { juntas, ponerTransicion, porQueNo, TRANSICIONES } from "./transiciones";

function analisis(tempo: number, n = 100): Analisis {
	const compases = Array.from({ length: n + 1 }, (_, i) => (i * 240) / tempo);
	return {
		version: 1,
		duracion: (n * 240) / tempo,
		tempo,
		pulsos_por_compas: 4,
		pulsos: [],
		compases,
		tono: null,
		partes: [],
		voz_por_compas: compases.map(() => 1),
		energia_por_compas: compases.map(() => 1),
		sonoridad: {},
	};
}
const A = { a: analisis(100), b: analisis(100) };
let n = 0;
const trozo = (inicio: number, fin: number, desdeCompas = 20): Trozo => ({
	id: `t${n++}`,
	inicio,
	duracion: fin - inicio,
	desdeCompas,
	tono: 0,
	volumen: 1,
	entrada: "golpe",
});
/** La canción A suena entera hasta el compás 16 y entra la B; la batería de A sigue. */
function mashup(): Proyecto {
	n = 0;
	const pista = (cancion: string, pieza: "voz" | "bateria" | "bajo" | "melodia", trozos: Trozo[]) => ({
		id: `${cancion}-${pieza}`,
		cancion,
		pieza,
		volumen: 1,
		silenciada: false,
		trozos,
	});
	return {
		version: 1,
		nombre: "x",
		tempo: 100,
		base: "a",
		canciones: ["a", "b"],
		ignoradas: [],
		origen: "montaje",
		pistas: [
			pista("a", "voz", [trozo(0, 64, 0)]),
			pista("a", "bateria", [trozo(0, 200, 0)]),
			pista("a", "bajo", [trozo(0, 64, 0)]),
			pista("a", "melodia", [trozo(0, 64, 0)]),
			pista("b", "voz", [trozo(66, 200, 20.5)]),
			pista("b", "bajo", [trozo(64, 200)]),
			pista("b", "melodia", [trozo(64, 200)]),
		],
	};
}
const linea = (t: Trozo) => t.desdeCompas * 4 - t.inicio;

describe("juntas", () => {
	it("junta lo que cambia en el mismo compás y no cuenta el principio ni el final", () => {
		const j = juntas(mashup(), A);
		expect(j).toHaveLength(1);
		expect(j[0]!.pulso).toBe(64);
		expect(j[0]!.entran).toHaveLength(3);
		expect(j[0]!.salen).toHaveLength(3);
	});
	it("un corte por el que la canción sigue igual no es una junta", () => {
		const p = mashup();
		p.pistas = p.pistas.slice(0, 1);
		p.pistas[0]!.trozos = [trozo(0, 40, 0), trozo(40, 200, 10)];
		expect(juntas(p, A)).toHaveLength(0);
	});
});

describe("transiciones", () => {
	for (const { id } of TRANSICIONES)
		it(`${id}: nada se pisa, nada se mueve de su sitio y el proyecto sigue siendo válido`, () => {
			const p = mashup();
			const j = juntas(p, A)[0]!;
			expect(porQueNo(p, A, j, id)).toBeNull();
			ponerTransicion(p, A, j, id);
			esquemaProyecto.parse(p);
			for (const x of p.pistas) {
				const sitio = x.cancion === "a" ? 0 : 16;
				for (const [i, t] of x.trozos.entries()) {
					expect(t.desdeCompas).toBeGreaterThanOrEqual(0);
					if (t.nombre !== "Redoble") expect(linea(t)).toBeCloseTo(sitio, 6);
					if (i > 0) expect(t.inicio).toBeGreaterThanOrEqual(finDe(x.trozos[i - 1]!) - 1e-6);
				}
			}
		});

	it("en el cambio de graves los dos bajos se cruzan solo un compás", () => {
		const p = mashup();
		ponerTransicion(p, A, juntas(p, A)[0]!, "graves");
		const bajo = (c: string) => p.pistas.find((x) => x.cancion === c && x.pieza === "bajo")!.trozos[0]!;
		expect(finDe(bajo("a")) - bajo("b").inicio).toBe(4);
		expect(p.pistas.find((x) => x.id === "b-melodia")!.trozos[0]!.inicio).toBe(48);
	});
	it("en el parón no suena nada los dos golpes de antes, y luego todo vuelve", () => {
		const p = mashup();
		ponerTransicion(p, A, juntas(p, A)[0]!, "paron");
		const suena = (pulso: number) =>
			p.pistas
				.flatMap((x) => x.trozos)
				.filter((t) => t.inicio <= pulso && finDe(t) > pulso && volumenEn(t.puntos, pulso - t.inicio) > 0.01).length;
		expect(suena(61)).toBe(4);
		expect(suena(63)).toBe(0);
		expect(suena(64.1)).toBe(3);
	});
	it("en solo voz solo canta la voz", () => {
		const p = mashup();
		ponerTransicion(p, A, juntas(p, A)[0]!, "voz");
		const suenan = p.pistas.filter((x) =>
			x.trozos.some((t) => t.inicio <= 60 && finDe(t) > 60 && volumenEn(t.puntos, 60 - t.inicio) > 0.01),
		);
		expect(suenan.map((x) => x.pieza)).toEqual(["voz"]);
	});
	it("dice por qué no se puede", () => {
		const p = mashup();
		p.pistas = p.pistas.filter((x) => x.pieza === "voz");
		const j = juntas(p, A)[0]!;
		expect(porQueNo(p, A, j, "redoble")).toContain("batería");
		expect(porQueNo(p, A, j, "graves")).toContain("solo voz");
	});
});
