import { create } from "zustand";

export interface Aviso {
	id: number;
	texto: string;
	tipo: "info" | "error";
	accion?: { texto: string; hacer: () => void };
}

interface EstadoAvisos {
	lista: Aviso[];
	avisar(texto: string, opciones?: { tipo?: Aviso["tipo"]; accion?: Aviso["accion"]; ms?: number }): void;
	quitar(id: number): void;
}

let siguiente = 1;

export const useAvisos = create<EstadoAvisos>((set, get) => ({
	lista: [],
	avisar(texto, opciones = {}) {
		const id = siguiente++;
		set({ lista: [...get().lista.slice(-2), { id, texto, tipo: opciones.tipo ?? "info", accion: opciones.accion }] });
		setTimeout(() => get().quitar(id), opciones.ms ?? (opciones.accion ? 8000 : 4500));
	},
	quitar(id) {
		set({ lista: get().lista.filter((a) => a.id !== id) });
	},
}));

export const avisar = (...a: Parameters<EstadoAvisos["avisar"]>) => useAvisos.getState().avisar(...a);
export const avisarError = (e: unknown) => avisar(e instanceof Error ? e.message : String(e), { tipo: "error" });
