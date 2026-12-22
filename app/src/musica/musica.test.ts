import { describe, expect, it } from "vitest";
import { compasDeSegundos, pasoDeCompas, segundosDeCompas, tramos } from "./rejilla";
import { camelot, encaje, mejorAfinado, nombre } from "./tono";

describe("tono", () => {
	it("Camelot", () => {
		expect(camelot({ tonica: 9, menor: true })).toBe("8A");
		expect(camelot({ tonica: 0, menor: false })).toBe("8B");
		expect(camelot({ tonica: 11, menor: false })).toBe("1B");
		expect(camelot({ tonica: 8, menor: true })).toBe("1A");
		expect(nombre({ tonica: 9, menor: true })).toBe("La menor");
	});
	it("encaje", () => {
		expect(encaje({ tonica: 9, menor: true }, { tonica: 9, menor: true })).toBe("igual");
		expect(encaje({ tonica: 9, menor: true }, { tonica: 0, menor: false })).toBe("relativo");
		expect(encaje({ tonica: 9, menor: true }, { tonica: 4, menor: true })).toBe("vecino"); // 8A y 9A
		expect(encaje({ tonica: 9, menor: true }, { tonica: 3, menor: true })).toBeNull();
	});
	it("afinar: prefiere mover poco", () => {
		expect(mejorAfinado({ tonica: 9, menor: true }, { tonica: 9, menor: true })).toEqual({
			semitonos: 0,
			encaje: "igual",
		});
		// Si menor (10A) con La menor (8A): bajar 2 semitonos da La menor
		expect(mejorAfinado({ tonica: 9, menor: true }, { tonica: 11, menor: true })).toEqual({
			semitonos: -2,
			encaje: "igual",
		});
	});
});

describe("rejilla", () => {
	const compases = [1, 3, 5, 7.2, 9.2];
	it("de compás a segundos y vuelta", () => {
		expect(segundosDeCompas(compases, 0)).toBe(1);
		expect(segundosDeCompas(compases, 2.5)).toBeCloseTo(6.1);
		expect(segundosDeCompas(compases, 5)).toBeCloseTo(11.2);
		for (const x of [0, 0.3, 1.5, 2.9, 3.5, 4.7])
			expect(compasDeSegundos(compases, segundosDeCompas(compases, x))).toBeCloseTo(x);
	});
	it("paso al doble o a la mitad", () => {
		expect(pasoDeCompas(96, 96)).toBe(1);
		expect(pasoDeCompas(180, 92)).toBe(2);
		expect(pasoDeCompas(64, 128)).toBe(0.5);
	});
	it("tramos cuadran cada compás con la rejilla", () => {
		// canción con compases de 2 s y un compás más lento (2,2 s); proyecto a 120 BPM (compás = 2 s)
		const t = tramos({ inicio: 8, duracion: 12, desdeCompas: 1, paso: 1 }, compases, 120);
		expect(t.map((x) => x.pulso)).toEqual([8, 12, 16, 20]);
		expect(t.map((x) => x.entrada)).toEqual([3, 5, 7.2, 9.2]);
		expect(t[0]!.velocidad).toBeCloseTo(1);
		expect(t[1]!.velocidad).toBeCloseTo(1.1);
		expect(t[3]!.velocidad).toBe(0);
	});
	it("trozo que no acaba en compás entero", () => {
		const t = tramos({ inicio: 0, duracion: 6, desdeCompas: 0, paso: 1 }, compases, 120);
		expect(t.map((x) => x.pulso)).toEqual([0, 4, 6]);
		expect(t[1]!.velocidad).toBeCloseTo(1);
	});
});
