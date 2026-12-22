// Llamadas al servidor local. Los errores llegan con un mensaje en español listo para enseñar.
import {
	type Analisis,
	type Cancion,
	type Espacio,
	type EstadoServidor,
	type Exportado,
	esquemaAnalisis,
	type Motor,
	type Oido,
	type Parte,
	type Partes,
	type Picos,
	type Pieza,
	type ResumenProyecto,
} from "./tipos";

export class ErrorServidor extends Error {
	/** El código que ha dado el servidor; sin él, no ha contestado. */
	constructor(
		mensaje: string,
		readonly codigo?: number,
	) {
		super(mensaje);
	}
}

export const noExiste = (e: unknown) => e instanceof ErrorServidor && e.codigo === 404;

async function pedir<T>(ruta: string, opciones?: RequestInit): Promise<T> {
	let r: Response;
	try {
		r = await fetch(ruta, opciones);
	} catch {
		throw new ErrorServidor("No encuentro el motor del estudio. ¿Está abierto?");
	}
	if (!r.ok) {
		let detalle = `Error ${r.status}`;
		try {
			const d = await r.json();
			if (typeof d.detail === "string") detalle = d.detail;
		} catch {}
		throw new ErrorServidor(detalle, r.status);
	}
	return (await r.json()) as T;
}

const json = (metodo: string, cuerpo: unknown): RequestInit => ({
	method: metodo,
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify(cuerpo),
});

export const api = {
	estado: () => pedir<EstadoServidor>("/api/estado"),
	canciones: () => pedir<Cancion[]>("/api/canciones"),
	subir(archivos: File[]) {
		const f = new FormData();
		for (const a of archivos) f.append("archivos", a, a.name);
		return pedir<Cancion[]>("/api/canciones", { method: "POST", body: f });
	},
	renombrar: (id: string, nombre: string) => pedir<Cancion>(`/api/canciones/${id}`, json("PATCH", { nombre })),
	reintentar: (id: string) => pedir<Cancion>(`/api/canciones/${id}/reintentar`, { method: "POST" }),
	quitar: (id: string) => pedir<{ ok: string }>(`/api/canciones/${id}`, { method: "DELETE" }),
	async analisis(id: string): Promise<Analisis> {
		return esquemaAnalisis.parse(await pedir<unknown>(`/api/canciones/${id}/analisis`));
	},
	cambiarPartes: (id: string, partes: Parte[]) => pedir<Analisis>(`/api/canciones/${id}/partes`, json("PUT", partes)),
	picos: (id: string) => pedir<Picos>(`/api/canciones/${id}/picos`),
	oido: (id: string) => pedir<Oido>(`/api/canciones/${id}/oido`),
	/** Corregir el ritmo: va a la mitad, al doble, el primer golpe es el siguiente, o medirlo otra vez. */
	cambiarRitmo: (id: string, cambio: "mitad" | "doble" | "correr" | "medir") =>
		pedir<Analisis>(`/api/canciones/${id}/ritmo`, json("POST", { cambio })),
	urlPieza: (id: string, pieza: Pieza) => `/api/canciones/${id}/piezas/${pieza}`,
	urlOriginal: (id: string) => `/api/canciones/${id}/original`,
	reanalizar: (id: string) => pedir<Cancion>(`/api/canciones/${id}/reanalizar`, { method: "POST" }),

	proyectos: () => pedir<ResumenProyecto[]>("/api/proyectos"),
	proyecto: (id: string) => pedir<unknown>(`/api/proyectos/${id}`),
	crearProyecto: (p: unknown) => pedir<{ id: string }>("/api/proyectos", json("POST", p)),
	guardarProyecto: (id: string, p: unknown) =>
		pedir<{ ok: boolean; guardado: number; convertido?: boolean }>(`/api/proyectos/${id}`, json("PUT", p)),
	quitarProyecto: (id: string) => pedir<{ ok: string }>(`/api/proyectos/${id}`, { method: "DELETE" }),
	versiones: (id: string) => pedir<{ id: string; fecha: number }[]>(`/api/proyectos/${id}/versiones`),
	version: (id: string, v: string) => pedir<unknown>(`/api/proyectos/${id}/versiones/${v}`),

	ajustes: () => pedir<Record<string, unknown>>("/api/ajustes"),
	guardarAjustes: (a: Record<string, unknown>) => pedir<Record<string, unknown>>("/api/ajustes", json("PUT", a)),

	exportar: (wav: Blob, nombre: string, formato: "mp3" | "wav", kbps: number) =>
		pedir<{ archivo: string; ruta: string; mb: number }>(
			`/api/exportar?nombre=${encodeURIComponent(nombre)}&formato=${formato}&kbps=${kbps}`,
			{ method: "POST", body: wav, headers: { "Content-Type": "audio/wav" } },
		),
	exportarVideo: (sonido: Blob, imagen: Blob, nombre: string, fps: number, codigo: string) =>
		pedir<{ archivo: string; ruta: string; mb: number }>(
			`/api/exportar-video?nombre=${encodeURIComponent(nombre)}&audio_bytes=${sonido.size}&fps=${fps}&codigo=${codigo}`,
			{ method: "POST", body: new Blob([sonido, imagen]), headers: { "Content-Type": "application/octet-stream" } },
		),
	partes: () => pedir<Partes>("/api/partes"),
	elegirMotor: (motor: Motor) => pedir<Partes>("/api/partes/elegir", json("POST", { motor })),
	/** Descarga otra vez lo que ya estaba puesto, por si se ha estropeado. */
	repetirDescarga: () => pedir<Partes>("/api/partes/repetir", { method: "POST" }),
	pararDescarga: () => pedir<Partes>("/api/partes/parar", { method: "POST" }),
	tirarDescargas: () => pedir<Partes>("/api/partes/tirar", { method: "POST" }),
	espacio: () => pedir<Espacio>("/api/espacio"),
	/** Apaga y vuelve a encender el motor (solo en la aplicación de Windows) */
	reiniciar: () => pedir<{ ok: boolean }>("/api/reiniciar", { method: "POST" }),
	exportados: () => pedir<Exportado[]>("/api/exportados"),
	urlExportado: (archivo: string) => `/api/exportados/archivo?nombre=${encodeURIComponent(archivo)}`,
	quitarExportado: (archivo: string) =>
		pedir<{ donde: "windows" | "carpeta" }>("/api/exportados/quitar", json("POST", { archivo })),
	abrirExportados: (archivo?: string) => pedir<{ ok: boolean }>("/api/abrir-exportados", json("POST", { archivo })),
	abrirEntrada: () => pedir<{ ok: boolean }>("/api/abrir-entrada", { method: "POST" }),
};

/** Eventos en vivo del servidor (progreso de las canciones). Se reconecta solo. */
export function escucharEventos(alRecibir: (tipo: string, datos: unknown) => void): () => void {
	const fuente = new EventSource("/api/eventos");
	fuente.onmessage = (e) => {
		try {
			const { tipo, datos } = JSON.parse(e.data);
			alRecibir(tipo, datos);
		} catch {}
	};
	return () => fuente.close();
}
