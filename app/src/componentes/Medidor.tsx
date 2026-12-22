// Medidores que se mueven con lo que suena: nivel de la salida (izquierda y derecha) y una pequeña onda en vivo.
// Solo escuchan la salida general; no cambian el sonido.
import { useEffect, useRef } from "react";
import { salida } from "../audio/motor";
import css from "./Medidor.module.css";
import { pocoMovimiento } from "./oido";

interface Escucha {
	izq: AnalyserNode;
	der: AnalyserNode;
	datos: Float32Array<ArrayBuffer>;
}
let escucha: Escucha | null = null;

/** Se engancha a la salida la primera vez que hace falta (cuando ya suena algo). */
function escuchar(): Escucha {
	if (escucha) return escucha;
	const s = salida();
	const c = s.context;
	const div = c.createChannelSplitter(2);
	const izq = c.createAnalyser();
	const der = c.createAnalyser();
	izq.fftSize = der.fftSize = 1024;
	s.connect(div);
	div.connect(izq, 0);
	div.connect(der, 1);
	escucha = { izq, der, datos: new Float32Array(1024) };
	return escucha;
}

function pico(a: AnalyserNode, datos: Float32Array<ArrayBuffer>): number {
	a.getFloatTimeDomainData(datos);
	let m = 0;
	for (let i = 0; i < datos.length; i++) {
		const v = Math.abs(datos[i]!);
		if (v > m) m = v;
	}
	return m;
}

/** De amplitud a la altura del medidor (0 a 1), en una escala que se parece a lo que oye el oído. */
function altura(v: number): number {
	if (v <= 0.0001) return 0;
	const db = 20 * Math.log10(v);
	return Math.max(0, Math.min(1, (db + 48) / 48));
}

const SEGMENTOS = 22;

/** Colores del tema (se vuelven a leer si cambia el tema). */
let colores = { bien: "#8fe04a", fuerte: "#f2d24a", mucho: "#ff5f4f", onda: "#cfeaf3", clase: "" };
function coloresTema() {
	const clase = document.documentElement.className;
	if (clase === colores.clase) return colores;
	const css = getComputedStyle(document.documentElement);
	const v = (n: string, d: string) => css.getPropertyValue(n).trim() || d;
	colores = {
		bien: v("--nivel-bien", "#8fe04a"),
		fuerte: v("--nivel-fuerte", "#f2d24a"),
		mucho: v("--nivel-mucho", "#ff5f4f"),
		onda: v("--onda-vivo", "#cfeaf3"),
		clase,
	};
	return colores;
}

export function Medidor({ sonando, onda = true }: { sonando: () => boolean; onda?: boolean }) {
	const barras = useRef<HTMLCanvasElement>(null);
	const osc = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		let id = 0;
		const nivel = [0, 0];
		const tope = [0, 0];
		const quieto = [0, 0];
		let dormido = false;
		const dibujar = () => {
			id = requestAnimationFrame(dibujar);
			const suena = sonando();
			if (!suena && dormido) return;
			const e = suena ? escuchar() : escucha;
			const ahora = e ? [altura(pico(e.izq, e.datos)), altura(pico(e.der, e.datos))] : [0, 0];
			for (const i of [0, 1]) {
				// Sube al momento y baja despacio, como una aguja con peso
				nivel[i] = ahora[i]! > nivel[i]! ? ahora[i]! : Math.max(0, nivel[i]! - 0.018);
				if (nivel[i]! >= tope[i]!) {
					tope[i] = nivel[i]!;
					quieto[i] = 40;
				} else if (quieto[i]! > 0) quieto[i]!--;
				else tope[i] = Math.max(0, tope[i]! - 0.01);
			}
			// En silencio y ya dibujado en reposo: no hace falta repintar
			const reposo = !suena && nivel[0] === 0 && nivel[1] === 0 && tope[0] === 0 && tope[1] === 0;
			if (reposo && dormido) return;
			dormido = reposo;
			const tema = coloresTema();
			const b = barras.current;
			if (b) {
				const g = b.getContext("2d");
				const w = b.width;
				const h = b.height;
				if (g) {
					g.clearRect(0, 0, w, h);
					const alto = h / 2 - 1;
					const ancho = w / SEGMENTOS;
					for (const i of [0, 1]) {
						const y = i * (alto + 2);
						const lit = Math.round(nivel[i]! * SEGMENTOS);
						const pk = Math.min(SEGMENTOS - 1, Math.round(tope[i]! * SEGMENTOS) - 1);
						for (let s = 0; s < SEGMENTOS; s++) {
							const f = s / SEGMENTOS;
							const color = f >= 0.93 ? tema.mucho : f >= 0.74 ? tema.fuerte : tema.bien;
							const on = s < lit || s === pk;
							g.globalAlpha = on ? 1 : 0.13;
							g.fillStyle = color;
							g.fillRect(s * ancho + 0.5, y, ancho - 1.5, alto);
						}
					}
					g.globalAlpha = 1;
				}
			}
			const o = osc.current;
			if (o) {
				const g = o.getContext("2d");
				if (g) {
					g.clearRect(0, 0, o.width, o.height);
					g.strokeStyle = tema.onda;
					g.lineWidth = 1.2;
					g.beginPath();
					const mitad = o.height / 2;
					if (e && (suena || nivel[0]! > 0.02)) {
						e.izq.getFloatTimeDomainData(e.datos);
						const paso = e.datos.length / o.width;
						for (let x = 0; x < o.width; x++) {
							const v = e.datos[Math.floor(x * paso)]!;
							const y = mitad - v * mitad * 0.9;
							if (x === 0) g.moveTo(x, y);
							else g.lineTo(x, y);
						}
					} else {
						g.moveTo(0, mitad);
						g.lineTo(o.width, mitad);
					}
					g.stroke();
				}
			}
		};
		id = requestAnimationFrame(dibujar);
		return () => cancelAnimationFrame(id);
	}, [sonando]);

	return (
		<div className={css.medidor} title="Nivel de lo que suena: verde va bien, amarillo es fuerte y rojo, demasiado">
			{onda && <canvas ref={osc} className={css.osc} width={96} height={30} aria-hidden="true" tabIndex={-1} />}
			<canvas ref={barras} className={css.barras} width={110} height={22} aria-hidden="true" tabIndex={-1} />
		</div>
	);
}

/** Cuatro luces, una por pulso del compás: parpadean a tempo mientras suena. */
export function Pulsos({ pulso }: { pulso: () => number | null }) {
	const ref = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		let id = 0;
		let antes = -2;
		const f = () => {
			id = requestAnimationFrame(f);
			const p = pulso();
			const n = p === null ? -1 : ((Math.floor(p) % 4) + 4) % 4;
			if (n === antes || !ref.current) return;
			antes = n;
			const quieto = pocoMovimiento();
			ref.current.querySelectorAll("i").forEach((el, i) => {
				el.dataset.encendida = String(i === n);
				// La luz que se enciende da un saltito: se ve el golpe aunque no se mire fijo
				if (i === n && !quieto)
					el.animate([{ transform: "scale(1.45)" }, { transform: "none" }], {
						duration: 180,
						easing: "cubic-bezier(0.2, 0.8, 0.3, 1)",
					});
			});
		};
		id = requestAnimationFrame(f);
		return () => cancelAnimationFrame(id);
	}, [pulso]);
	return (
		<span ref={ref} className={css.pulsos} title="Los pulsos del compás: se encienden a tempo" aria-hidden="true">
			<i className="led" />
			<i className="led" />
			<i className="led" />
			<i className="led" />
		</span>
	);
}
