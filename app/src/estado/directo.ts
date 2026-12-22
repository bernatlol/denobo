// Qué canciones hay en cada plato del Directo.
import { create } from "zustand";

interface EstadoDirecto {
	platos: [string | null, string | null];
	cargarPlatos(a: string | null, b: string | null): void;
	cargarEn(plato: 0 | 1, cancion: string | null): void;
}

export const useDirecto = create<EstadoDirecto>((set, get) => ({
	platos: [null, null],
	cargarPlatos(a, b) {
		set({ platos: [a, b] });
	},
	cargarEn(plato, cancion) {
		const p: [string | null, string | null] = [...get().platos];
		p[plato] = cancion;
		set({ platos: p });
	},
}));
