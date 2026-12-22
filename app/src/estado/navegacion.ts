// Qué pantalla se ve. Se guarda en la dirección (#/montaje/<proyecto>) para que recargar no te saque.
import { create } from "zustand";

const PANTALLAS = ["inicio", "canciones", "directo", "simple", "montaje", "exportados"] as const;
export type Pantalla = (typeof PANTALLAS)[number];

/** Las tres maneras de mezclar, en su orden. */
export const MODOS = ["directo", "simple", "montaje"] as const;
export type Modo = (typeof MODOS)[number];
export const esModo = (p: Pantalla): p is Modo => (MODOS as readonly string[]).includes(p);
export const siguienteModo = (m: Modo): Modo => MODOS[(MODOS.indexOf(m) + 1) % MODOS.length]!;

interface EstadoNavegacion {
	pantalla: Pantalla;
	ir(p: Pantalla): void;
}

const trozos = () => location.hash.replace(/^#\/?/, "").split("/");
const conProyecto = (p: string | undefined) => p === "montaje" || p === "simple";

function leerHash(): Pantalla {
	const p = trozos()[0] as Pantalla;
	return PANTALLAS.includes(p) ? p : "inicio";
}

export function proyectoEnHash(): string | null {
	const [p, id] = trozos();
	return conProyecto(p) && id ? decodeURIComponent(id) : null;
}

/** El mashup abierto: sigue abierto aunque se mire otra pantalla. */
let abierto = proyectoEnHash();

function escribirHash(p: Pantalla): void {
	const direccion =
		p === "inicio" ? "#/" : conProyecto(p) && abierto ? `#/${p}/${encodeURIComponent(abierto)}` : `#/${p}`;
	history.replaceState(null, "", direccion);
}

export const useNavegacion = create<EstadoNavegacion>((set) => ({
	pantalla: leerHash(),
	ir(p) {
		set({ pantalla: p });
		escribirHash(p);
	},
}));

export function ponerProyectoEnHash(id: string | null): void {
	abierto = id;
	escribirHash(useNavegacion.getState().pantalla);
}
