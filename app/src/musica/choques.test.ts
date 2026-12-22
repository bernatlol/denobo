import { describe, expect, it } from "vitest";
import { colocarParte, type Proyecto, pistaDe, proyectoNuevo } from "../proyecto/modelo";
import { choques, compasesDe } from "./choques";

/** A es la base (todas sus piezas, 64 compases); B pone su voz en los compases 9 a 16 del mashup. */
function montar(): { p: Proyecto; voz: string } {
	const p = proyectoNuevo({ id: "A", nombre: "A", tempo: 100, compases: 64 }, { id: "B", nombre: "B" });
	const [voz] = colocarParte(p, { cancion: "B", piezas: ["voz"], desdeCompas: 0, hastaCompas: 8, inicio: 32, paso: 1 });
	return { p, voz: voz! };
}

describe("avisos de choque", () => {
	it("avisa donde suenan dos voces, y el último trozo en entrar va el último", () => {
		const { p, voz } = montar();
		const c = choques(p);
		expect(c).toHaveLength(1);
		expect(c[0]).toMatchObject({ pieza: "voz", canciones: ["A", "B"] });
		expect(c[0]!.trozos.at(-1)).toBe(voz);
		expect(compasesDe(c[0]!)).toBe("compases 9 a 16");
	});

	it("no avisa si una de las dos está callada o se ha quitado ese tramo", () => {
		const { p } = montar();
		pistaDe(p, "A", "voz")!.silenciada = true;
		expect(choques(p)).toEqual([]);
		const otro = montar();
		pistaDe(otro.p, "A", "voz")!.trozos = [];
		expect(choques(otro.p)).toEqual([]);
	});

	it("los fundidos no cuentan como choque", () => {
		const { p, voz } = montar();
		// La voz de B entra con un fundido de 2 compases: el choque empieza cuando ya ha entrado del todo
		const t = p.pistas.flatMap((x) => x.trozos).find((x) => x.id === voz)!;
		t.entrada = "limpia";
		t.largoEntrada = 8;
		expect(choques(p)[0]!.desde).toBe(40);
	});

	it("si ignoras las sugerencias de ese trozo, deja de avisar", () => {
		const { p, voz } = montar();
		p.ignoradas = [voz];
		expect(choques(p)).toEqual([]);
	});

	it("dos capas de la misma canción no chocan", () => {
		const p = proyectoNuevo({ id: "A", nombre: "A", tempo: 100, compases: 64 });
		const pista = pistaDe(p, "A", "voz")!;
		p.pistas.push({ ...pista, id: "capa2", trozos: pista.trozos.map((t) => ({ ...t, id: `${t.id}-2` })) });
		expect(choques(p)).toEqual([]);
	});
});
