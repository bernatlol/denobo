// La rejilla de compases: pasar de «compás 12,5 de la canción» a segundos y al revés.
// Los compases detectados no son exactamente iguales (las canciones respiran): se interpola.

/** Segundos en la canción para una posición en compases (puede tener decimales). */
export function segundosDeCompas(compases: readonly number[], x: number): number {
	const n = compases.length;
	if (n === 0) return x * 2;
	if (n === 1) return compases[0]! + x * 2;
	if (x <= 0) return compases[0]! + x * (compases[1]! - compases[0]!);
	if (x >= n - 1) return compases[n - 1]! + (x - (n - 1)) * (compases[n - 1]! - compases[n - 2]!);
	const i = Math.floor(x);
	return compases[i]! + (x - i) * (compases[i + 1]! - compases[i]!);
}

/** Posición en compases (con decimales) para unos segundos de la canción. */
export function compasDeSegundos(compases: readonly number[], t: number): number {
	const n = compases.length;
	if (n < 2) return t / 2;
	if (t <= compases[0]!) return (t - compases[0]!) / (compases[1]! - compases[0]!);
	if (t >= compases[n - 1]!) return n - 1 + (t - compases[n - 1]!) / (compases[n - 1]! - compases[n - 2]!);
	let lo = 0;
	let hi = n - 1;
	while (hi - lo > 1) {
		const m = (lo + hi) >> 1;
		if (compases[m]! <= t) lo = m;
		else hi = m;
	}
	return lo + (t - compases[lo]!) / (compases[lo + 1]! - compases[lo]!);
}

/**
 * Cuántos compases de la canción caben en un compás del proyecto.
 * Si una canción está detectada al doble o a la mitad de tempo, se compensa para no estirarla de más.
 */
export function pasoDeCompas(tempoCancion: number, tempoProyecto: number): number {
	const r = tempoCancion / tempoProyecto;
	if (r > 1.45) return 2;
	if (r < 0.69) return 0.5;
	return 1;
}

export interface Tramo {
	/** Pulso del proyecto donde empieza este tramo. */
	pulso: number;
	/** Segundos en la canción que suenan en ese pulso. */
	entrada: number;
	/** Velocidad hasta el siguiente tramo (1 = normal). */
	velocidad: number;
}

/**
 * Divide un trozo en tramos de un compás: en cada compás se vuelve a cuadrar la canción con la rejilla,
 * así sus pulsos caen siempre en los pulsos del proyecto aunque la canción original acelere o frene.
 * El último tramo marca el final (velocidad 0).
 */
export function tramos(
	trozo: { inicio: number; duracion: number; desdeCompas: number; paso: number },
	compases: readonly number[],
	tempoProyecto: number,
): Tramo[] {
	const sxp = 60 / tempoProyecto;
	const puntos: number[] = [];
	for (let p = 0; p < trozo.duracion; p += 4) puntos.push(p);
	puntos.push(trozo.duracion);
	const salida: Tramo[] = [];
	for (let k = 0; k < puntos.length; k++) {
		const rel = puntos[k]!;
		const entrada = segundosDeCompas(compases, trozo.desdeCompas + (rel / 4) * trozo.paso);
		let velocidad = 0;
		if (k < puntos.length - 1) {
			const sig = puntos[k + 1]!;
			const entradaSig = segundosDeCompas(compases, trozo.desdeCompas + (sig / 4) * trozo.paso);
			velocidad = (entradaSig - entrada) / ((sig - rel) * sxp);
		}
		salida.push({ pulso: trozo.inicio + rel, entrada, velocidad });
	}
	return salida;
}
