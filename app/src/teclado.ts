// Atajos de teclado: una sola capa para todo el estudio.
// - Usa event.code (la posición de la tecla): la Ñ es «Semicolon» en un teclado español.
// - Ignora la auto-repetición al mantener pulsado.
// - No hace nada mientras escribes en un campo de texto.
// - Con el tabulador se llega a los botones, y ahí Espacio pulsa el botón. Mayús + Tab nunca es un atajo.
// - Si la ventana pierde el foco, suelta los efectos que estuvieras manteniendo.
import { useEffect, useRef } from "react";

export interface Manejador {
	abajo?: (e: KeyboardEvent) => void;
	arriba?: (e: KeyboardEvent) => void;
	/** Dejar que se repita al mantener pulsado (p. ej. flechas). */
	repetir?: boolean;
}
export type MapaTeclas = Record<string, Manejador | (() => void)>;

function escribiendo(e: KeyboardEvent): boolean {
	const t = e.target as HTMLElement | null;
	if (!t) return false;
	if (t.isContentEditable) return true;
	if (t.tagName === "TEXTAREA" || t.tagName === "SELECT") return true;
	if (t.tagName === "INPUT") {
		const tipo = (t as HTMLInputElement).type;
		return !["checkbox", "radio", "range", "button"].includes(tipo);
	}
	return false;
}

function dentroDeVentana(e: KeyboardEvent): boolean {
	return !!(e.target as HTMLElement | null)?.closest?.("[role=dialog]");
}

/** El botón al que se ha llegado con el tabulador. Con el ratón no cuenta: después de un clic, Espacio sigue siendo un atajo. */
let conTabulador: EventTarget | null = null;
if (typeof window !== "undefined") {
	let tabulando = false;
	window.addEventListener("keydown", (e) => (tabulando = e.code === "Tab"), true);
	window.addEventListener("pointerdown", () => (conTabulador = null), true);
	window.addEventListener("focusin", (e) => (conTabulador = tabulando ? e.target : null), true);
}
const pulsaBoton = (e: KeyboardEvent) =>
	e.code === "Space" &&
	e.target === conTabulador &&
	!!(e.target as HTMLElement | null)?.closest?.("button, a, [role=button]");

export function nombreTecla(e: KeyboardEvent): string {
	return `${e.ctrlKey || e.metaKey ? "Ctrl+" : ""}${e.shiftKey ? "Shift+" : ""}${e.altKey ? "Alt+" : ""}${e.code}`;
}

export function useTeclas(mapa: MapaTeclas, activo = true): void {
	const ref = useRef(mapa);
	ref.current = mapa;
	useEffect(() => {
		if (!activo) return;
		const pulsadas = new Map<string, Manejador>();
		const buscar = (e: KeyboardEvent): [string, Manejador] | null => {
			for (const clave of e.code === "Tab" ? [nombreTecla(e)] : [nombreTecla(e), e.code]) {
				const m = ref.current[clave];
				if (m) return [clave, typeof m === "function" ? { abajo: m } : m];
			}
			return null;
		};
		const abajo = (e: KeyboardEvent) => {
			if (escribiendo(e) || dentroDeVentana(e) || pulsaBoton(e)) return;
			const r = buscar(e);
			if (!r) return;
			e.preventDefault();
			const [clave, m] = r;
			if (e.repeat && !m.repetir) return;
			if (m.arriba) pulsadas.set(e.code, m);
			m.abajo?.(e);
			void clave;
		};
		const arriba = (e: KeyboardEvent) => {
			const m = pulsadas.get(e.code);
			if (!m) return;
			pulsadas.delete(e.code);
			e.preventDefault();
			m.arriba?.(e);
		};
		const soltarTodo = () => {
			for (const [code, m] of pulsadas) m.arriba?.(new KeyboardEvent("keyup", { code }));
			pulsadas.clear();
		};
		window.addEventListener("keydown", abajo);
		window.addEventListener("keyup", arriba);
		window.addEventListener("blur", soltarTodo);
		document.addEventListener("visibilitychange", soltarTodo);
		return () => {
			soltarTodo();
			window.removeEventListener("keydown", abajo);
			window.removeEventListener("keyup", arriba);
			window.removeEventListener("blur", soltarTodo);
			document.removeEventListener("visibilitychange", soltarTodo);
		};
	}, [activo]);
}
