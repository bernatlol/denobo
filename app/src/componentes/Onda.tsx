// Onda de una pieza dibujada en canvas a partir de los picos precalculados (50 por segundo).
import { useEffect, useRef } from "react";
import { useAjustes } from "../estado/ajustes";

export function Onda({
	picos,
	porSegundo = 50,
	desde,
	hasta,
	color,
	alto = 40,
	opacidad = 0.85,
}: {
	picos: number[] | undefined;
	porSegundo?: number;
	desde: number;
	hasta: number;
	color: string;
	alto?: number;
	opacidad?: number;
}) {
	const ref = useRef<HTMLCanvasElement>(null);
	// El color sale del tema: al cambiar de tema hay que volver a pintar
	const tema = useAjustes((s) => s.tema);
	// biome-ignore lint/correctness/useExhaustiveDependencies: «tema» no se lee aquí, pero cambia el color que da el CSS
	useEffect(() => {
		const lienzo = ref.current;
		if (!lienzo) return;
		const dibujar = () => {
			const ancho = lienzo.clientWidth;
			const dpr = window.devicePixelRatio || 1;
			lienzo.width = Math.max(1, Math.round(ancho * dpr));
			lienzo.height = Math.round(alto * dpr);
			const g = lienzo.getContext("2d");
			if (!g || !picos || ancho <= 0) return;
			g.clearRect(0, 0, lienzo.width, lienzo.height);
			g.fillStyle = getComputedStyle(lienzo).color || color;
			g.globalAlpha = opacidad;
			const cols = lienzo.width;
			const mitad = lienzo.height / 2;
			const porCol = ((hasta - desde) * porSegundo) / cols;
			for (let x = 0; x < cols; x++) {
				const a = Math.floor(desde * porSegundo + x * porCol);
				const b = Math.max(a + 1, Math.floor(desde * porSegundo + (x + 1) * porCol));
				let m = 0;
				for (let i = Math.max(0, a); i < Math.min(picos.length, b); i++) m = Math.max(m, picos[i]!);
				const h = Math.max(dpr * 0.5, (m / 255) * mitad * 0.95);
				g.fillRect(x, mitad - h, 1, h * 2);
			}
		};
		dibujar();
		const obs = new ResizeObserver(dibujar);
		obs.observe(lienzo);
		return () => obs.disconnect();
	}, [picos, porSegundo, desde, hasta, color, alto, opacidad, tema]);
	return (
		<canvas
			ref={ref}
			style={{ width: "100%", height: alto, display: "block", color }}
			aria-hidden="true"
			tabIndex={-1}
		/>
	);
}
