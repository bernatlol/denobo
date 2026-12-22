import { describe, expect, it } from "vitest";
import { aProyecto, type Foto } from "./grabacion";

const todas = { voz: true, bateria: true, bajo: true, melodia: true };
const sinVoz = { ...todas, voz: false };
const f = (o: Partial<Foto>): Foto => ({
	pulso: 0,
	plato: 0,
	cancion: "A",
	sonando: true,
	compas: 0,
	paso: 1,
	piezas: todas,
	ganancia: 1,
	...o,
});

describe("grabación → Montaje", () => {
	it("une lo que va seguido y corta donde cambió algo", () => {
		const fotos = [
			f({ pulso: 0, compas: 8 }),
			f({ pulso: 16, compas: 12, piezas: sinVoz }), // a los 4 compases se quita la voz
			f({
				pulso: 16,
				plato: 1,
				cancion: "B",
				compas: 20,
				piezas: { voz: true, bateria: false, bajo: false, melodia: false },
			}),
			f({ pulso: 32, plato: 1, cancion: "B", sonando: false, compas: 24 }),
		];
		const p = aProyecto(fotos, 0, 48, 96, { A: "Luciérnagas", B: "La Marea" })!;
		expect(p.nombre).toBe("Directo · Luciérnagas × La Marea");
		expect(p.base).toBe("A");
		const pista = (c: string, pieza: string) => p.pistas.find((x) => x.cancion === c && x.pieza === pieza)!;
		// La batería de A sigue entera (se une en un solo trozo)
		expect(pista("A", "bateria").trozos.map((t) => [t.inicio, t.duracion, t.desdeCompas])).toEqual([[0, 48, 8]]);
		// La voz de A solo los primeros 4 compases
		expect(pista("A", "voz").trozos.map((t) => [t.inicio, t.duracion])).toEqual([[0, 16]]);
		// La voz de B de 16 a 32, desde su compás 20
		expect(pista("B", "voz").trozos.map((t) => [t.inicio, t.duracion, t.desdeCompas])).toEqual([[16, 16, 20]]);
		expect(p.pistas.some((x) => x.cancion === "B" && x.pieza === "bateria")).toBe(false);
	});

	it("si empezó a grabar con la canción ya sonando, el primer trozo arranca en su sitio", () => {
		const p = aProyecto([f({ pulso: -8, compas: 10 })], 0, 16, 120, {})!;
		expect(p.pistas[0]!.trozos[0]).toMatchObject({ inicio: 0, duracion: 16, desdeCompas: 12 });
	});

	it("nada sonando: no hay proyecto", () => {
		expect(aProyecto([f({ sonando: false })], 0, 16, 120, {})).toBeNull();
	});
});
