// Globitos de ayuda propios: sustituyen a los del navegador. Cualquier «title» de la página se pasa a
// «data-ayuda» (para que el navegador no saque el suyo) y aquí se enseña con el aspecto del estudio.
import { useEffect, useRef, useState } from "react";

const ESPERA = 450;
const MARGEN = 8;

/** Pasa el «title» de un elemento a «data-ayuda». */
function pasar(el: Element) {
	const t = el.getAttribute("title");
	if (t === null) return;
	el.removeAttribute("title");
	if (!t) return;
	el.setAttribute("data-ayuda", t);
	// Si el «title» era su único nombre, que los lectores de pantalla lo sigan teniendo
	if (!el.hasAttribute("aria-label") && !el.textContent?.trim()) el.setAttribute("aria-label", t);
}

function pasarTodo(raiz: ParentNode) {
	for (const el of raiz.querySelectorAll("[title]")) pasar(el);
}

type Estado = { texto: string; x: number; y: number; arriba: boolean } | null;

export function Globitos() {
	const [globo, setGlobo] = useState<Estado>(null);
	const caja = useRef<HTMLDivElement>(null);
	const [ajuste, setAjuste] = useState(0);

	useEffect(() => {
		pasarTodo(document);
		const obs = new MutationObserver((cambios) => {
			for (const c of cambios) {
				if (c.type === "attributes") pasar(c.target as Element);
				else
					for (const n of c.addedNodes)
						if (n instanceof Element) {
							pasar(n);
							pasarTodo(n);
						}
			}
		});
		obs.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["title"] });

		let reloj = 0;
		let actual: Element | null = null;
		const quitar = () => {
			clearTimeout(reloj);
			actual = null;
			setGlobo(null);
		};
		const sobre = (ev: PointerEvent) => {
			const el = (ev.target as Element).closest?.("[data-ayuda]") ?? null;
			if (el === actual) return;
			clearTimeout(reloj);
			actual = el;
			setGlobo(null);
			if (!el) return;
			reloj = window.setTimeout(() => {
				if (!el.isConnected) return;
				const r = el.getBoundingClientRect();
				const arriba = r.bottom + 40 > window.innerHeight;
				setGlobo({
					texto: el.getAttribute("data-ayuda") ?? "",
					x: Math.min(Math.max(ev.clientX, r.left), r.right),
					y: arriba ? r.top - MARGEN : r.bottom + MARGEN,
					arriba,
				});
			}, ESPERA);
		};
		// Si el texto cambia mientras se ve (p. ej. «Callar» → «Activar»), se actualiza
		const cambio = new MutationObserver(() => {
			if (actual) setGlobo((g) => (g ? { ...g, texto: actual?.getAttribute("data-ayuda") ?? g.texto } : g));
		});
		cambio.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-ayuda"] });
		document.addEventListener("pointerover", sobre);
		document.addEventListener("pointerdown", quitar, true);
		document.addEventListener("wheel", quitar, { passive: true });
		document.addEventListener("keydown", quitar);
		window.addEventListener("blur", quitar);
		return () => {
			obs.disconnect();
			cambio.disconnect();
			clearTimeout(reloj);
			document.removeEventListener("pointerover", sobre);
			document.removeEventListener("pointerdown", quitar, true);
			document.removeEventListener("wheel", quitar);
			document.removeEventListener("keydown", quitar);
			window.removeEventListener("blur", quitar);
		};
	}, []);

	// Que no se salga de la ventana por los lados
	useEffect(() => {
		if (!globo || !caja.current) return;
		const r = caja.current.getBoundingClientRect();
		let d = 0;
		if (r.left < MARGEN) d = MARGEN - r.left;
		else if (r.right > window.innerWidth - MARGEN) d = window.innerWidth - MARGEN - r.right;
		if (d) setAjuste((a) => a + d);
	}, [globo]);
	useEffect(() => {
		if (!globo) setAjuste(0);
	}, [globo]);

	if (!globo) return null;
	return (
		<div
			ref={caja}
			className="globito"
			data-arriba={globo.arriba || undefined}
			style={{ left: globo.x + ajuste, top: globo.y }}
			role="tooltip"
		>
			{globo.texto}
		</div>
	);
}
