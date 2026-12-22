// Cadena de una pista: estirar/afinar → envolvente (entradas y salidas) → filtro de agudos → filtro de graves
// → (seco o «radio») → volumen. Al lado, un eco (la salida «Eco que se va» y el efecto Eco) y una sala (el efecto
// Sala, que solo se crea si algún trozo la usa); los dos siguen sonando un rato cuando el trozo ya ha acabado.
// La usan la reproducción en vivo y la exportación, así suenan igual.
import type { Pieza } from "../api/tipos";
import { efectoDe, finDe, type Trozo, volumenEn } from "../proyecto/modelo";
import { duracionEntrada, duracionSalida, type Evento, estadoEn } from "./plan";
import type { NodoStretch } from "./stretch/SignalsmithStretch.mjs";

const AGUDOS_ABIERTO = 20000;
const GRAVES_ABIERTO = 20;
const FILTRO_DESDE = 250; // «Filtro que se abre» empieza aquí
const GRAVES_DESDE = 300; // «Cambio de graves» empieza quitando todo por debajo de aquí
const FILTRO_HASTA = 250; // «Filtro que se cierra» acaba aquí
const SUBIDA_HASTA = 1100; // la salida «Subida» acaba quitando todo por debajo de aquí
const ECO_PULSOS = 0.75; // cada repetición del eco, en pulsos
const ECO_REPITE = 0.5; // cuánto queda de cada repetición
const FRENAZO_PASOS = 24;
const FIN_ANTES = 0.04; // la caída final de cada trozo empieza este rato antes de que acabe
const ECO_EFECTO = 0.55; // cuánto se manda al eco con el efecto Eco al máximo
const SALA_ENVIO = 0.9; // cuánto se manda a la sala con el efecto Sala al máximo
const SALA_SEGUNDOS = 2.4; // lo que tarda en apagarse la sala
const RADIO_GRAVES = 650; // la radio no da graves por debajo de aquí…
const RADIO_AGUDOS = 3200; // …ni agudos por encima de aquí
const SUAVE = 0.012; // los efectos entran y salen así de rápido (segundos), sin clic

/** El eco de una sala: ruido que se apaga, distinto en cada oído. Siempre el mismo, para que exportar suene igual. */
const salas = new WeakMap<BaseAudioContext, AudioBuffer>();
function impulsoSala(c: BaseAudioContext): AudioBuffer {
	let b = salas.get(c);
	if (b) return b;
	const n = Math.floor(SALA_SEGUNDOS * c.sampleRate);
	b = c.createBuffer(2, n, c.sampleRate);
	let semilla = 12345;
	const azar = () => {
		semilla = (semilla * 1664525 + 1013904223) >>> 0;
		return semilla / 4294967296;
	};
	const retraso = Math.floor(0.015 * c.sampleRate);
	for (let canal = 0; canal < 2; canal++) {
		const d = b.getChannelData(canal);
		let anterior = 0;
		for (let i = retraso; i < n; i++) {
			const x = (i - retraso) / (n - retraso);
			// Ruido algo apagado (cada muestra se parece a la anterior): suena a sala, no a lata
			anterior = 0.55 * anterior + 0.45 * (azar() * 2 - 1);
			d[i] = anterior * (1 - x) ** 3;
		}
	}
	salas.set(c, b);
	return b;
}

/** Un poco de saturación, como un altavoz pequeño. */
function curvaRadio(): Float32Array<ArrayBuffer> {
	const n = 1024;
	const curva = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		const x = (i / (n - 1)) * 2 - 1;
		curva[i] = Math.tanh(2.2 * x) / Math.tanh(2.2);
	}
	return curva;
}

export class CadenaPista {
	readonly env: GainNode;
	/** La línea de volumen del trozo (sus puntos) */
	readonly linea: GainNode;
	readonly agudos: BiquadFilterNode;
	readonly graves: BiquadFilterNode;
	readonly vol: GainNode;
	readonly ecoEnvio: GainNode;
	readonly ecoRetardo: DelayNode;
	readonly ecoRepite: GainNode;
	readonly ecoVuelve: GainNode;
	/** Lo que no pasa por la radio */
	readonly seco: GainNode;
	readonly radio: GainNode;
	private sala: { envio: GainNode; vuelve: GainNode } | null = null;

	constructor(
		readonly c: BaseAudioContext,
		readonly stretch: NodoStretch,
		destino: AudioNode,
		readonly pieza: Pieza,
	) {
		this.env = c.createGain();
		this.env.gain.value = 0;
		this.linea = c.createGain();
		this.agudos = c.createBiquadFilter();
		this.agudos.type = "lowpass";
		this.agudos.frequency.value = AGUDOS_ABIERTO;
		this.agudos.Q.value = 0.9;
		this.graves = c.createBiquadFilter();
		this.graves.type = "highpass";
		this.graves.frequency.value = GRAVES_ABIERTO;
		this.graves.Q.value = 0.7;
		this.vol = c.createGain();
		this.seco = c.createGain();
		stretch
			.connect(this.env)
			.connect(this.linea)
			.connect(this.agudos)
			.connect(this.graves)
			.connect(this.seco)
			.connect(this.vol);
		this.vol.connect(destino);
		// Radio: sin graves ni agudos y algo saturada, mezclada con lo seco según «cuánto»
		const radioGraves = c.createBiquadFilter();
		radioGraves.type = "highpass";
		radioGraves.frequency.value = RADIO_GRAVES;
		const radioAgudos = c.createBiquadFilter();
		radioAgudos.type = "lowpass";
		radioAgudos.frequency.value = RADIO_AGUDOS;
		radioAgudos.Q.value = 1.4;
		const saturar = c.createWaveShaper();
		saturar.curve = curvaRadio();
		this.radio = c.createGain();
		this.radio.gain.value = 0;
		this.graves.connect(radioGraves).connect(radioAgudos).connect(saturar).connect(this.radio).connect(this.vol);
		// Eco: sin graves y sin brillo, para que no ensucie lo que entra después
		this.ecoEnvio = c.createGain();
		this.ecoEnvio.gain.value = 0;
		this.ecoRetardo = c.createDelay(3);
		this.ecoRepite = c.createGain();
		this.ecoRepite.gain.value = ECO_REPITE;
		const sinGraves = c.createBiquadFilter();
		sinGraves.type = "highpass";
		sinGraves.frequency.value = 280;
		const sinBrillo = c.createBiquadFilter();
		sinBrillo.type = "lowpass";
		sinBrillo.frequency.value = 6000;
		this.graves.connect(this.ecoEnvio).connect(this.ecoRetardo).connect(sinGraves).connect(sinBrillo);
		this.ecoVuelve = c.createGain();
		sinBrillo.connect(this.ecoRepite).connect(this.ecoRetardo);
		sinBrillo.connect(this.ecoVuelve).connect(this.vol);
	}

	ponerVolumen(volumen: number, silenciada: boolean, ahora = this.c.currentTime): void {
		this.vol.gain.setTargetAtTime(silenciada ? 0 : volumen, ahora, 0.015);
	}

	private soltarDesde(t: number): void {
		const params = [this.env.gain, this.linea.gain, this.agudos.frequency, this.graves.frequency, this.ecoEnvio.gain];
		params.push(this.seco.gain, this.radio.gain);
		if (this.sala) params.push(this.sala.envio.gain);
		for (const p of params) p.cancelAndHoldAtTime(t);
		this.ecoEnvio.gain.setTargetAtTime(0, t, 0.004);
	}

	/** La sala se crea la primera vez que un trozo la usa: así no gasta nada en las pistas que no la llevan. */
	private asegurarSala(): { envio: GainNode; vuelve: GainNode } {
		if (!this.sala) {
			const envio = this.c.createGain();
			envio.gain.value = 0;
			const sala = this.c.createConvolver();
			sala.buffer = impulsoSala(this.c);
			const vuelve = this.c.createGain();
			this.graves.connect(envio).connect(sala).connect(vuelve).connect(this.vol);
			this.sala = { envio, vuelve };
		}
		return this.sala;
	}

	/** Los efectos del trozo (Eco, Sala y Radio), desde la hora `t`. */
	private ponerEfectos(trozo: Trozo, t: number, sxp: number): void {
		const eco = efectoDe(trozo, "eco");
		const sala = efectoDe(trozo, "sala");
		const radio = efectoDe(trozo, "radio");
		if (eco > 0) this.ecoRetardo.delayTime.setValueAtTime(ECO_PULSOS * sxp, t);
		this.ecoEnvio.gain.setTargetAtTime(eco * ECO_EFECTO, t, SUAVE);
		if (sala > 0 || this.sala) this.asegurarSala().envio.gain.setTargetAtTime(sala * SALA_ENVIO, t, SUAVE);
		this.radio.gain.setTargetAtTime(radio, t, SUAVE);
		this.seco.gain.setTargetAtTime(1 - radio, t, SUAVE);
	}

	/** Sin efectos desde `t` (lo que ya está en el eco o en la sala se sigue apagando solo). */
	private quitarEfectos(t: number): void {
		this.ecoEnvio.gain.setTargetAtTime(0, t, SUAVE);
		this.sala?.envio.gain.setTargetAtTime(0, t, SUAVE);
		this.radio.gain.setTargetAtTime(0, t, SUAVE);
		this.seco.gain.setTargetAtTime(1, t, SUAVE);
	}

	/**
	 * La línea de volumen del trozo desde `rel` pulsos después de su inicio. Solo rectas, y en su propio
	 * nodo: así no se cruza con los fundidos de entrada y salida.
	 */
	private ponerLinea(trozo: Trozo, rel: number, t: number, sxp: number): void {
		const g = this.linea.gain;
		const llegar = t + SUAVE;
		const relLlegar = rel + SUAVE / sxp;
		g.linearRampToValueAtTime(volumenEn(trozo.puntos, relLlegar), llegar);
		for (const p of trozo.puntos ?? []) {
			if (p.en <= relLlegar) continue;
			g.linearRampToValueAtTime(p.vol, t + (p.en - rel) * sxp);
		}
	}

	/** Envolvente y filtros de la entrada de un trozo, empezando `rel` pulsos después de su inicio. */
	private entrada(trozo: Trozo, rel: number, t: number, sxp: number): void {
		const dur = duracionEntrada(trozo);
		const quedan = Math.max(0, dur - rel) * sxp;
		const v = trozo.volumen;
		this.ponerEfectos(trozo, t, sxp);
		this.ponerLinea(trozo, rel, t, sxp);
		this.agudos.frequency.setValueAtTime(AGUDOS_ABIERTO, t);
		this.graves.frequency.setValueAtTime(GRAVES_ABIERTO, t);
		if (quedan <= 0.005 || trozo.entrada === "golpe") {
			this.env.gain.setTargetAtTime(v, t, 0.003);
			return;
		}
		const f = rel / dur;
		if (trozo.entrada === "limpia") {
			this.env.gain.setValueAtTime(v * f, t);
			this.env.gain.linearRampToValueAtTime(v, t + quedan);
		} else if (trozo.entrada === "filtro") {
			this.env.gain.setTargetAtTime(v, t, 0.003);
			this.agudos.frequency.setValueAtTime(FILTRO_DESDE * (AGUDOS_ABIERTO / FILTRO_DESDE) ** f, t);
			this.agudos.frequency.exponentialRampToValueAtTime(AGUDOS_ABIERTO, t + quedan);
		} else if (trozo.entrada === "graves") {
			this.env.gain.setTargetAtTime(v, t, 0.003);
			this.graves.frequency.setValueAtTime(GRAVES_DESDE * (GRAVES_ABIERTO / GRAVES_DESDE) ** f, t);
			this.graves.frequency.exponentialRampToValueAtTime(GRAVES_ABIERTO, t + quedan);
		}
	}

	/** Envolvente, filtro, eco o frenazo de la salida de un trozo, empezando `rel` pulsos dentro de la salida. */
	private salida(trozo: Trozo, rel: number, t: number, sxp: number, velocidad: number): void {
		const dur = duracionSalida(trozo);
		const quedan = Math.max(0, dur - rel) * sxp;
		if (quedan <= 0.005) return;
		const f = rel / dur;
		const v = trozo.volumen;
		const g = this.env.gain;
		const fin = t + quedan;
		// El volumen llega a su sitio justo antes de la caída final de «acaba», que si no lo pisaría
		const finG = Math.max(t + 0.005, fin - FIN_ANTES);
		const durG = finG - t;
		switch (trozo.salida) {
			case "suave":
				g.setValueAtTime(v * (1 - f), t);
				g.linearRampToValueAtTime(0, finG);
				break;
			case "largo": {
				// Cae más al principio que al final: así el oído lo nota parejo
				const n = 12;
				g.setValueAtTime(v * (1 - f) ** 2, t);
				for (let k = 1; k <= n; k++) {
					const x = f + ((1 - f) * k) / n;
					g.linearRampToValueAtTime(v * (1 - x) ** 2, t + (durG * k) / n);
				}
				break;
			}
			case "filtro":
				this.agudos.frequency.setValueAtTime(AGUDOS_ABIERTO * (FILTRO_HASTA / AGUDOS_ABIERTO) ** f, t);
				this.agudos.frequency.exponentialRampToValueAtTime(FILTRO_HASTA, fin);
				g.setValueAtTime(v * (1 - 0.4 * f), t);
				g.linearRampToValueAtTime(v * 0.6, finG);
				break;
			case "subida":
				// Se queda sin graves y sube un poco: todo parece crecer hasta que lo siguiente entra entero
				this.graves.frequency.setValueAtTime(GRAVES_ABIERTO * (SUBIDA_HASTA / GRAVES_ABIERTO) ** f, t);
				this.graves.frequency.exponentialRampToValueAtTime(SUBIDA_HASTA, fin);
				g.setValueAtTime(v * (1 + 0.2 * f), t);
				g.linearRampToValueAtTime(v * 1.2, finG);
				break;
			case "eco":
				this.ecoRetardo.delayTime.setValueAtTime(ECO_PULSOS * sxp, t);
				this.ecoEnvio.gain.setTargetAtTime(1, t, 0.004);
				this.ecoEnvio.gain.setTargetAtTime(0, fin, 0.004);
				break;
			case "frenazo": {
				// Como un disco que se para: cada vez más lento y más grave, y se apaga al final
				for (let k = 0; k <= FRENAZO_PASOS; k++) {
					const x = f + ((1 - f) * k) / FRENAZO_PASOS;
					const s = Math.max(0.04, 1 - x);
					this.stretch.schedule({
						outputTime: t + (quedan * k) / FRENAZO_PASOS,
						rate: velocidad * s,
						semitones: Math.max(-36, trozo.tono + 12 * Math.log2(s)),
					});
				}
				const apagar = Math.max(t, finG - Math.min(durG, 0.35 * dur * sxp));
				g.setValueAtTime(v, apagar);
				g.linearRampToValueAtTime(0, finG);
				break;
			}
		}
	}

	/** Se coloca en el pulso `pulso`, que sonará a la hora `t`. Devuelve el índice del siguiente evento pendiente. */
	colocarEn(eventos: Evento[], pulso: number, t: number, tempo: number): number {
		const sxp = 60 / tempo;
		this.soltarDesde(t);
		const e = estadoEn(eventos, pulso, tempo);
		if (e) {
			this.stretch.schedule({
				outputTime: t,
				active: true,
				input: e.entrada,
				rate: e.velocidad,
				semitones: e.trozo.tono,
				formantCompensation: this.pieza === "voz",
			});
			this.entrada(e.trozo, pulso - e.trozo.inicio, t, sxp);
			const dentro = pulso - (finDe(e.trozo) - duracionSalida(e.trozo));
			if (duracionSalida(e.trozo) > 0 && dentro >= 0) this.salida(e.trozo, dentro, t, sxp, e.velocidad);
		} else {
			this.env.gain.setTargetAtTime(0, t, 0.005);
			this.quitarEfectos(t);
			this.stretch.schedule({ outputTime: t + 0.03, active: false });
		}
		let i = 0;
		while (i < eventos.length && eventos[i]!.pulso <= pulso + 1e-9) i++;
		return i;
	}

	/** Aplica un evento del plan a la hora `t`. */
	aplicar(ev: Evento, t: number, tempo: number): void {
		const sxp = 60 / tempo;
		if (ev.tipo === "empieza") {
			this.stretch.schedule({
				outputTime: t,
				active: true,
				input: ev.entrada,
				rate: ev.velocidad,
				semitones: ev.trozo.tono,
				formantCompensation: this.pieza === "voz",
			});
			this.soltarDesde(t);
			this.entrada(ev.trozo, 0, t, sxp);
		} else if (ev.tipo === "compas") {
			this.stretch.schedule({ outputTime: t, active: true, input: ev.entrada, rate: ev.velocidad });
		} else if (ev.tipo === "sale") {
			this.salida(ev.trozo, 0, t, sxp, ev.velocidad);
		} else {
			// Pequeña caída al final para que no haga clic
			const fin = t;
			this.env.gain.setTargetAtTime(0, Math.max(this.c.currentTime, fin - FIN_ANTES), 0.01);
			this.quitarEfectos(fin);
			this.stretch.schedule({ outputTime: fin + 0.01, active: false });
		}
	}

	/** Silencio inmediato (pausa). */
	callar(t: number): void {
		this.soltarDesde(t);
		this.env.gain.setTargetAtTime(0, t, 0.008);
		// Vaciar el eco: callado y sin repeticiones el tiempo justo para que se pierda lo que quedaba
		const vacio = t + this.ecoRetardo.delayTime.value + 0.05;
		for (const [p, normal] of [
			[this.ecoRepite.gain, ECO_REPITE],
			[this.ecoVuelve.gain, 1],
		] as const) {
			p.cancelScheduledValues(t);
			p.setTargetAtTime(0, t, 0.006);
			p.setValueAtTime(normal, vacio);
		}
		// La sala se apaga y se tira: si vuelve a sonar enseguida, se crea otra vacía (sin la cola de antes)
		if (this.sala) {
			const { envio, vuelve } = this.sala;
			vuelve.gain.cancelScheduledValues(t);
			vuelve.gain.setTargetAtTime(0, t, 0.006);
			this.sala = null;
			setTimeout(() => {
				envio.disconnect();
				vuelve.disconnect();
			}, 120);
		}
		this.stretch.schedule({ outputTime: t + 0.05, active: false });
	}

	desconectar(): void {
		this.callar(this.c.currentTime);
		setTimeout(() => {
			this.vol.disconnect();
			this.stretch.disconnect();
			this.stretch.dropBuffers().catch(() => {});
		}, 200);
	}
}

export function finTrozo(t: Trozo): number {
	return finDe(t);
}
