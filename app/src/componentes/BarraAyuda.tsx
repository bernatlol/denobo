// Barra de ayuda de abajo: explica al momento lo que hay debajo del ratón (sale de su «title» o su nombre).
import { useEffect, useState } from "react";

function textoDe(el: Element | null): string | null {
	for (let e = el; e && e !== document.body; e = e.parentElement) {
		const t = e.getAttribute("title") || e.getAttribute("data-ayuda");
		if (t) return t;
		if (e instanceof HTMLButtonElement || e.getAttribute("role") === "button") {
			const a = e.getAttribute("aria-label");
			if (a) return a;
		}
	}
	return null;
}

export function BarraAyuda({ porDefecto }: { porDefecto: string }) {
	const [texto, setTexto] = useState<string | null>(null);
	useEffect(() => {
		const sobre = (ev: PointerEvent) => setTexto(textoDe(ev.target as Element));
		document.addEventListener("pointerover", sobre);
		return () => document.removeEventListener("pointerover", sobre);
	}, []);
	return (
		<div className="barra-ayuda" aria-hidden="true">
			<svg
				width="14"
				height="14"
				viewBox="0 0 18 18"
				fill="none"
				stroke="currentColor"
				strokeWidth="1.8"
				aria-hidden="true"
			>
				<circle cx="9" cy="9" r="7" />
				<path d="M9 8v5M9 5.2v.1" strokeLinecap="round" />
			</svg>
			<b>{texto ?? porDefecto}</b>
		</div>
	);
}
