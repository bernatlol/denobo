// Escuchar algo antes de quedárselo: una versión del mashup que suena sin guardarse, y la zona que se repite.
// En cuanto el mashup cambia de verdad (o se deja de escuchar), la versión de prueba se tira.
import { create } from "zustand";
import { reproductor } from "../audio/montaje";
import { despertar } from "../audio/motor";
import type { Proyecto } from "../proyecto/modelo";
import { avisarError } from "./avisos";
import { useProyecto } from "./proyecto";

interface EstadoPrevia {
	/** Quién está escuchando (para saber qué botón va encendido), o null */
	quien: string | null;
	/** Lo que suena en vez del mashup; null, el mashup tal como está */
	proyecto: Proyecto | null;
	zona: { desde: number; hasta: number } | null;
	oir(quien: string, zona: { desde: number; hasta: number }, proyecto?: Proyecto): void;
	parar(): void;
}

/** Ya estaba sonando antes de empezar a escuchar: al acabar, sigue. */
let sonabaAntes = false;

export const usePrevia = create<EstadoPrevia>((set, get) => ({
	quien: null,
	proyecto: null,
	zona: null,
	oir(quien, zona, proyecto) {
		if (!get().quien) sonabaAntes = reproductor.sonando;
		set({ quien, zona, proyecto: proyecto ?? null });
		reproductor.repetir(zona);
		reproductor.buscar(zona.desde);
		if (!reproductor.sonando)
			despertar()
				.then(() => reproductor.tocar(zona.desde))
				.catch(avisarError);
	},
	parar() {
		if (!get().quien) return;
		set({ quien: null, proyecto: null, zona: null });
		if (!sonabaAntes) reproductor.parar();
	},
}));

// Si el mashup cambia, lo que se estaba probando ya no vale: se sigue oyendo la zona, con lo nuevo
useProyecto.subscribe((s, antes) => {
	if (s.id !== antes.id) usePrevia.getState().parar();
	else if (s.proyecto !== antes.proyecto && usePrevia.getState().proyecto) usePrevia.setState({ proyecto: null });
});
