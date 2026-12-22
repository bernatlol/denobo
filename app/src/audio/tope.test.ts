import { describe, expect, it } from "vitest";
import { limitarPicos, TECHO } from "./tope";

const SR = 48000;
const seno = (n: number, amp: (i: number) => number, hz = 200) =>
	Float32Array.from({ length: n }, (_, i) => amp(i) * Math.sin((2 * Math.PI * hz * i) / SR));
const pico = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe("tope al exportar", () => {
	it("no toca nada si no se pasa", () => {
		const x = seno(SR, () => 0.8);
		const antes = x.slice();
		expect(limitarPicos([x], SR)).toBe(false);
		expect(x).toEqual(antes);
	});

	it("ningún pico pasa del techo, tampoco el primero ni el último", () => {
		const x = seno(SR, (i) => (i < 3000 || i > SR - 3000 ? 1.6 : 0.5));
		x[0] = 1.4;
		x[SR - 1] = -1.5;
		expect(limitarPicos([x], SR)).toBe(true);
		expect(pico(x)).toBeLessThanOrEqual(TECHO + 1e-6);
	});

	it("lejos de los picos deja el sonido como estaba, y los dos canales bajan a la vez", () => {
		const izq = seno(SR * 2, (i) => (i > 40000 && i < 41000 ? 1.5 : 0.4));
		const der = seno(SR * 2, () => 0.4);
		const antes = der.slice();
		limitarPicos([izq, der], SR);
		expect(der[1000]).toBeCloseTo(antes[1000]!, 6);
		expect(der[SR * 2 - 100]).toBeCloseTo(antes[SR * 2 - 100]!, 3);
		// En el pico, el canal que no se pasa baja lo mismo: la voz no se va a un lado
		const i = 40500 + 60;
		expect(Math.abs(der[i]! / antes[i]!)).toBeLessThan(0.7);
	});
});
