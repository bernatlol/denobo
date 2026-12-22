// Tipos de lo que devuelve el servidor (servidor/estudio/main.py). Escritos a mano y validados con Zod donde importa.
import { z } from "zod";

export const PIEZAS = ["voz", "bateria", "bajo", "melodia"] as const;
export type Pieza = (typeof PIEZAS)[number];

export type EstadoCancion = "en_cola" | "preparando" | "separando" | "analizando" | "lista" | "error";

export interface Cancion {
	id: string;
	nombre: string;
	archivo: string;
	estado: EstadoCancion;
	progreso: number;
	mensaje: string;
	duracion: number | null;
	tempo: number | null;
	tono: string | null;
	camelot: string | null;
	creada: number;
	actualizada: number;
}

export const esquemaTono = z.object({
	tonica: z.number().int().min(0).max(11),
	modo: z.enum(["mayor", "menor"]),
	nombre: z.string(),
	corto: z.string(),
	camelot: z.string(),
	fuerza: z.number().nullable(),
});

export const esquemaParte = z.object({
	nombre: z.string(),
	tipo: z.string(),
	desde_compas: z.number(),
	hasta_compas: z.number(),
	desde: z.number(),
	hasta: z.number(),
});

export const esquemaAnalisis = z.object({
	version: z.number(),
	duracion: z.number(),
	tempo: z.number(),
	tempo_estable: z.boolean().optional(),
	/** Cuántas veces se ha corregido el ritmo de la canción (los mashups apuntan con cuál se hicieron). */
	rejilla_n: z.number().optional(),
	pulsos_por_compas: z.number(),
	pulsos: z.array(z.number()),
	compases: z.array(z.number()),
	tono: esquemaTono.nullable(),
	partes: z.array(esquemaParte),
	voz_por_compas: z.array(z.number()),
	energia_por_compas: z.array(z.number()),
	sonoridad: z.record(z.string(), z.number().nullable()),
});

export type Tono = z.infer<typeof esquemaTono>;
export type Parte = z.infer<typeof esquemaParte>;
export type Analisis = z.infer<typeof esquemaAnalisis>;

export interface Picos {
	por_segundo: number;
	piezas: Record<Pieza, number[]>;
}

/** Lo que oye el estudio en una canción para montar un mashup solo (servidor/estudio/oido.py). */
export interface Oido {
	rejilla_n: number;
	/** Trocitos de `voz_fina` en cada compás */
	por_compas: number;
	/** Fuerza de cada una de las 12 notas en cada compás */
	notas_voz: number[][];
	notas_musica: number[][];
	/** Volumen de cada pieza en cada compás, en decibelios */
	fuerza: Record<Pieza, number[]>;
	voz_fina: number[];
}

export interface EstadoServidor {
	version: string;
	gpu: string | null;
	ffmpeg: boolean;
	disco_libre_gb: number;
	poco_disco: boolean;
	cola: { trabajando: string | null; en_cola: number };
}

export type Motor = "procesador" | "nvidia";

/** Las partes que Denobo descarga: el motor de IA (uno de los dos) y los modelos. */
export interface Partes {
	/** Si aquí se pueden descargar, cambiar y quitar (en algunas instalaciones viene todo dentro) */
	gestionable: boolean;
	tarjeta: { nombre: string | null; sirve: boolean; por_que: string | null };
	/** El elegido, si ya está descargado */
	motor: Motor | null;
	en_marcha: Motor | null;
	/** El elegido se usará al volver a encender */
	reiniciar: boolean;
	/** Hay con qué preparar canciones */
	lista: boolean;
	/** Bytes de una descarga sin terminar */
	a_medias: number;
	descarga: {
		partes: (Motor | "modelos")[];
		parte: Motor | "modelos";
		paso: "bajando" | "comprobando" | "instalando" | "error";
		hecho: number;
		total: number;
		por_segundo: number;
		error: string | null;
	} | null;
	partes: Record<Motor | "modelos", { puesta: boolean; pesa: number; ocupa: number }>;
}

/** Bytes de cada cosa en el disco */
export type Espacio = Record<
	"programa" | "motor" | "modelos" | "canciones" | "mashups" | "exportados" | "a_medias" | "libre" | "disco",
	number
>;

export interface Exportado {
	archivo: string;
	video: boolean;
	mb: number;
	fecha: number;
}

export interface ResumenProyecto {
	id: string;
	nombre: string;
	canciones: string[];
	/** Con qué modo se hizo */
	origen?: "montaje" | "directo" | "simple";
	actualizado: number;
}
