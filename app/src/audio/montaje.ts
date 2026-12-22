// Reproductor del Montaje: programa con antelación lo que debe sonar en cada pista.
// Cada pocas décimas mira qué viene en el próximo segundo y medio y se lo dice al motor.
import type { Analisis } from "../api/tipos";
import { duracionProyecto, type Proyecto, tonoDeCancion } from "../proyecto/modelo";
import { CadenaPista } from "./cadena";
import { cargarPieza, contexto, MARGEN, nodoConPieza, salida } from "./motor";
import { type Evento, eventosDePista } from "./plan";

interface PistaViva {
	clave: string;
	cadena: CadenaPista;
	eventos: Evento[];
	siguiente: number;
}

const HORIZONTE = 1.5; // segundos que se programan por adelantado

export class ReproductorMontaje {
	sonando = false;
	private t0 = 0;
	private p0 = 0;
	private tempo = 120;
	private proyecto: Proyecto | null = null;
	private analisis: Record<string, Analisis> = {};
	private vivas = new Map<string, PistaViva>();
	private creando = new Map<string, Promise<void>>();
	private reloj: ReturnType<typeof setInterval> | undefined;
	/** Zona que se repite (en pulsos), o null. */
	private bucle: { desde: number; hasta: number } | null = null;
	/** Al repetir, el salto se programa por adelantado: hasta que llega, el cabezal se cuenta con lo de antes. */
	private antes: { t0: number; p0: number } | null = null;
	alCambiar: (sonando: boolean) => void = () => {};
	/** Al pausar, volver a donde empezó a sonar (o a donde se movió la raya por última vez). */
	volverAlPausar = false;
	private partida = 0;
	/** Volumen del clic de cada golpe (0: sin clic). Solo se oye aquí, no se exporta. */
	private clic = 0;
	private salidaClic: GainNode | null = null;
	private siguienteClic = 0;

	/** Pulso que se está oyendo ahora mismo. */
	pulsoActual(): number {
		if (!this.sonando) return this.p0;
		const c = contexto();
		const t = c.currentTime - (c.outputLatency || 0);
		if (this.antes && t < this.t0) return this.antes.p0 + ((t - this.antes.t0) * this.tempo) / 60;
		return this.p0 + ((t - this.t0) * this.tempo) / 60;
	}

	/** Repetir una zona sin parar (o dejar de repetir con null). Si suena fuera de la zona, salta a su principio. */
	repetir(zona: { desde: number; hasta: number } | null): void {
		this.bucle = zona && zona.hasta - zona.desde >= 1 ? { ...zona } : null;
		if (!this.sonando) {
			if (this.bucle && (this.p0 < this.bucle.desde || this.p0 >= this.bucle.hasta)) this.p0 = this.bucle.desde;
			return;
		}
		const p = this.pulsoActual();
		this.buscar(this.bucle && (p < this.bucle.desde || p >= this.bucle.hasta) ? this.bucle.desde : p);
	}

	ponerClic(volumen: number): void {
		const empieza = this.clic === 0 && volumen > 0;
		this.clic = volumen;
		this.salidaClic?.gain.setTargetAtTime(volumen, contexto().currentTime, 0.01);
		if (empieza && this.sonando) {
			this.siguienteClic = Math.ceil(this.pulsoActualEn(contexto().currentTime + 0.03));
			this.programar();
		}
	}

	/** La raya ha cambiado de sitio: los clics ya programados callan en `t` y se cuentan otra vez desde ahí. */
	private recolocarClic(t: number): void {
		this.salidaClic?.gain.cancelScheduledValues(0);
		this.salidaClic?.gain.setValueAtTime(0, t);
		this.salidaClic = null;
		this.siguienteClic = Math.ceil(this.p0 - 1e-6);
	}

	private programarClics(hasta: number, ahora: number): void {
		if (this.clic === 0) return;
		const c = contexto();
		if (!this.salidaClic) {
			this.salidaClic = c.createGain();
			this.salidaClic.gain.value = this.clic;
			this.salidaClic.connect(salida());
		}
		for (; this.siguienteClic <= hasta; this.siguienteClic++) {
			const t = this.horaDe(this.siguienteClic);
			if (t < ahora) continue;
			const o = c.createOscillator();
			const g = c.createGain();
			// El primero de cada compás, más agudo
			o.frequency.value = this.siguienteClic % 4 === 0 ? 1760 : 1175;
			g.gain.setValueAtTime(0, t);
			g.gain.linearRampToValueAtTime(0.8, t + 0.001);
			g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
			o.connect(g).connect(this.salidaClic);
			o.start(t);
			o.stop(t + 0.06);
		}
	}

	private horaDe(pulso: number): number {
		return this.t0 + ((pulso - this.p0) * 60) / this.tempo;
	}

	/** Recibe el proyecto (cada vez que cambia). Crea o quita pistas y, si suena, recoloca todo sin cortar. */
	async actualizar(proyecto: Proyecto, analisis: Record<string, Analisis>): Promise<void> {
		const tempoAntes = this.tempo;
		const pulsoAhora = this.pulsoActual();
		this.proyecto = proyecto;
		this.analisis = analisis;
		this.tempo = proyecto.tempo;
		const ids = new Set(proyecto.pistas.map((p) => p.id));
		for (const [id, viva] of this.vivas) {
			if (!ids.has(id)) {
				viva.cadena.desconectar();
				this.vivas.delete(id);
			}
		}
		const nuevas: Promise<void>[] = [];
		for (const pista of proyecto.pistas) {
			if (!this.vivas.has(pista.id) && analisis[pista.cancion])
				nuevas.push(this.crear(pista.id, pista.cancion, pista.pieza));
		}
		this.recalcular();
		if (this.sonando) {
			const c = contexto();
			const t = c.currentTime + MARGEN;
			// Si cambia el tempo, el pulso que suena en `t` se calcula con el tempo de antes
			const pulsoEnT = pulsoAhora + ((t - c.currentTime + (c.outputLatency || 0)) * tempoAntes) / 60;
			this.t0 = t;
			this.p0 = pulsoEnT;
			this.antes = null;
			this.recolocarClic(t);
			for (const viva of this.vivas.values())
				viva.siguiente = viva.cadena.colocarEn(viva.eventos, this.p0, this.t0, this.tempo);
			this.programar();
		}
		await Promise.all(nuevas);
	}

	private recalcular(): void {
		if (!this.proyecto) return;
		for (const pista of this.proyecto.pistas) {
			const viva = this.vivas.get(pista.id);
			const a = this.analisis[pista.cancion];
			if (!viva || !a) continue;
			viva.eventos = eventosDePista(pista, a, this.tempo, tonoDeCancion(this.proyecto, pista.cancion));
			viva.cadena.ponerVolumen(pista.volumen, pista.silenciada);
		}
	}

	private crear(id: string, cancion: string, pieza: Proyecto["pistas"][number]["pieza"]): Promise<void> {
		let p = this.creando.get(id);
		if (p) return p;
		p = (async () => {
			const c = contexto();
			const buffer = await cargarPieza(cancion, pieza);
			const stretch = await nodoConPieza(c, buffer);
			if (!this.proyecto?.pistas.some((x) => x.id === id)) {
				stretch.disconnect();
				return;
			}
			const cadena = new CadenaPista(c, stretch, salida(), pieza);
			const viva: PistaViva = { clave: `${cancion}/${pieza}`, cadena, eventos: [], siguiente: 0 };
			this.vivas.set(id, viva);
			this.recalcular();
			if (this.sonando) {
				const t = c.currentTime + MARGEN;
				viva.siguiente = cadena.colocarEn(viva.eventos, this.pulsoActualEn(t), t, this.tempo);
			}
		})().finally(() => this.creando.delete(id));
		this.creando.set(id, p);
		return p;
	}

	private pulsoActualEn(t: number): number {
		return this.p0 + ((t - this.t0) * this.tempo) / 60;
	}

	/** Sube cada vez que se pide tocar o parar: lo que estuviera esperando a cargar ya no vale. */
	private turno = 0;

	/** ¿Están listas todas las pistas para sonar? */
	listo(): Promise<void> {
		return Promise.all(this.creando.values()).then(() => {});
	}

	async tocar(pedido?: number): Promise<void> {
		if (!this.proyecto) return;
		const turno = ++this.turno;
		await this.listo();
		// Mientras cargaba se ha parado, se ha pedido otra cosa o se ha salido de la pantalla
		if (turno !== this.turno || !this.proyecto) return;
		let desde = pedido ?? this.p0;
		const c = contexto();
		if (desde >= duracionProyecto(this.proyecto) - 0.01) desde = 0;
		if (this.bucle && (desde < this.bucle.desde || desde >= this.bucle.hasta)) desde = this.bucle.desde;
		this.t0 = c.currentTime + MARGEN;
		this.p0 = desde;
		this.partida = desde;
		this.antes = null;
		this.recolocarClic(this.t0);
		for (const viva of this.vivas.values())
			viva.siguiente = viva.cadena.colocarEn(viva.eventos, this.p0, this.t0, this.tempo);
		this.sonando = true;
		this.programar();
		clearInterval(this.reloj);
		this.reloj = setInterval(() => this.programar(), 100);
		this.alCambiar(true);
	}

	parar(): void {
		this.turno++;
		if (!this.sonando) return;
		this.p0 = this.volverAlPausar ? this.partida : Math.max(0, this.pulsoActual());
		this.sonando = false;
		clearInterval(this.reloj);
		const t = contexto().currentTime;
		this.recolocarClic(t);
		for (const viva of this.vivas.values()) viva.cadena.callar(t);
		this.alCambiar(false);
	}

	/** Mover el cabezal. Si está sonando, sigue sonando desde ahí. */
	buscar(pulso: number): void {
		const p = Math.max(0, pulso);
		if (!this.sonando) {
			this.p0 = p;
			return;
		}
		const c = contexto();
		this.t0 = c.currentTime + MARGEN;
		this.p0 = p;
		this.partida = p;
		this.antes = null;
		this.recolocarClic(this.t0);
		for (const viva of this.vivas.values())
			viva.siguiente = viva.cadena.colocarEn(viva.eventos, this.p0, this.t0, this.tempo);
		this.programar();
	}

	private programar(): void {
		if (!this.sonando || !this.proyecto) return;
		const c = contexto();
		const limite = c.currentTime + HORIZONTE;
		// Con una zona repetida, el salto al principio se programa en su pulso exacto, como un evento más
		for (let vuelta = 0; vuelta < 4; vuelta++) {
			const hasta = this.pulsoActualEn(limite);
			const b = this.bucle;
			const fin = b && this.p0 < b.hasta - 1e-6 ? b.hasta : Number.POSITIVE_INFINITY;
			this.aplicarHasta(Math.min(hasta, fin - 1e-6), c.currentTime);
			this.programarClics(Math.min(hasta, fin - 1e-6), c.currentTime);
			if (!b || hasta < fin) break;
			const t = this.horaDe(fin);
			this.antes = { t0: this.t0, p0: this.p0 };
			this.t0 = t;
			this.p0 = b.desde;
			this.siguienteClic = Math.ceil(b.desde - 1e-6);
			for (const viva of this.vivas.values())
				viva.siguiente = viva.cadena.colocarEn(viva.eventos, this.p0, this.t0, this.tempo);
		}
		if (!this.bucle && this.pulsoActual() > duracionProyecto(this.proyecto) + 2) {
			this.parar();
			this.p0 = 0;
		}
	}

	private aplicarHasta(hasta: number, ahora: number): void {
		for (const viva of this.vivas.values()) {
			while (viva.siguiente < viva.eventos.length && viva.eventos[viva.siguiente]!.pulso <= hasta) {
				const ev = viva.eventos[viva.siguiente]!;
				viva.cadena.aplicar(ev, Math.max(this.horaDe(ev.pulso), ahora + 0.02), this.tempo);
				viva.siguiente++;
			}
		}
	}

	cerrar(): void {
		this.parar();
		this.bucle = null;
		this.antes = null;
		for (const viva of this.vivas.values()) viva.cadena.desconectar();
		this.vivas.clear();
		this.proyecto = null;
		this.p0 = 0;
	}
}

export const reproductor = new ReproductorMontaje();

if (import.meta.env.DEV) Object.assign(window, { __reproductor: reproductor });
