// Lo que se mueve en el vídeo (medidor, onda y barras), sacado del sonido ya mezclado.
// Se calcula fotograma a fotograma y en orden, igual que el medidor de la pantalla lo hace en vivo.

/** Lo que se ve en un fotograma. */
export interface Lectura {
	/** Altura del medidor izquierdo y derecho (0 a 1). */
	nivel: [number, number];
	/** La rayita que se queda arriba un momento (0 a 1). */
	tope: [number, number];
	/** Barras de graves a agudos (0 a 1). */
	bandas: Float32Array;
	/** Onda de lo que suena justo ahora (−1 a 1), de la mezcla en mono. */
	onda: Float32Array;
}

const VENTANA = 1024; // muestras que mira el medidor, como el de la pantalla
const FFT = 2048;
const GRAVE = 40; // Hz de la primera barra
const AGUDO = 16000; // Hz de la última

/** De amplitud a la altura del medidor (0 a 1), en una escala que se parece a lo que oye el oído. */
export function altura(v: number): number {
	if (v <= 0.0001) return 0;
	const db = 20 * Math.log10(v);
	return Math.max(0, Math.min(1, (db + 48) / 48));
}

/** Pico de un canal en las `n` muestras que acaban en `fin`. */
export function pico(canal: Float32Array, fin: number, n = VENTANA): number {
	let m = 0;
	for (let i = Math.max(0, fin - n); i < Math.min(canal.length, fin); i++) {
		const v = Math.abs(canal[i]!);
		if (v > m) m = v;
	}
	return m;
}

/** Transformada de Fourier en el sitio (re, im de largo potencia de 2). */
export function fft(re: Float32Array, im: Float32Array): void {
	const n = re.length;
	for (let i = 1, j = 0; i < n; i++) {
		let bit = n >> 1;
		for (; j & bit; bit >>= 1) j ^= bit;
		j ^= bit;
		if (i < j) {
			[re[i], re[j]] = [re[j]!, re[i]!];
			[im[i], im[j]] = [im[j]!, im[i]!];
		}
	}
	for (let largo = 2; largo <= n; largo <<= 1) {
		const ang = (-2 * Math.PI) / largo;
		const wr = Math.cos(ang);
		const wi = Math.sin(ang);
		for (let i = 0; i < n; i += largo) {
			let cr = 1;
			let ci = 0;
			for (let k = 0; k < largo / 2; k++) {
				const a = i + k;
				const b = a + largo / 2;
				const tr = re[b]! * cr - im[b]! * ci;
				const ti = re[b]! * ci + im[b]! * cr;
				re[b] = re[a]! - tr;
				im[b] = im[a]! - ti;
				re[a]! += tr;
				im[a]! += ti;
				const t = cr * wr - ci * wi;
				ci = cr * wi + ci * wr;
				cr = t;
			}
		}
	}
}

/** Bordes (en casillas de la transformada) de cada barra, repartidas como las oye el oído (más finas en los graves). */
export function bordesBandas(n: number, sr: number): number[] {
	const bordes: number[] = [];
	for (let b = 0; b <= n; b++) {
		const hz = GRAVE * (AGUDO / GRAVE) ** (b / n);
		bordes.push(Math.max(1, Math.round((hz / sr) * FFT)));
	}
	// Que cada barra tenga al menos una casilla
	for (let b = 1; b <= n; b++) bordes[b] = Math.max(bordes[b]!, bordes[b - 1]! + 1);
	return bordes;
}

export class Lector {
	private readonly izq: Float32Array;
	private readonly der: Float32Array;
	private readonly mono: Float32Array;
	private readonly nivel: [number, number] = [0, 0];
	private readonly tope: [number, number] = [0, 0];
	private readonly quieto = [0, 0];
	private readonly bandas: Float32Array;
	private readonly bordes: number[];
	private readonly ventana = new Float32Array(FFT);
	private readonly re = new Float32Array(FFT);
	private readonly im = new Float32Array(FFT);
	private readonly onda: Float32Array;

	constructor(
		canales: Float32Array[],
		private readonly sr: number,
		private readonly fps: number,
		numBandas = 48,
		puntosOnda = 512,
	) {
		this.izq = canales[0]!;
		this.der = canales[1] ?? canales[0]!;
		this.mono = new Float32Array(this.izq.length);
		for (let i = 0; i < this.mono.length; i++) this.mono[i] = (this.izq[i]! + this.der[i]!) / 2;
		this.bandas = new Float32Array(numBandas);
		this.bordes = bordesBandas(numBandas, sr);
		this.onda = new Float32Array(puntosOnda);
		for (let i = 0; i < FFT; i++) this.ventana[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT - 1));
	}

	/** Lectura en el segundo `t`. Hay que pedirlas en orden (cada una parte de la anterior). */
	en(t: number): Lectura {
		const fin = Math.round(t * this.sr);
		// Medidor: sube al momento y baja despacio, como una aguja con peso (igual que en pantalla)
		const ahora = [altura(pico(this.izq, fin)), altura(pico(this.der, fin))];
		const baja = 1.08 / this.fps;
		const espera = Math.round(0.66 * this.fps);
		for (const i of [0, 1] as const) {
			this.nivel[i] = ahora[i]! > this.nivel[i] ? ahora[i]! : Math.max(0, this.nivel[i] - baja);
			if (this.nivel[i] >= this.tope[i]) {
				this.tope[i] = this.nivel[i];
				this.quieto[i] = espera;
			} else if (this.quieto[i]! > 0) this.quieto[i]!--;
			else this.tope[i] = Math.max(0, this.tope[i] - 0.6 / this.fps);
		}

		// Barras: lo que suena en los últimos 46 ms, de graves a agudos
		for (let i = 0; i < FFT; i++) {
			const k = fin - FFT + i;
			this.re[i] = (k >= 0 && k < this.mono.length ? this.mono[k]! : 0) * this.ventana[i]!;
			this.im[i] = 0;
		}
		fft(this.re, this.im);
		const suelta = 2.4 / this.fps; // bajan en algo menos de medio segundo
		for (let b = 0; b < this.bandas.length; b++) {
			let m = 0;
			for (let k = this.bordes[b]!; k < this.bordes[b + 1]!; k++) m = Math.max(m, Math.hypot(this.re[k]!, this.im[k]!));
			// La ventana se lleva la mitad de la fuerza; los agudos suben un poco para que se vean
			const db = 20 * Math.log10((m * 4) / FFT + 1e-9) + 3 * Math.log2(1 + b / 6);
			const v = Math.max(0, Math.min(1, (db + 60) / 60));
			this.bandas[b] = v > this.bandas[b]! ? v : Math.max(v, this.bandas[b]! - suelta);
		}

		// Onda: los últimos 23 ms
		const n = this.onda.length;
		const desde = fin - 1024;
		for (let i = 0; i < n; i++) {
			const k = desde + Math.floor((i * 1024) / n);
			this.onda[i] = k >= 0 && k < this.mono.length ? this.mono[k]! : 0;
		}
		return { nivel: [...this.nivel], tope: [...this.tope], bandas: this.bandas, onda: this.onda };
	}
}
