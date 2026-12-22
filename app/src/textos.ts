// Cantidades escritas para leerlas de un vistazo.

const numero = (v: number, decimales: number) => v.toLocaleString("es-ES", { maximumFractionDigits: decimales });

/** Cuánto ocupa algo: «537 MB», «2,8 GB». */
export function tamanoTexto(bytes: number): string {
	if (bytes >= 1e9) return `${numero(bytes / 1e9, 1)} GB`;
	if (bytes >= 1e7) return `${numero(bytes / 1e6, 0)} MB`;
	return bytes ? `${numero(Math.max(0.1, bytes / 1e6), 1)} MB` : "nada";
}

/** Lo que falta, sin fingir más precisión de la que hay: «menos de un minuto», «unos 12 minutos». */
export function faltaTexto(segundos: number): string {
	if (segundos < 60) return "menos de un minuto";
	const m = Math.round(segundos / 60);
	if (m < 90) return m === 1 ? "un minuto" : `unos ${m} minutos`;
	return `unas ${Math.round(segundos / 3600)} horas`;
}
