// Las partes grandes que Denobo descarga (el motor de IA y sus modelos) y cómo va la descarga.
import { create } from "zustand";
import { api, escucharEventos } from "../api/cliente";
import type { Motor, Partes } from "../api/tipos";
import { avisar, avisarError } from "./avisos";

interface EstadoPartes {
	partes: Partes | null;
	/** Se acaba de pedir algo y el motor aún no ha contestado */
	pidiendo: boolean;
	cargar(): void;
	/** Descarga lo que falte para usar ese motor y lo pone. */
	elegir(motor: Motor): void;
	/** Vuelve a descargar lo que ya estaba puesto. */
	repetir(): void;
	parar(): void;
	/** Borra lo que se quedó a medio bajar. */
	tirar(): void;
}

export const usePartes = create<EstadoPartes>((set) => {
	const con = (p: Promise<Partes>) => {
		set({ pidiendo: true });
		p.then((partes) => set({ partes }), avisarError).finally(() => set({ pidiendo: false }));
	};
	return {
		partes: null,
		pidiendo: false,
		cargar: () => con(api.partes()),
		elegir: (motor) => con(api.elegirMotor(motor)),
		repetir: () => con(api.repetirDescarga()),
		parar: () => con(api.pararDescarga()),
		tirar: () => con(api.tirarDescargas()),
	};
});

export function vigilarPartes(): () => void {
	usePartes.getState().cargar();
	return escucharEventos((tipo, datos) => {
		if (tipo !== "partes") return;
		const antes = usePartes.getState().partes;
		const partes = datos as Partes;
		usePartes.setState({ partes });
		if (antes?.descarga && !partes.descarga && partes.lista && partes.motor && !partes.a_medias)
			avisar(
				partes.reiniciar ? "Descargado. Falta reiniciar Denobo para usarlo" : "Todo listo para preparar canciones",
			);
	});
}
