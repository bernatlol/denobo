// Meter canciones en Denobo desde cualquier pantalla: con el botón o soltando los archivos encima.
import { type DragEvent, useState } from "react";
import { api } from "../api/cliente";
import { avisar, avisarError } from "./avisos";
import { usePartes } from "./partes";

export async function subirCanciones(lista: FileList | File[]): Promise<void> {
	const archivos = [...lista].filter((f) => /\.(mp3|wav|flac|m4a|aac|ogg|opus|aiff?|wma|webm|mp4)$/i.test(f.name));
	if (archivos.length === 0) {
		avisar("Eso no parece un archivo de audio. Prueba con MP3, WAV, FLAC o M4A.", { tipo: "error" });
		return;
	}
	try {
		await api.subir(archivos);
		const espera = usePartes.getState().partes?.lista === false;
		if (archivos.length === 1)
			avisar(espera ? "Canción añadida. Se preparará al acabar la descarga." : "Canción añadida. Se está preparando.");
		else
			avisar(
				`${archivos.length} canciones añadidas. ${espera ? "Se prepararán al acabar la descarga." : "Se preparan de una en una."}`,
			);
	} catch (e) {
		avisarError(e);
	}
}

/** Para soltar archivos en toda una pantalla: si hay algo encima y lo que hay que ponerle a su elemento. */
export function useSoltar(alSoltar: (archivos: FileList) => void) {
	const [encima, setEncima] = useState(false);
	return {
		encima,
		zona: {
			onDragOver(e: DragEvent) {
				if (!e.dataTransfer.types.includes("Files")) return;
				e.preventDefault();
				setEncima(true);
			},
			onDragLeave(e: DragEvent) {
				if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) setEncima(false);
			},
			onDrop(e: DragEvent) {
				e.preventDefault();
				setEncima(false);
				if (e.dataTransfer.files.length) alSoltar(e.dataTransfer.files);
			},
		},
	};
}
