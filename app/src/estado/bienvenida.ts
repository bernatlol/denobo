// La bienvenida de Denobo recién instalado: se ve a ventana completa hasta que hay con qué preparar canciones
// y se ha metido la primera. A quien ya tiene canciones o mashups no le sale nunca.
import { useEffect, useRef } from "react";
import { create } from "zustand";
import { api } from "../api/cliente";
import { useBiblioteca } from "./biblioteca";
import { useNavegacion } from "./navegacion";
import { usePartes } from "./partes";

interface EstadoBienvenida {
	/** Cuántos mashups había al abrir (null: aún no se sabe) */
	mashups: number | null;
	/** Se ha preferido entrar sin terminarla */
	saltada: boolean;
	saltar(): void;
	volver(): void;
}

export const useBienvenida = create<EstadoBienvenida>((set) => ({
	mashups: null,
	saltada: false,
	saltar: () => set({ saltada: true }),
	volver: () => set({ saltada: false }),
}));

/** Si toca enseñarla. «mirando» es el momento de abrir, cuando aún no se sabe. */
export function useTocaBienvenida(): "si" | "no" | "mirando" {
	const enInicio = useNavegacion((s) => s.pantalla === "inicio");
	const ir = useNavegacion((s) => s.ir);
	const { mashups, saltada } = useBienvenida();
	const cargada = useBiblioteca((s) => s.cargada);
	const hay = useBiblioteca((s) => s.canciones.length > 0);
	const hayLista = useBiblioteca((s) => s.canciones.some((c) => c.estado === "lista"));
	const partes = usePartes((s) => s.partes);

	useEffect(() => {
		api.proyectos().then(
			(p) => useBienvenida.setState({ mashups: p.length }),
			() => useBienvenida.setState({ mashups: 1 }),
		);
	}, []);

	let toca: "si" | "no" | "mirando" = "no";
	if (enInicio && !hayLista && !saltada && !mashups) {
		if (!cargada || !partes || mashups === null) toca = "mirando";
		else if (!partes.reiniciar && (!partes.lista || !hay)) toca = "si";
	}

	// Al terminar con canciones ya metidas, a verlas prepararse
	const antes = useRef(toca);
	useEffect(() => {
		if (antes.current === "si" && toca === "no" && enInicio && hay && !saltada) ir("canciones");
		antes.current = toca;
	}, [toca, enInicio, hay, saltada, ir]);
	return toca;
}
