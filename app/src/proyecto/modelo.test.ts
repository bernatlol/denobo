import { describe, expect, it } from "vitest";
import {
	asegurarPista,
	capasDe,
	colocarParte,
	copiarGrupo,
	efectoDe,
	esquemaProyecto,
	esquemaTrozo,
	nuevaCapa,
	type Pista,
	partirTrozo,
	pegarCopia,
	pistaDe,
	proyectoNuevo,
	quitarCapa,
	quitarLado,
	recolocarTrozo,
	vaciarHueco,
	volumenEn,
} from "./modelo";

const pista = (): Pista => ({
	id: "p1",
	cancion: "a",
	pieza: "voz",
	volumen: 1,
	silenciada: false,
	trozos: [{ id: "t1", inicio: 0, duracion: 64, desdeCompas: 0, tono: 0, volumen: 1, entrada: "limpia" }],
});

describe("modelo del proyecto", () => {
	it("vaciar un hueco en medio parte el trozo", () => {
		const p = pista();
		vaciarHueco(p, 16, 32);
		expect(p.trozos.map((t) => [t.inicio, t.duracion, t.desdeCompas])).toEqual([
			[0, 16, 0],
			[32, 32, 8],
		]);
	});
	it("vaciar con paso doble avanza el doble en la canción", () => {
		const p = pista();
		vaciarHueco(p, 16, 32, 2);
		expect(p.trozos[1]!.desdeCompas).toBe(16);
	});
	it("partir un trozo", () => {
		const p = pista();
		const id = partirTrozo(p, "t1", 20);
		expect(id).toBeTruthy();
		expect(p.trozos.map((t) => [t.inicio, t.duracion, t.desdeCompas])).toEqual([
			[0, 20, 0],
			[20, 44, 5],
		]);
		expect(partirTrozo(p, "t1", 0)).toBeNull();
	});
	it("proyecto nuevo con dos canciones es válido", () => {
		const p = proyectoNuevo(
			{ id: "fan", nombre: "Artista – Luciérnagas", tempo: 96.004, compases: 80 },
			{ id: "ino", nombre: "La Marea" },
		);
		expect(p.nombre).toBe("La Marea × Luciérnagas");
		expect(p.tempo).toBe(96);
		expect(p.pistas).toHaveLength(5);
		expect(p.pistas[0]!.trozos[0]!.duracion).toBe(320);
		expect(esquemaProyecto.parse(JSON.parse(JSON.stringify(p)))).toEqual(p);
	});
	it("las pistas nuevas se colocan junto a las de su canción", () => {
		const p = proyectoNuevo({ id: "a", nombre: "A", tempo: 100, compases: 10 }, { id: "b", nombre: "B" });
		asegurarPista(p, "a", "bateria");
		asegurarPista(p, "b", "bajo");
		asegurarPista(p, "b", "bateria");
		expect(p.pistas.map((x) => `${x.cancion}:${x.pieza}`)).toEqual([
			"a:voz",
			"a:bateria",
			"a:bajo",
			"a:melodia",
			"b:voz",
			"b:bateria",
			"b:bajo",
		]);
	});
});

describe("salidas al partir", () => {
	it("la izquierda acaba en seco y la derecha se queda la salida", () => {
		const pista: Pista = {
			id: "p",
			cancion: "c",
			pieza: "voz",
			volumen: 1,
			silenciada: false,
			trozos: [
				{
					id: "t",
					inicio: 0,
					duracion: 16,
					desdeCompas: 0,
					tono: 0,
					volumen: 1,
					entrada: "limpia",
					largoEntrada: 2,
					salida: "eco",
					largoSalida: 2,
				},
			],
		};
		partirTrozo(pista, "t", 8);
		const [izq, der] = pista.trozos;
		expect(izq).toMatchObject({ duracion: 8, entrada: "limpia", largoEntrada: 2 });
		expect(izq?.salida).toBeUndefined();
		expect(der).toMatchObject({ inicio: 8, entrada: "golpe", salida: "eco", largoSalida: 2 });
		expect(der?.largoEntrada).toBeUndefined();
	});
	it("un proyecto viejo, sin salidas, se sigue abriendo", () => {
		const t = esquemaTrozo.parse({ id: "t", inicio: 0, duracion: 4, desdeCompas: 0 });
		expect(t.salida).toBeUndefined();
	});
});

describe("capas y cortes", () => {
	it("dos capas de voz de la misma canción, y soltar en la segunda", () => {
		const p = proyectoNuevo({ id: "a", nombre: "A", tempo: 100, compases: 16 });
		const voz = p.pistas.find((x) => x.pieza === "voz")!;
		const id = nuevaCapa(p, voz.id)!;
		expect(capasDe(p, voz).map((x) => x.id)).toEqual([voz.id, id]);
		colocarParte(p, { cancion: "a", piezas: ["voz"], desdeCompas: 0, hastaCompas: 4, inicio: 0, paso: 1, pista: id });
		expect(p.pistas.find((x) => x.id === id)!.trozos).toHaveLength(1);
		expect(voz.trozos[0]!.duracion).toBe(64);
		expect(quitarCapa(p, id)).toBe(false);
	});
	it("quitar a la derecha o a la izquierda de un corte", () => {
		const p = proyectoNuevo({ id: "a", nombre: "A", tempo: 100, compases: 16 });
		const t = p.pistas[0]!.trozos[0]!;
		quitarLado(p, t.id, 16, "izquierda", 1);
		expect(t).toMatchObject({ inicio: 16, duracion: 48, desdeCompas: 4 });
		quitarLado(p, t.id, 32, "derecha", 1);
		expect(t).toMatchObject({ inicio: 16, duracion: 16, desdeCompas: 4 });
	});
});

describe("efectos del trozo", () => {
	it("sin efectos se abre igual, y con ellos se guardan", () => {
		const viejo = esquemaTrozo.parse({ id: "t", inicio: 0, duracion: 4, desdeCompas: 0 });
		expect(viejo.efectos).toBeUndefined();
		expect(efectoDe(viejo, "eco")).toBe(0);
		const nuevo = esquemaTrozo.parse({ id: "t", inicio: 0, duracion: 4, desdeCompas: 0, efectos: { sala: 0.4 } });
		expect(efectoDe(nuevo, "sala")).toBe(0.4);
		expect(() => esquemaTrozo.parse({ ...nuevo, efectos: { radio: 2 } })).toThrow();
	});
	it("al partir, las dos partes se quedan con los efectos", () => {
		const p = pista();
		p.trozos[0]!.efectos = { eco: 0.5, radio: 1 };
		partirTrozo(p, "t1", 20);
		expect(p.trozos.map((t) => t.efectos)).toEqual([
			{ eco: 0.5, radio: 1 },
			{ eco: 0.5, radio: 1 },
		]);
	});
});

describe("línea de volumen", () => {
	const subeYBaja = [
		{ en: 0, vol: 0.2 },
		{ en: 16, vol: 1.2 },
		{ en: 32, vol: 0.6 },
	];
	it("une los puntos con rectas y se queda quieta antes del primero y después del último", () => {
		expect(volumenEn(undefined, 10)).toBe(1);
		expect(volumenEn(subeYBaja, 8)).toBeCloseTo(0.7);
		expect(volumenEn(subeYBaja, 24)).toBeCloseTo(0.9);
		expect(volumenEn(subeYBaja, 60)).toBe(0.6);
	});
	it("al partir, cada lado se queda con su parte de la línea, sin saltos", () => {
		const p = pista();
		p.trozos[0]!.puntos = subeYBaja;
		partirTrozo(p, "t1", 8);
		const [izq, der] = p.trozos;
		expect(izq!.puntos).toEqual([
			{ en: 0, vol: 0.2 },
			{ en: 8, vol: expect.closeTo(0.7) },
		]);
		expect(der!.puntos![0]).toEqual({ en: 0, vol: expect.closeTo(0.7) });
		expect(der!.puntos!.map((x) => x.en)).toEqual([0, 8, 24]);
	});
	it("al recortar o estirar por la izquierda, la línea sigue pegada a la música", () => {
		const proy = proyectoNuevo({ id: "a", nombre: "A", tempo: 100, compases: 16 });
		const t = proy.pistas[0]!.trozos[0]!;
		t.puntos = [
			{ en: 16, vol: 0.5 },
			{ en: 32, vol: 1 },
		];
		recolocarTrozo(proy, t.id, { inicio: t.inicio + 8, duracion: t.duracion - 8, desdeCompas: t.desdeCompas + 2 }, 1);
		expect(proy.pistas[0]!.trozos[0]!.puntos).toEqual([
			{ en: 8, vol: 0.5 },
			{ en: 24, vol: 1 },
		]);
		quitarLado(proy, t.id, 8 + 16, "izquierda", 1);
		expect(proy.pistas[0]!.trozos[0]!.puntos).toEqual([
			{ en: 0, vol: expect.closeTo(0.75) },
			{ en: 8, vol: 1 },
		]);
	});
	it("los proyectos sin puntos se abren igual", () => {
		expect(esquemaTrozo.parse({ id: "t", inicio: 0, duracion: 4, desdeCompas: 0 }).puntos).toBeUndefined();
		expect(() =>
			esquemaTrozo.parse({ id: "t", inicio: 0, duracion: 4, desdeCompas: 0, puntos: [{ en: 0, vol: 3 }] }),
		).toThrow();
	});
});

describe("copiar y pegar trozos", () => {
	it("copia las piezas que van juntas y las pega cada una en su fila, recortando lo de debajo", () => {
		const p = proyectoNuevo({ id: "a", nombre: "A", tempo: 100, compases: 16 });
		const id = p.pistas[0]!.trozos[0]!.id;
		const copia = copiarGrupo(p, id)!;
		expect(copia.trozos).toHaveLength(4);
		const ids = pegarCopia(p, copia, 32, () => 1);
		expect(ids).toHaveLength(4);
		for (const pista of p.pistas) {
			expect(pista.trozos.map((t) => [t.inicio, t.duracion])).toEqual([
				[0, 32],
				[32, 64],
			]);
		}
		expect(new Set(p.pistas.flatMap((x) => x.trozos.map((t) => t.id))).size).toBe(8);
	});
	it("un trozo suelto se puede pegar en otra capa de la misma pieza", () => {
		const p = proyectoNuevo({ id: "a", nombre: "A", tempo: 100, compases: 16 });
		const voz = pistaDe(p, "a", "voz")!;
		const otra = nuevaCapa(p, voz.id)!;
		const copia = { nombre: "x", trozos: [{ pista: voz.id, trozo: { ...voz.trozos[0]!, duracion: 8 } }] };
		pegarCopia(p, copia, 4, () => 1, otra);
		expect(p.pistas.find((x) => x.id === otra)!.trozos.map((t) => t.inicio)).toEqual([4]);
		expect(voz.trozos).toHaveLength(1);
	});
});
