// Tope de lo que se exporta: baja solo los picos que se pasan, sin tocar lo demás.
// Mira un poco hacia delante, así el volumen ya ha bajado cuando llega el pico y no se oye ningún corte.

/** Techo de lo exportado: 1 dB por debajo del máximo. */
export const TECHO = 10 ** (-1 / 20);

const MIRAR = 0.005; // segundos que mira hacia delante
const SOLTAR = 0.08; // segundos que tarda en recuperar el volumen

/** Limita los canales (los modifica) para que ninguna muestra pase de `techo`. Devuelve si hizo falta. */
export function limitarPicos(canales: Float32Array[], frecuencia: number, techo = TECHO): boolean {
	const n = canales[0]?.length ?? 0;
	let pico = 0;
	for (const c of canales) for (let i = 0; i < n; i++) pico = Math.max(pico, Math.abs(c[i]!));
	if (pico <= techo) return false;

	const v = Math.max(1, Math.round(MIRAR * frecuencia));
	const sube = 1 - Math.exp(-1 / (SOLTAR * frecuencia));
	/** Cuánto hay que bajar cada muestra (1: nada). */
	const necesita = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		let m = 0;
		for (const c of canales) m = Math.max(m, Math.abs(c[i]!));
		necesita[i] = m > techo ? techo / m : 1;
	}
	// La ganancia en `i` es la media de las `v` últimas de «lo mínimo que hará falta de aquí a v muestras».
	// Cada una de ellas ya cuenta con la muestra `i`, así que la media nunca se queda corta.
	const cola = new Int32Array(v + 1); // índices con `necesita` creciente: el primero es el mínimo de la ventana
	let ini = 0;
	let fin = 0;
	const tam = v + 1;
	const minimos = new Float32Array(v).fill(1);
	let suma = v;
	let g = 1;
	for (let i = -(v - 1); i < n; i++) {
		const entra = i + v - 1;
		if (entra < n) {
			while (fin > ini && necesita[cola[(fin - 1) % tam]!]! >= necesita[entra]!) fin--;
			cola[fin++ % tam] = entra;
		}
		while (fin > ini && cola[ini % tam]! < i) ini++;
		const minimo = fin > ini ? necesita[cola[ini % tam]!]! : 1;
		g = minimo < g ? minimo : g + (minimo - g) * sube;
		const k = (((i % v) + v) % v) | 0;
		suma += g - minimos[k]!;
		minimos[k] = g;
		if (i < 0) continue;
		const ganancia = Math.min(suma / v, necesita[i]!);
		for (const c of canales) c[i]! *= ganancia;
	}
	return true;
}
