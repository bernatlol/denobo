// Un plato del Directo: una canción en 4 piezas que suenan juntas, con su filtro, eco, reverb y bucle.
// Puede ir «libre» (a su velocidad) o «igualado» a la rejilla común: entonces, compás a compás,
// se cuadra con la rejilla (como en el Montaje), así nunca se desfasa.
import { type Analisis, PIEZAS, type Pieza } from "../api/tipos";
import { compasDeSegundos, pasoDeCompas, segundosDeCompas } from "../musica/rejilla";
import { cargarPieza, contexto, nodoConPieza, salida } from "./motor";
import type { NodoStretch } from "./stretch/SignalsmithStretch.mjs";

/** Margen mínimo para mandar un cambio al hilo de audio. */
export const YA = 0.05;

/** Rejilla común del Directo: a qué tempo va y a qué hora cae el pulso 0. */
export class Rejilla {
	tempo: number | null = null;
	t0 = 0;
	pulsoEn(t: number): number {
		return this.tempo ? ((t - this.t0) * this.tempo) / 60 : 0;
	}
	horaDe(p: number): number {
		return this.t0 + (p * 60) / (this.tempo ?? 120);
	}
	/** Segundos que dura un pulso */
	get pulso(): number {
		return 60 / (this.tempo ?? 120);
	}
}

interface Ancla {
	/** Pulso de la rejilla… */
	pulso: number;
	/** …en el que suena este compás de la canción (con decimales) */
	compas: number;
	/** Compases de la canción por compás de la rejilla (2 o ½ si la canción va al doble o a la mitad) */
	paso: number;
}

export type Efecto = "filtro" | "eco" | "reverb" | "bucle";

let impulso: AudioBuffer | null = null;
function reverbImpulso(c: BaseAudioContext): AudioBuffer {
	if (impulso && impulso.sampleRate === c.sampleRate) return impulso;
	const dur = 2.6;
	const n = Math.round(dur * c.sampleRate);
	const b = c.createBuffer(2, n, c.sampleRate);
	for (let ch = 0; ch < 2; ch++) {
		const d = b.getChannelData(ch);
		for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2.6;
	}
	impulso = b;
	return b;
}

export class Plato {
	readonly c = contexto();
	readonly nodos = new Map<Pieza, NodoStretch>();
	readonly ganPieza = new Map<Pieza, GainNode>();
	readonly entrada: GainNode;
	readonly filtro: BiquadFilterNode;
	readonly salida: GainNode;
	readonly envioEco: GainNode;
	readonly eco: DelayNode;
	readonly envioRev: GainNode;

	cancion: string | null = null;
	analisis: Analisis | null = null;
	cargando = false;
	sonando = false;
	igualado = false;
	/** Dónde está (segundos de la canción) cuando está parado */
	cue = 0;
	piezas: Record<Pieza, boolean> = { voz: true, bateria: true, bajo: true, melodia: true };
	efectos: Record<Efecto, boolean> = { filtro: false, eco: false, reverb: false, bucle: false };
	private ancla: Ancla | null = null;
	private libre = { t: 0, seg: 0 };
	private programadoHasta = Number.NEGATIVE_INFINITY;

	constructor(private rejilla: Rejilla) {
		const c = this.c;
		this.entrada = c.createGain();
		this.filtro = c.createBiquadFilter();
		this.filtro.type = "lowpass";
		this.filtro.frequency.value = 20000;
		this.filtro.Q.value = 0.7;
		this.salida = c.createGain();
		this.entrada.connect(this.filtro).connect(this.salida).connect(salida());
		// Eco: medio pulso, con las repeticiones cada vez más apagadas
		this.envioEco = c.createGain();
		this.envioEco.gain.value = 0;
		this.eco = c.createDelay(4);
		const vuelta = c.createGain();
		vuelta.gain.value = 0.45;
		const apagar = c.createBiquadFilter();
		apagar.type = "lowpass";
		apagar.frequency.value = 3200;
		this.filtro.connect(this.envioEco).connect(this.eco).connect(apagar).connect(vuelta).connect(this.eco);
		apagar.connect(this.salida);
		// Reverb
		this.envioRev = c.createGain();
		this.envioRev.gain.value = 0;
		const rev = c.createConvolver();
		rev.buffer = reverbImpulso(c);
		const revVol = c.createGain();
		revVol.gain.value = 0.7;
		this.filtro.connect(this.envioRev).connect(rev).connect(revVol).connect(this.salida);
	}

	get compases(): number[] {
		return this.analisis?.compases ?? [];
	}

	/** Compases de la canción por compás de la rejilla */
	get paso(): number {
		return this.analisis && this.rejilla.tempo ? pasoDeCompas(this.analisis.tempo, this.rejilla.tempo) : 1;
	}

	/** Tempo al que suena ahora */
	get tempoAhora(): number | null {
		if (!this.analisis) return null;
		if (this.igualado && this.rejilla.tempo) return this.rejilla.tempo;
		return this.analisis.tempo;
	}

	async cargar(cancion: string, analisis: Analisis): Promise<void> {
		this.descargar();
		this.cancion = cancion;
		this.analisis = analisis;
		this.cargando = true;
		this.igualado = false;
		this.piezas = { voz: true, bateria: true, bajo: true, melodia: true };
		this.cue = analisis.partes[0]?.desde ?? 0;
		try {
			const nodos = await Promise.all(
				PIEZAS.map(async (p) => [p, await nodoConPieza(this.c, await cargarPieza(cancion, p))] as const),
			);
			if (this.cancion !== cancion) {
				for (const [, n] of nodos) n.dropBuffers().catch(() => {});
				return;
			}
			for (const [p, n] of nodos) {
				const g = this.c.createGain();
				g.gain.value = 1;
				n.connect(g).connect(this.entrada);
				this.nodos.set(p, n);
				this.ganPieza.set(p, g);
				n.schedule({
					outputTime: this.c.currentTime,
					active: false,
					input: this.cue,
					rate: 1,
					semitones: 0,
					loopStart: 0,
					loopEnd: 0,
				});
			}
		} finally {
			this.cargando = false;
		}
	}

	descargar(): void {
		this.parar(this.c.currentTime);
		for (const n of this.nodos.values()) {
			n.disconnect();
			n.dropBuffers().catch(() => {});
		}
		for (const g of this.ganPieza.values()) g.disconnect();
		this.nodos.clear();
		this.ganPieza.clear();
		this.cancion = null;
		this.analisis = null;
	}

	get listo(): boolean {
		return this.nodos.size === 4 && !this.cargando;
	}

	// ----------------------------------------------------------- posición

	private compasDeAncla(p: number): number {
		const a = this.ancla!;
		return a.compas + ((p - a.pulso) / 4) * a.paso;
	}

	/** Segundos de la canción que suenan a esta hora (sin contar el bucle). */
	segundosEn(t: number): number {
		if (!this.sonando) return this.cue;
		if (this.igualado && this.ancla)
			return segundosDeCompas(this.compases, this.compasDeAncla(this.rejilla.pulsoEn(t)));
		return this.libre.seg + (t - this.libre.t);
	}

	compasEn(t: number): number {
		return compasDeSegundos(this.compases, this.segundosEn(t));
	}

	/** Compás de la canción en un pulso de la rejilla */
	compasEnPulso(p: number): number {
		if (this.sonando && this.igualado && this.ancla) return this.compasDeAncla(p);
		return this.compasEn(this.rejilla.horaDe(p));
	}

	get fin(): number {
		return this.analisis?.duracion ?? 0;
	}

	// ----------------------------------------------------------- mandar al hilo de audio

	private enviar(t: number, input: number, rate: number, active = true, bucle?: [number, number]): void {
		for (const n of this.nodos.values())
			n.schedule({
				outputTime: t,
				active,
				input,
				rate,
				semitones: 0,
				loopStart: bucle?.[0] ?? 0,
				loopEnd: bucle?.[1] ?? 0,
			});
	}

	/** Programa los compases que vienen (solo si va igualado). */
	programar(hastaHora: number): void {
		if (!this.sonando || !this.igualado || !this.ancla || this.efectos.bucle || !this.rejilla.tempo) return;
		const ahora = this.c.currentTime;
		const hasta = this.rejilla.pulsoEn(hastaHora);
		const final = this.compases.length - 1;
		while (true) {
			const desde = this.programadoHasta;
			let p = Math.floor(desde / 4) * 4 + 4;
			if (desde < this.ancla.pulso) p = this.ancla.pulso;
			if (p > hasta) break;
			const siguiente = Math.floor(p / 4) * 4 + 4;
			const hora = this.rejilla.horaDe(p);
			const horaSig = this.rejilla.horaDe(siguiente);
			// Si llegamos tarde, se entra donde debería estar ya la canción
			const hEnvio = Math.max(hora, ahora + YA);
			const pEnvio = this.rejilla.pulsoEn(hEnvio);
			const c1 = this.compasDeAncla(pEnvio);
			const c2 = this.compasDeAncla(siguiente);
			this.programadoHasta = p;
			if (c1 >= final) {
				this.enviar(hEnvio, segundosDeCompas(this.compases, c1), 0, false);
				this.terminarEn(hEnvio);
				break;
			}
			const s1 = segundosDeCompas(this.compases, c1);
			const s2 = segundosDeCompas(this.compases, Math.min(c2, final));
			const dur = ((horaSig - hEnvio) * (Math.min(c2, final) - c1)) / Math.max(1e-6, c2 - c1);
			this.enviar(hEnvio, s1, Math.max(0.25, Math.min(4, (s2 - s1) / Math.max(0.01, dur))));
		}
	}

	/** Vuelve a mandar lo que viene desde la hora `t` (p. ej. si ha cambiado la velocidad común). */
	reenviar(t: number): void {
		if (!this.sonando || !this.igualado || !this.ancla || this.efectos.bucle || !this.rejilla.tempo) return;
		const p = this.rejilla.pulsoEn(t);
		const sig = Math.floor(p / 4) * 4 + 4;
		const s1 = segundosDeCompas(this.compases, this.compasDeAncla(p));
		const s2 = segundosDeCompas(this.compases, this.compasDeAncla(sig));
		const dur = this.rejilla.horaDe(sig) - t;
		this.enviar(t, s1, Math.max(0.25, Math.min(4, (s2 - s1) / Math.max(0.01, dur))));
		this.programadoHasta = p;
		this.programar(t + 1.5);
	}

	private terminarEn(t: number): void {
		const espera = Math.max(0, (t - this.c.currentTime) * 1000);
		setTimeout(() => {
			if (!this.sonando) return;
			this.sonando = false;
			this.ancla = null;
			this.cue = this.analisis?.partes[0]?.desde ?? 0;
			this.alTerminar();
		}, espera);
	}
	alTerminar: () => void = () => {};

	// ----------------------------------------------------------- acciones

	/** Empieza a sonar. Si va igualado, `pulso` es el pulso de la rejilla en el que entra. */
	tocar(t: number, pulso: number | null): void {
		if (!this.listo || this.sonando) return;
		const compasCue = compasDeSegundos(this.compases, this.cue);
		this.sonando = true;
		if (this.igualado && pulso !== null && this.rejilla.tempo) {
			this.ancla = { pulso, compas: compasCue, paso: this.paso };
			this.programadoHasta = pulso - 1e-6;
			this.programar(t + 1.5);
		} else {
			this.libre = { t, seg: this.cue };
			this.enviar(t, this.cue, 1);
		}
		this.aplicarPiezas(t);
	}

	parar(t: number): void {
		if (!this.sonando) return;
		this.cue = Math.max(0, this.segundosEn(t));
		this.sonando = false;
		this.ancla = null;
		this.efectos.bucle = false;
		this.enviar(t, this.cue, 0, false);
	}

	/** Igualar con la rejilla manteniendo el sitio dentro del compás. */
	igualar(t: number): void {
		if (!this.analisis || !this.rejilla.tempo) return;
		if (this.sonando) {
			const f = this.compasEn(t);
			const p = this.rejilla.pulsoEn(t);
			const paso = this.paso;
			const fase = p / 4 - Math.floor(p / 4);
			const f2 = paso * (Math.round(f / paso - fase) + fase);
			this.igualado = true;
			this.ancla = { pulso: p, compas: f2, paso };
			this.programadoHasta = p - 1e-6;
			this.programar(t + 1.5);
		} else {
			this.igualado = true;
		}
	}

	/** Volver a su velocidad original. */
	soltar(t: number): void {
		if (!this.igualado) return;
		if (this.sonando) {
			const seg = this.segundosEn(t);
			this.igualado = false;
			this.ancla = null;
			this.libre = { t, seg };
			this.enviar(t, seg, 1);
		} else this.igualado = false;
	}

	/** Saltar al compás `compas` de la canción. Igualado: en el pulso `pulso`, manteniendo el sitio dentro del compás. */
	saltar(compas: number, t: number, pulso: number | null): void {
		if (!this.analisis) return;
		if (!this.sonando) {
			this.cue = segundosDeCompas(this.compases, compas);
			return;
		}
		this.efectos.bucle = false;
		if (this.igualado && pulso !== null && this.rejilla.tempo) {
			const paso = this.paso;
			const fase = pulso / 4 - Math.floor(pulso / 4);
			this.ancla = { pulso, compas: compas + fase * paso, paso };
			this.programadoHasta = pulso - 1e-6;
			this.programar(t + 1.5);
		} else {
			const seg = segundosDeCompas(this.compases, compas);
			this.libre = { t, seg };
			this.enviar(t, seg, 1);
		}
	}

	ponerPieza(p: Pieza, on: boolean, t: number): void {
		this.piezas[p] = on;
		const g = this.ganPieza.get(p);
		if (!g) return;
		g.gain.cancelScheduledValues(t);
		g.gain.setTargetAtTime(on ? 1 : 0, t, 0.006);
	}

	private aplicarPiezas(t: number): void {
		for (const p of PIEZAS) this.ponerPieza(p, this.piezas[p], t);
	}

	/** Efectos que suenan mientras mantienes la tecla */
	efecto(e: Efecto, on: boolean): void {
		if (this.efectos[e] === on) return;
		this.efectos[e] = on;
		const t = this.c.currentTime;
		const pulso = this.rejilla.tempo ? this.rejilla.pulso : 60 / (this.analisis?.tempo ?? 120);
		if (e === "filtro") {
			const f = this.filtro.frequency;
			f.cancelScheduledValues(t);
			f.setValueAtTime(f.value, t);
			this.filtro.Q.setTargetAtTime(on ? 5 : 0.7, t, 0.05);
			if (on) f.exponentialRampToValueAtTime(420, t + pulso * 2);
			else f.exponentialRampToValueAtTime(20000, t + 0.25);
		} else if (e === "eco") {
			this.eco.delayTime.setValueAtTime(pulso / 2, t);
			this.envioEco.gain.setTargetAtTime(on ? 0.7 : 0, t, 0.01);
		} else if (e === "reverb") {
			this.envioRev.gain.setTargetAtTime(on ? 0.9 : 0, t, 0.02);
		} else if (e === "bucle") {
			this.bucle(on, t, pulso);
		}
	}

	/** Bucle de un pulso mientras mantienes; al soltar sigue donde iría la canción (como si no hubiera parado). */
	private bucle(on: boolean, t: number, pulso: number): void {
		if (!this.sonando || !this.analisis) return;
		if (on) {
			const tEnvio = t + YA;
			let desde: number;
			let hasta: number;
			if (this.igualado && this.ancla && this.rejilla.tempo) {
				const p = this.rejilla.pulsoEn(tEnvio);
				const p0 = Math.floor(p);
				desde = segundosDeCompas(this.compases, this.compasDeAncla(p0));
				hasta = segundosDeCompas(this.compases, this.compasDeAncla(p0 + 1));
				const dentro = desde + (p - p0) * (hasta - desde);
				this.enviar(tEnvio, dentro, (hasta - desde) / this.rejilla.pulso, true, [desde, hasta]);
			} else {
				const seg = this.segundosEn(tEnvio);
				const b = this.analisis.pulsos;
				let i = b.findIndex((x) => x > seg) - 1;
				if (i < 0) i = 0;
				desde = b[i] ?? seg;
				hasta = b[i + 1] ?? desde + pulso;
				this.enviar(tEnvio, seg, 1, true, [desde, hasta]);
			}
		} else {
			const tEnvio = t + YA;
			if (this.igualado && this.ancla) {
				// Entra justo donde iría la canción si no hubiera parado
				this.reenviar(tEnvio);
			} else {
				const seg = this.segundosEn(tEnvio);
				this.enviar(tEnvio, seg, 1);
			}
		}
	}

	ponerGanancia(g: number, t: number): void {
		this.salida.gain.setTargetAtTime(g, t, 0.01);
	}
}
