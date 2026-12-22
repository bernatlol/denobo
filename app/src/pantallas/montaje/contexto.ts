// Lo que comparten las piezas de la pantalla de Montaje.
import { createContext, useContext } from "react";
import type { Analisis, Picos } from "../../api/tipos";

export interface DatosMontaje {
	analisis: Record<string, Analisis>;
	picos: Record<string, Picos>;
	nombres: Record<string, string>;
	colores: Record<string, string>;
	/** Píxeles por pulso */
	zoom: number;
	/** Pulso donde está el cabezal (se lee al momento, no provoca repintados) */
	cabezal: () => number;
	buscar: (pulso: number) => void;
	/** Principios de frase de la base, en pulsos (ninguno si el imán solo se pega al compás) */
	frases: number[];
	/** Tijeras puestas: al pasar por un trozo se ofrece cortarlo o quitarle un lado */
	cortar: boolean;
	/** Modo «Volumen»: la línea de volumen a la vista en todos los trozos, para poner puntos y arrastrarlos */
	volumenes: boolean;
}

export const ContextoMontaje = createContext<DatosMontaje | null>(null);

export function useMontaje(): DatosMontaje {
	const c = useContext(ContextoMontaje);
	if (!c) throw new Error("useMontaje fuera del Montaje");
	return c;
}

/** Imán: pega al principio de frase si está cerca, si no al compás; sin imán, al pulso. */
export function imantar(pulso: number, frases: number[], iman: boolean): number {
	if (!iman) return Math.max(0, Math.round(pulso));
	let mejor = Math.round(pulso / 4) * 4;
	for (const f of frases) if (Math.abs(f - pulso) <= 6 && Math.abs(f - pulso) < Math.abs(mejor - pulso) + 2) mejor = f;
	return Math.max(0, mejor);
}

export const TIPO_PARTE = "application/x-estudio-parte";
export interface ParteArrastrada {
	cancion: string;
	desdeCompas: number;
	hastaCompas: number;
	nombre: string;
}
/** Lo que se está arrastrando desde el panel de canciones (dataTransfer no deja leerlo durante el arrastre). */
export const arrastre: { parte: ParteArrastrada | null; piezas: string[] } = { parte: null, piezas: [] };
