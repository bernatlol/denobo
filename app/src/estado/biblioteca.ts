// Canciones de la biblioteca, con su análisis y su onda (se piden una vez y se guardan).
import { create } from "zustand";
import { api, escucharEventos } from "../api/cliente";
import type { Analisis, Cancion, Oido, Picos } from "../api/tipos";
import { sonarAviso } from "../audio/motor";
import { algoSuena } from "../componentes/oido";
import { useAjustes } from "./ajustes";

interface EstadoBiblioteca {
	canciones: Cancion[];
	cargada: boolean;
	analisis: Record<string, Analisis>;
	picos: Record<string, Picos>;
	oidos: Record<string, Oido>;
	cargar(): Promise<void>;
	pedirAnalisis(id: string): Promise<Analisis>;
	pedirPicos(id: string): Promise<Picos>;
	/** Las notas de cada compás y dónde respira la voz (la primera vez el servidor tarda un poco) */
	pedirOido(id: string): Promise<Oido>;
}

const pendientes = new Map<string, Promise<unknown>>();

function unaVez<T>(clave: string, hacer: () => Promise<T>): Promise<T> {
	let p = pendientes.get(clave) as Promise<T> | undefined;
	if (!p) {
		p = hacer().finally(() => pendientes.delete(clave));
		pendientes.set(clave, p);
	}
	return p;
}

export const useBiblioteca = create<EstadoBiblioteca>((set, get) => ({
	canciones: [],
	cargada: false,
	analisis: {},
	picos: {},
	oidos: {},
	async cargar() {
		set({ canciones: await api.canciones(), cargada: true });
	},
	pedirAnalisis(id) {
		const ya = get().analisis[id];
		if (ya) return Promise.resolve(ya);
		return unaVez(`a:${id}`, async () => {
			const a = await api.analisis(id);
			set({ analisis: { ...get().analisis, [id]: a } });
			return a;
		});
	},
	pedirPicos(id) {
		const ya = get().picos[id];
		if (ya) return Promise.resolve(ya);
		return unaVez(`p:${id}`, async () => {
			const p = await api.picos(id);
			set({ picos: { ...get().picos, [id]: p } });
			return p;
		});
	},
	pedirOido(id) {
		const ya = get().oidos[id];
		if (ya) return Promise.resolve(ya);
		return unaVez(`o:${id}`, async () => {
			const o = await api.oido(id);
			set({ oidos: { ...get().oidos, [id]: o } });
			return o;
		});
	},
}));

export function cancionPorId(id: string): Cancion | undefined {
	return useBiblioteca.getState().canciones.find((c) => c.id === id);
}

function sinEl<T>(r: Record<string, T>, id: string): Record<string, T> {
	const { [id]: _, ...resto } = r;
	return resto;
}

/** Mantiene la biblioteca al día con los avisos del servidor. */
export function conectarBiblioteca(alCambiarRitmo: (id: string) => void): () => void {
	return escucharEventos((tipo, datos) => {
		const s = useBiblioteca.getState();
		if (tipo === "cancion") {
			const c = datos as Cancion;
			// Recién preparada: avisa con un sonido, salvo que ya esté sonando algo
			const antes = s.canciones.find((x) => x.id === c.id)?.estado;
			if (c.estado === "lista" && antes === "analizando" && useAjustes.getState().avisoSonido && !algoSuena())
				sonarAviso();
			const lista = s.canciones.some((x) => x.id === c.id)
				? s.canciones.map((x) => (x.id === c.id ? c : x))
				: [c, ...s.canciones];
			const cambios: Partial<EstadoBiblioteca> = { canciones: lista };
			// Si se ha vuelto a analizar, olvidamos el análisis viejo
			if (c.estado !== "lista" && s.analisis[c.id]) {
				const { [c.id]: _, ...resto } = s.analisis;
				cambios.analisis = resto;
				cambios.oidos = sinEl(s.oidos, c.id);
			}
			useBiblioteca.setState(cambios);
		} else if (tipo === "rejilla") {
			// El ritmo de la canción ha cambiado: el análisis viejo ya no vale, ni el mashup hecho con él
			const { id } = datos as { id: string };
			const { [id]: _, ...resto } = s.analisis;
			useBiblioteca.setState({ analisis: resto, oidos: sinEl(s.oidos, id) });
			alCambiarRitmo(id);
		} else if (tipo === "cancion_quitada") {
			const { id } = datos as { id: string };
			useBiblioteca.setState({ canciones: s.canciones.filter((x) => x.id !== id) });
		}
	});
}
