// La ventana de la aplicación de Windows (Denobo.exe). En el navegador no hay ninguna: todo esto no hace nada.
// La pantalla y Denobo.exe se hablan con mensajes de texto.
import { create } from "zustand";

interface Puente extends EventTarget {
	postMessage(m: string): void;
}
const puente = (globalThis as { chrome?: { webview?: Puente } }).chrome?.webview;

/** Estamos dentro de Denobo.exe: la ventana no lleva la barra de Windows y la dibuja la cabecera. */
export const enApp = !!puente;

export const useVentana = create<{ maximizada: boolean; activa: boolean; zoom: number }>(() => ({
	maximizada: false,
	activa: true,
	/** A qué tamaño se ve la interfaz (1 = normal). Lo recuerda Denobo.exe */
	zoom: 1,
}));

export type Orden = "minimizar" | "maximizar" | "cerrar" | "borde-arriba" | "como-estas" | `zoom:${number}`;

export function pedir(orden: Orden): void {
	puente?.postMessage(`ventana:${orden}`);
}

/** Conecta con Denobo.exe. Antes de cerrarse avisa y espera a que `guardar` termine. */
export function conectarVentana(guardar: () => Promise<void>): void {
	if (!puente) return;
	document.documentElement.dataset.app = "";
	puente.addEventListener("message", async (e) => {
		const mensaje = String((e as MessageEvent).data);
		if (mensaje.startsWith("ventana:zoom:")) {
			const zoom = Number(mensaje.slice(13)) || 1;
			useVentana.setState({ zoom });
			document.documentElement.style.setProperty("--zoom", String(zoom));
			return;
		}
		switch (mensaje) {
			case "cerrar":
				await guardar();
				puente.postMessage("cerrado");
				break;
			case "ventana:maximizada":
				useVentana.setState({ maximizada: true });
				break;
			case "ventana:normal":
				useVentana.setState({ maximizada: false });
				break;
			case "ventana:activa":
				useVentana.setState({ activa: true });
				break;
			case "ventana:inactiva":
				useVentana.setState({ activa: false });
				break;
		}
	});
	pedir("como-estas");
}
