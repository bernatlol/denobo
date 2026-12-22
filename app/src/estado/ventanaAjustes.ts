// La ventana de Ajustes es una sola para todo el estudio: se abre desde la cabecera (o desde un atajo de una
// pantalla, ya en su apartado) y las pantallas miran si está abierta para no hacer caso a sus teclas.
import { create } from "zustand";

export type SeccionAjustes =
	"general" | "aspecto" | "animacion" | "sonido" | "montaje" | "directo" | "exportar" | "descargas";

interface EstadoVentanaAjustes {
	abierta: boolean;
	seccion: SeccionAjustes;
	/** Abre la ventana; con `seccion`, en ese apartado (si no, en el último que se vio). */
	abrir(seccion?: SeccionAjustes): void;
	ir(seccion: SeccionAjustes): void;
	cerrar(): void;
}

export const useVentanaAjustes = create<EstadoVentanaAjustes>((set) => ({
	abierta: false,
	seccion: "aspecto",
	abrir: (seccion) => set((e) => ({ abierta: true, seccion: seccion ?? e.seccion })),
	ir: (seccion) => set({ seccion }),
	cerrar: () => set({ abierta: false }),
}));
