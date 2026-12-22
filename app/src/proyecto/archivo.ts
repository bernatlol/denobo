// Copia de un proyecto en un archivo aparte (.mashup.json), para guardarla donde quieras y volver a abrirla.
// El proyecto ya se guarda solo en la carpeta «proyectos»; esto es una copia extra que se puede mover o guardar.
import { z } from "zod";
import { esquemaProyecto, limpiarNombre, type Proyecto } from "./modelo";

export const TIPO_ARCHIVO = "estudio-mashups/proyecto";
export const EXTENSION = ".mashup.json";

const esquemaArchivo = z.object({
	tipo: z.literal(TIPO_ARCHIVO),
	formato: z.literal(1),
	guardado: z.string(),
	canciones: z.array(z.object({ id: z.string(), nombre: z.string() })),
	proyecto: z.unknown(),
});

export interface CopiaLeida {
	proyecto: Proyecto;
	/** Las canciones que usa, con el nombre que tenían al guardar la copia. */
	canciones: { id: string; nombre: string }[];
	guardado: string | null;
}

export class ErrorArchivo extends Error {}

/** Lo que se escribe en el archivo: el proyecto y los nombres de sus canciones, por si faltan al abrirlo. */
export function archivoDeProyecto(p: Proyecto, nombres: Record<string, string>, ahora = new Date()): string {
	const copia = {
		tipo: TIPO_ARCHIVO,
		formato: 1 as const,
		guardado: ahora.toISOString(),
		canciones: p.canciones.map((id) => ({ id, nombre: nombres[id] ?? id })),
		proyecto: p,
	};
	return JSON.stringify(copia, null, 1);
}

/**
 * Lee una copia. Acepta también el `proyecto.json` de la carpeta «proyectos» tal cual.
 * Pasa por el esquema del proyecto, que es donde se ponen al día los proyectos de versiones anteriores.
 */
export function leerArchivo(texto: string): CopiaLeida {
	let crudo: unknown;
	try {
		crudo = JSON.parse(texto);
	} catch {
		throw new ErrorArchivo("Ese archivo no es una copia de un proyecto del estudio.");
	}
	const copia = esquemaArchivo.safeParse(crudo);
	const datos = copia.success ? copia.data.proyecto : crudo;
	const proyecto = esquemaProyecto.safeParse(datos);
	if (!proyecto.success) {
		const version = (datos as { version?: unknown } | null)?.version;
		throw new ErrorArchivo(
			typeof version === "number" && version > 1
				? "Esta copia es de una versión más nueva del estudio."
				: "Ese archivo no es una copia de un proyecto del estudio.",
		);
	}
	return {
		proyecto: proyecto.data,
		canciones: copia.success ? copia.data.canciones : proyecto.data.canciones.map((id) => ({ id, nombre: id })),
		guardado: copia.success ? copia.data.guardado : null,
	};
}

const MESES = [
	"enero",
	"febrero",
	"marzo",
	"abril",
	"mayo",
	"junio",
	"julio",
	"agosto",
	"septiembre",
	"octubre",
	"noviembre",
	"diciembre",
];

/** «hoy a las 14:32», «ayer a las 9:05», «el 18 de diciembre» */
export function cuando(segundos: number, ahora = new Date()): string {
	const d = new Date(segundos * 1000);
	const hora = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
	const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
	const dias = Math.round((dia(ahora) - dia(d)) / 86_400_000);
	if (dias === 0) return `hoy a las ${hora}`;
	if (dias === 1) return `ayer a las ${hora}`;
	const fecha = `el ${d.getDate()} de ${MESES[d.getMonth()]}`;
	return d.getFullYear() === ahora.getFullYear() ? fecha : `${fecha} de ${d.getFullYear()}`;
}

/** Nombre libre: si ya hay un mashup que se llama igual, «… (copia)», «… (copia 2)»… */
export function nombreLibre(nombre: string, usados: string[]): string {
	if (!usados.includes(nombre)) return nombre;
	let candidato = `${nombre} (copia)`;
	for (let n = 2; usados.includes(candidato); n++) candidato = `${nombre} (copia ${n})`;
	return candidato;
}

/** Nombre de archivo sin caracteres que Windows no acepta. */
export function nombreDeArchivo(nombre: string): string {
	const limpio = [...limpiarNombre(nombre)]
		.map((c) => (c.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(c) ? " " : c))
		.join("")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 80);
	return `${limpio || "mashup"}${EXTENSION}`;
}

interface VentanaGuardar {
	showSaveFilePicker?: (o: {
		suggestedName: string;
		types: { description: string; accept: Record<string, string[]> }[];
	}) => Promise<{
		name: string;
		createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }>;
	}>;
}

/**
 * Guarda la copia. En Edge y Chrome deja elegir la carpeta; si no se puede, se descarga a «Descargas».
 * Devuelve el nombre del archivo, o null si se canceló.
 */
export async function guardarCopia(texto: string, nombre: string): Promise<{ archivo: string; donde: string } | null> {
	const archivo = nombreDeArchivo(nombre);
	const v = window as unknown as VentanaGuardar;
	if (v.showSaveFilePicker) {
		try {
			const h = await v.showSaveFilePicker({
				suggestedName: archivo,
				types: [{ description: "Copia de un proyecto del estudio", accept: { "application/json": [".json"] } }],
			});
			const w = await h.createWritable();
			await w.write(texto);
			await w.close();
			return { archivo: h.name, donde: "donde elegiste" };
		} catch (e) {
			if ((e as Error).name === "AbortError") return null;
			// Si el navegador no deja escribir, se descarga
		}
	}
	const url = URL.createObjectURL(new Blob([texto], { type: "application/json" }));
	const a = document.createElement("a");
	a.href = url;
	a.download = archivo;
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 5000);
	return { archivo, donde: "en Descargas" };
}
