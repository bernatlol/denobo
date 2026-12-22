import { describe, expect, it } from "vitest";
import type { Pista, Trozo } from "../proyecto/modelo";
import { aCalidad, MEZCLA, mezclar, tamanoRedes } from "./dibujo";
import {
	type CancionEnVideo,
	fuerzaCancion,
	fuerzaTrozo,
	partesQueSuenan,
	piezasQueSuenan,
	reloj,
	textoQuedan,
} from "./escena";
import { altura, bordesBandas, fft, Lector } from "./senal";

const SR = 44100;

function seno(hz: number, amplitud: number, segundos: number): Float32Array {
	const x = new Float32Array(Math.round(SR * segundos));
	for (let i = 0; i < x.length; i++) x[i] = amplitud * Math.sin((2 * Math.PI * hz * i) / SR);
	return x;
}

const trozo = (t: Partial<Trozo>): Trozo => ({
	id: "t",
	inicio: 0,
	duracion: 16,
	desdeCompas: 0,
	tono: 0,
	volumen: 1,
	entrada: "golpe",
	...t,
});

describe("señal del vídeo", () => {
	it("la transformada encuentra la nota de un seno", () => {
		const n = 1024;
		const re = new Float32Array(n);
		const im = new Float32Array(n);
		for (let i = 0; i < n; i++) re[i] = Math.sin((2 * Math.PI * 32 * i) / n);
		fft(re, im);
		const mags = Array.from(re.slice(0, n / 2), (r, k) => Math.hypot(r, im[k]!));
		expect(mags.indexOf(Math.max(...mags))).toBe(32);
		expect(mags[32]).toBeCloseTo(n / 2, 0);
	});

	it("las barras van de graves a agudos sin huecos", () => {
		const b = bordesBandas(48, SR);
		expect(b).toHaveLength(49);
		for (let i = 1; i < b.length; i++) expect(b[i]).toBeGreaterThan(b[i - 1]!);
	});

	it("en silencio el medidor y las barras están abajo", () => {
		const s = new Float32Array(SR);
		const l = new Lector([s, s], SR, 30);
		let r = l.en(0);
		for (let i = 1; i < 30; i++) r = l.en(i / 30);
		expect(r.nivel).toEqual([0, 0]);
		expect(Math.max(...r.bandas)).toBe(0);
	});

	it("un tono sube el medidor a su altura y enciende su barra", () => {
		const s = seno(1000, 0.5, 1);
		const l = new Lector([s, s], SR, 30);
		const r = l.en(0.5);
		expect(r.nivel[0]).toBeCloseTo(altura(0.5), 2);
		expect(r.nivel[1]).toBeCloseTo(altura(0.5), 2);
		const b = bordesBandas(48, SR);
		const k = Math.round((1000 / SR) * 2048);
		const banda = b.findIndex((x, i) => k >= x && k < b[i + 1]!);
		const max = Math.max(...r.bandas);
		expect(r.bandas[banda]).toBe(max);
		expect(max).toBeGreaterThan(0.8);
	});

	it("al callarse, el medidor baja despacio y no de golpe", () => {
		const s = new Float32Array(SR);
		s.set(seno(440, 0.8, 0.5));
		const l = new Lector([s, s], SR, 30);
		const lleno = l.en(0.49).nivel[0];
		const despues = l.en(0.6).nivel[0];
		expect(despues).toBeGreaterThan(0);
		expect(despues).toBeLessThan(lleno);
	});
});

describe("qué suena en el vídeo", () => {
	it("un trozo entra y sale poco a poco con sus fundidos", () => {
		const t = trozo({ entrada: "limpia", largoEntrada: 4, salida: "suave", largoSalida: 4 });
		expect(fuerzaTrozo(t, -1)).toBe(0);
		expect(fuerzaTrozo(t, 2)).toBeCloseTo(0.5);
		expect(fuerzaTrozo(t, 8)).toBe(1);
		expect(fuerzaTrozo(t, 14)).toBeCloseTo(0.5);
		expect(fuerzaTrozo(t, 16)).toBe(0);
	});

	it("una pieza callada no cuenta", () => {
		const pista = (pieza: Pista["pieza"], silenciada = false): Pista => ({
			id: pieza,
			cancion: "c",
			pieza,
			volumen: 1,
			silenciada,
			trozos: [trozo({})],
		});
		const c: CancionEnVideo = {
			id: "c",
			nombre: "C",
			color: "#fff",
			base: true,
			pistas: [pista("voz"), pista("bajo", true)],
		};
		expect(piezasQueSuenan(c, 4)).toEqual(["voz"]);
		expect(fuerzaCancion(c, 4)).toBe(1);
		expect(fuerzaCancion(c, 20)).toBe(0);
	});

	it("minutos y segundos, y colores mezclados", () => {
		expect(reloj(65.9)).toBe("1:05");
		expect(mezclar("#000000", "#ffffff", 0.5)).toBe("rgb(128, 128, 128)");
	});

	it("qué parte de cada canción suena", () => {
		const c: CancionEnVideo = {
			id: "c",
			nombre: "C",
			color: "#fff",
			base: false,
			pistas: [
				{
					id: "v",
					cancion: "c",
					pieza: "voz",
					volumen: 1,
					silenciada: false,
					trozos: [trozo({ inicio: 0, duracion: 16, desdeCompas: 8 })],
				},
			],
			partes: [
				{ nombre: "Verso 1", tipo: "verso", desde: 0, hasta: 9 },
				{ nombre: "Estribillo 1", tipo: "estribillo", desde: 9, hasta: 17 },
			],
		};
		const compasDe = (_p: Pista, t: Trozo, pulso: number) => t.desdeCompas + (pulso - t.inicio) / 4;
		expect([...partesQueSuenan(c, 1, compasDe)]).toEqual([0]);
		expect([...partesQueSuenan(c, 6, compasDe)]).toEqual([1]);
		expect(partesQueSuenan(c, 20, compasDe).size).toBe(0);
	});
});

describe("calidad y lo que falta", () => {
	it("la calidad ligera sale a 720 líneas, con lados pares", () => {
		expect(aCalidad(MEZCLA, "alta")).toEqual({ ancho: 1920, alto: 1080 });
		expect(aCalidad(MEZCLA, "ligera")).toEqual({ ancho: 1280, alto: 720 });
		expect(aCalidad(tamanoRedes("vertical"), "ligera")).toEqual({ ancho: 720, alto: 1280 });
	});

	it("lo que falta, en palabras", () => {
		expect(textoQuedan(20)).toBe("Queda menos de un minuto");
		expect(textoQuedan(70)).toBe("Queda más o menos un minuto");
		expect(textoQuedan(200)).toBe("Quedan unos 3 minutos");
	});
});
