// Lo último que se ha copiado en el Montaje (trozos), para pegarlo con Ctrl V o con el clic derecho.
import { create } from "zustand";
import type { Copia } from "../proyecto/modelo";

export const usePortapapeles = create<{ copia: Copia | null; poner: (c: Copia | null) => void }>((set) => ({
	copia: null,
	poner: (copia) => set({ copia }),
}));
