import { describe, expect, it } from "vitest";
import { archivoDeProyecto, cuando, ErrorArchivo, leerArchivo, nombreDeArchivo, nombreLibre } from "./archivo";
import { limpiarNombre, proyectoNuevo } from "./modelo";

const proyecto = () =>
	proyectoNuevo(
		{ id: "luciernagas", nombre: "LUCIÉRNAGAS [Hb4TnVLs9Qe]", tempo: 129.76, compases: 104 },
		{ id: "marea", nombre: "LA MAREA [Kq7r6×3mZat]" },
	);

describe("copia del proyecto en un archivo", () => {
	it("se guarda y se vuelve a leer igual", () => {
		const p = proyecto();
		const texto = archivoDeProyecto(p, { luciernagas: "LUCIÉRNAGAS", marea: "LA MAREA" }, new Date(0));
		const leida = leerArchivo(texto);
		expect(leida.proyecto).toEqual(p);
		expect(leida.canciones).toEqual([
			{ id: "luciernagas", nombre: "LUCIÉRNAGAS" },
			{ id: "marea", nombre: "LA MAREA" },
		]);
		expect(leida.guardado).toBe("1970-01-01T00:00:00.000Z");
	});
	it("abre también el proyecto.json de la carpeta de proyectos", () => {
		const p = proyecto();
		const leida = leerArchivo(JSON.stringify(p));
		expect(leida.proyecto).toEqual(p);
		expect(leida.canciones.map((c) => c.id)).toEqual(["luciernagas", "marea"]);
		expect(leida.guardado).toBeNull();
	});
	it("rellena lo que falta con los valores por defecto", () => {
		const p = proyecto() as Record<string, unknown>;
		delete p.ignoradas;
		delete p.origen;
		const leida = leerArchivo(JSON.stringify(p));
		expect(leida.proyecto.ignoradas).toEqual([]);
		expect(leida.proyecto.origen).toBe("montaje");
	});
	it("dice claro si el archivo no es un proyecto", () => {
		expect(() => leerArchivo("hola")).toThrow(ErrorArchivo);
		expect(() => leerArchivo('{"a":1}')).toThrow("no es una copia");
		expect(() => leerArchivo(JSON.stringify({ ...proyecto(), version: 2 }))).toThrow("más nueva");
	});
	it("nombre de archivo válido en Windows", () => {
		expect(nombreDeArchivo('LA MAREA × LUCIÉRNAGAS: "v2"?')).toBe("LA MAREA × LUCIÉRNAGAS v2.mashup.json");
		expect(nombreDeArchivo("   ")).toBe("mashup.mashup.json");
		expect(nombreDeArchivo("LA MAREA [Kq7r6x3mZat] × LUCIÉRNAGAS [Hb4TnVLs9Qe]")).toBe(
			"LA MAREA × LUCIÉRNAGAS.mashup.json",
		);
	});
});

describe("nombres de canciones", () => {
	it("quita el código de vídeo del final", () => {
		expect(limpiarNombre("LA MAREA [Kq7r6×3mZat]")).toBe("LA MAREA");
		expect(limpiarNombre("LUCIÉRNAGAS [Hb4TnVLs9Qe]")).toBe("LUCIÉRNAGAS");
		expect(limpiarNombre("LA MAREA [Kq7r6×3mZat] × LUCIÉRNAGAS [Hb4TnVLs9Qe]")).toBe("LA MAREA × LUCIÉRNAGAS");
	});
	it("deja en paz los corchetes normales", () => {
		expect(limpiarNombre("Canción de prueba (96 BPM, La menor)")).toBe("Canción de prueba (96 BPM, La menor)");
		expect(limpiarNombre("Tema [Remix]")).toBe("Tema [Remix]");
		expect(limpiarNombre("Los Faros – LUNA DE PaPEL")).toBe("Los Faros – LUNA DE PaPEL");
	});
});

describe("cuando y nombreLibre", () => {
	const ahora = new Date(2026, 11, 20, 20, 5);
	const seg = (d: Date) => d.getTime() / 1000;
	it("dice hoy, ayer o la fecha", () => {
		expect(cuando(seg(new Date(2026, 11, 20, 9, 5)), ahora)).toBe("hoy a las 9:05");
		expect(cuando(seg(new Date(2026, 11, 19, 23, 40)), ahora)).toBe("ayer a las 23:40");
		expect(cuando(seg(new Date(2026, 11, 3, 12, 0)), ahora)).toBe("el 3 de diciembre");
		expect(cuando(seg(new Date(2025, 6, 1, 12, 0)), ahora)).toBe("el 1 de julio de 2025");
	});
	it("no repite nombres", () => {
		expect(nombreLibre("A × B", [])).toBe("A × B");
		expect(nombreLibre("A × B", ["A × B"])).toBe("A × B (copia)");
		expect(nombreLibre("A × B", ["A × B", "A × B (copia)", "A × B (copia 2)"])).toBe("A × B (copia 3)");
	});
});
