// La mesa del Directo: dos platos, la rejilla común, el cruce entre A y B y la grabación.
// Todo lo que pulsas entra cuando toca (al momento, en el siguiente pulso o en el siguiente compás).
import type { Analisis, Pieza } from "../api/tipos";
import type { Entra } from "../estado/ajustes";
import type { Foto } from "./grabacion";
import { contexto, despertar, latencia } from "./motor";
import { type Efecto, Plato, Rejilla, YA } from "./plato";

export type { Entra };

export class Mesa {
	readonly rejilla = new Rejilla();
	readonly platos: [Plato, Plato];
	cruce = 0.5;
	entra: Entra = "pulso";
	compensar = true;
	latenciaMs: number | null = null;
	/** Grabación en curso. `desde` es null hasta que suena algo. */
	grabando: { desde: number | null; fotos: Foto[]; acciones: number; tempo: number | null } | null = null;
	private reloj: ReturnType<typeof setInterval> | undefined;
	private oyentes = new Set<() => void>();

	constructor() {
		this.platos = [new Plato(this.rejilla), new Plato(this.rejilla)];
		for (const p of this.platos)
			p.alTerminar = () => {
				this.fotografiar(this.platos.indexOf(p) as 0 | 1, this.rejilla.pulsoEn(contexto().currentTime));
				this.revisarRejilla();
				this.avisar();
			};
		this.aplicarCruce(contexto().currentTime);
	}

	escuchar(f: () => void): () => void {
		this.oyentes.add(f);
		return () => this.oyentes.delete(f);
	}
	private avisar(): void {
		for (const f of this.oyentes) f();
	}

	get alguienSuena(): boolean {
		return this.platos.some((p) => p.sonando);
	}

	/** Retraso entre lo que suena y lo que oyes (segundos) */
	retraso(): number {
		return this.latenciaMs != null ? this.latenciaMs / 1000 : latencia().total;
	}

	/** Pulso que se está oyendo ahora */
	pulsoOido(): number {
		return this.rejilla.pulsoEn(contexto().currentTime - latencia().salida);
	}

	/**
	 * Cuándo entra algo que acabas de pulsar. `pulso` es el pulso de la rejilla que querías
	 * (lo que oías al pulsar, ajustado al pulso o compás) y `hora` cuándo se puede hacer sonar.
	 */
	private cuando(modo: Entra = this.entra): { pulso: number | null; hora: number } {
		const ahora = contexto().currentTime;
		if (!this.rejilla.tempo) return { pulso: null, hora: ahora + YA };
		const oido = this.rejilla.pulsoEn(ahora - (this.compensar ? this.retraso() : 0));
		const pronto = this.rejilla.pulsoEn(ahora + YA);
		if (modo === "momento") return { pulso: Math.max(oido, 0), hora: ahora + YA };
		const q = modo === "compas" ? 4 : 1;
		// Si pulsaste justo después de un pulso (hasta ¼ de pulso tarde), querías ese pulso
		let p = Math.ceil((oido - 0.25) / q) * q;
		// Si para ese pulso falta demasiado poco y no es un «tarde», se va al siguiente
		if (p < pronto && p < oido - 0.3) p += q;
		return { pulso: p, hora: Math.max(this.rejilla.horaDe(p), ahora + YA) };
	}

	private arrancarReloj(): void {
		if (this.reloj) return;
		this.reloj = setInterval(() => {
			const t = contexto().currentTime + 1.5;
			for (const p of this.platos) p.programar(t);
		}, 100);
	}

	private revisarRejilla(): void {
		// Mientras se graba, la rejilla sigue aunque no suene nada (para no perder la cuenta)
		if (!this.alguienSuena && !this.grabando) {
			clearInterval(this.reloj);
			this.reloj = undefined;
			this.rejilla.tempo = null;
		}
	}

	// ----------------------------------------------------------- carga

	async cargar(plato: 0 | 1, cancion: string, analisis: Analisis): Promise<void> {
		const p = this.platos[plato];
		if (p.cancion === cancion && p.analisis === analisis) return;
		this.avisar();
		const promesa = p.cargar(cancion, analisis);
		this.avisar();
		await promesa;
		this.revisarRejilla();
		this.avisar();
	}

	vaciar(plato: 0 | 1): void {
		this.platos[plato].descargar();
		this.revisarRejilla();
		this.avisar();
	}

	cerrar(): void {
		if (this.grabando) this.grabando = null;
		for (const p of this.platos) p.descargar();
		this.revisarRejilla();
	}

	// ----------------------------------------------------------- acciones

	async alternar(plato: 0 | 1): Promise<void> {
		await despertar();
		const p = this.platos[plato];
		if (!p.listo) return;
		if (p.sonando) {
			const { pulso, hora } = this.cuando();
			p.parar(hora);
			this.fotografiar(plato, pulso);
			this.revisarRejilla();
		} else if (!this.rejilla.tempo) {
			// El primero que suena marca la rejilla: su tempo y sus compases
			const ahora = contexto().currentTime + YA;
			this.rejilla.tempo = p.analisis!.tempo;
			p.igualado = true;
			const compas = p.compasEn(ahora);
			this.rejilla.t0 = ahora - compas * 4 * this.rejilla.pulso;
			p.tocar(ahora, this.rejilla.pulsoEn(ahora));
			this.fotografiar(plato, this.rejilla.pulsoEn(ahora));
			this.arrancarReloj();
		} else {
			if (!this.alguienSuena) p.igualado = true; // grabando con todo parado: sigue la rejilla
			this.arrancarReloj();
			// Si va igualado, entra al principio del siguiente compás para caer a tiempo
			const { pulso, hora } = p.igualado
				? this.cuando(this.entra === "momento" ? "momento" : "compas")
				: this.cuando("momento");
			p.tocar(hora, pulso);
			this.fotografiar(plato, pulso);
		}
		this.avisar();
	}

	/** Espacio: si algo suena, para todo; si no, arranca los platos cargados. */
	async espacio(): Promise<void> {
		if (this.alguienSuena) {
			const { pulso, hora } = this.cuando("momento");
			for (const [i, p] of this.platos.entries()) {
				if (!p.sonando) continue;
				p.parar(hora);
				this.fotografiar(i as 0 | 1, pulso);
			}
			this.revisarRejilla();
			this.avisar();
			return;
		}
		for (const i of [0, 1] as const) if (this.platos[i].listo) await this.alternar(i);
	}

	igualar(plato: 0 | 1): void {
		const p = this.platos[plato];
		const { pulso, hora } = this.cuando("momento");
		if (p.igualado) p.soltar(hora);
		else p.igualar(hora);
		this.fotografiar(plato, pulso);
		this.avisar();
	}

	saltar(plato: 0 | 1, compas: number): void {
		const p = this.platos[plato];
		if (!p.analisis) return;
		const { pulso, hora } = p.igualado ? this.cuando() : this.cuando("momento");
		p.saltar(compas, hora, pulso);
		this.fotografiar(plato, pulso);
		this.avisar();
	}

	alternarPieza(plato: 0 | 1, pieza: Pieza): void {
		const p = this.platos[plato];
		const { pulso, hora } = p.sonando && p.igualado ? this.cuando() : this.cuando("momento");
		p.ponerPieza(pieza, !p.piezas[pieza], hora);
		this.fotografiar(plato, pulso);
		this.avisar();
	}

	efecto(plato: 0 | 1, e: Efecto, on: boolean): void {
		this.platos[plato].efecto(e, on);
		this.avisar();
	}

	/**
	 * Cambia la velocidad común sin cortar: los platos igualados la siguen desde ya.
	 * Se usa para la «velocidad intermedia» cuando dos canciones van muy distintas.
	 */
	ponerTempo(tempo: number): void {
		if (!this.rejilla.tempo) return;
		const t = contexto().currentTime + YA;
		const p = this.rejilla.pulsoEn(t);
		this.rejilla.tempo = tempo;
		this.rejilla.t0 = t - (p * 60) / tempo;
		if (this.grabando) this.grabando.tempo = tempo;
		for (const plato of this.platos) plato.reenviar(t);
		this.avisar();
	}

	/**
	 * Velocidad intermedia entre las dos canciones (null si este plato ya va parecido a la común,
	 * o si la común ya está a medio camino). Se calcula entre las dos canciones y no entre la común
	 * y este plato: si no, después de ponerla propondría otra distinta cada vez.
	 */
	intermedia(plato: 0 | 1): number | null {
		const p = this.platos[plato];
		const o = this.platos[plato === 0 ? 1 : 0];
		const r = this.rejilla.tempo;
		if (!p.analisis || !r) return null;
		const suyo = p.analisis.tempo / p.paso;
		if (Math.abs(suyo - r) / r < 0.08) return null;
		const delOtro = o.analisis && o.igualado ? o.analisis.tempo / o.paso : r;
		const medio = Math.round(Math.sqrt(suyo * delOtro) * 2) / 2;
		return Math.abs(medio - r) < 0.75 ? null : medio;
	}

	/** Cruce entre A y B: en el centro suenan los dos enteros. */
	ponerCruce(x: number): void {
		this.cruce = Math.max(0, Math.min(1, x));
		const { pulso } = this.cuando("momento");
		this.aplicarCruce(contexto().currentTime);
		this.fotografiar(0, pulso);
		this.fotografiar(1, pulso);
		this.avisar();
	}

	ganancia(plato: 0 | 1): number {
		const x = this.cruce;
		return plato === 0 ? Math.cos(Math.max(0, x - 0.5) * Math.PI) : Math.cos(Math.max(0, 0.5 - x) * Math.PI);
	}

	private aplicarCruce(t: number): void {
		this.platos[0].ponerGanancia(this.ganancia(0), t);
		this.platos[1].ponerGanancia(this.ganancia(1), t);
	}

	// ----------------------------------------------------------- grabar

	grabar(): void {
		const ahora = contexto().currentTime;
		// Empieza al principio del compás que suena (o cuando empiece a sonar algo),
		// así en el Montaje las rayas de compás caen donde caen en la música
		const oido =
			this.rejilla.tempo && this.alguienSuena
				? this.rejilla.pulsoEn(ahora - (this.compensar ? this.retraso() : 0))
				: null;
		const p0 = oido === null ? null : Math.floor((oido + 0.5) / 4) * 4;
		this.grabando = { desde: p0, fotos: [], acciones: 0, tempo: this.rejilla.tempo };
		if (p0 !== null) {
			this.fotografiar(0, p0, true);
			this.fotografiar(1, p0, true);
		}
		this.avisar();
	}

	/** Deja de grabar y devuelve lo grabado. */
	pararGrabacion(): { fotos: Foto[]; desde: number; hasta: number; tempo: number } | null {
		const g = this.grabando;
		this.grabando = null;
		const sonaba = this.alguienSuena;
		const ahora = contexto().currentTime;
		const oido = this.rejilla.tempo
			? Math.round(this.rejilla.pulsoEn(ahora - (this.compensar ? this.retraso() : 0)))
			: 0;
		this.revisarRejilla();
		this.avisar();
		if (!g || g.desde === null || !g.tempo) return null;
		const hasta = sonaba ? oido : Math.max(g.desde, ...g.fotos.map((f) => f.pulso));
		return { fotos: g.fotos, desde: g.desde, hasta, tempo: g.tempo };
	}

	private fotografiar(plato: 0 | 1, pulso: number | null, inicial = false): void {
		const g = this.grabando;
		const p = this.platos[plato];
		if (!g || !p.cancion || pulso === null || !this.rejilla.tempo) return;
		if (g.desde === null) {
			if (!p.sonando) return;
			g.desde = Math.floor((pulso + 0.5) / 4) * 4; // empieza con lo primero que suena, en su compás
		}
		g.tempo = this.rejilla.tempo;
		if (!inicial) g.acciones++;
		g.fotos.push({
			pulso,
			plato,
			cancion: p.cancion,
			sonando: p.sonando,
			compas: p.sonando ? p.compasEnPulso(pulso) : 0,
			paso: p.paso,
			piezas: { ...p.piezas },
			ganancia: this.ganancia(plato),
		});
	}
}

let mesa: Mesa | null = null;
export function laMesa(): Mesa {
	if (!mesa) mesa = new Mesa();
	return mesa;
}

if (import.meta.env.DEV) Object.assign(window, { __mesa: laMesa });
