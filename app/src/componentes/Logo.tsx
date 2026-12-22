// Logo de Denobo: una D de bloques de 7x7 casillas. Quieta, es solo la D; mientras suena algo se mueve
// con la música, de una de dos maneras (se elige en Ajustes):
// - «disco»: la luz salta de lado en lado del borde en cada pulso, como un disco girando: una vuelta por compás.
// - «ondas» (la que viene puesta): en cada pulso la D se aprieta y suelta una onda de píxeles hacia fuera.
// Al pasar el ratón por encima hace un momento lo mismo, con un pulso de prueba.
import { useEffect, useRef } from "react";
import { type Ajustes, useAjustes } from "../estado/ajustes";
import css from "./Logo.module.css";
import { algoSuena, pocoMovimiento, pulsoSonando } from "./oido";

/** Casillas del borde de la D, en orden como las agujas del reloj desde arriba a la izquierda. */
const BORDE: [number, number][] = [
	[1, 1],
	[2, 1],
	[3, 1],
	[4, 2],
	[4, 3],
	[4, 4],
	[3, 5],
	[2, 5],
	[1, 5],
	[1, 4],
	[1, 3],
	[1, 2],
];
const esBorde = new Set(BORDE.map(([x, y]) => `${x},${y}`));
const enHueco = (x: number, y: number) => x >= 2 && x <= 3 && y >= 2 && y <= 4;

/** Casillas a «r» casillas de la D (contando en diagonal también), sin el hueco: un anillo de un píxel. */
function anillo(r: number): [number, number][] {
	const c: [number, number][] = [];
	for (let y = -4; y <= 10; y++)
		for (let x = -4; x <= 10; x++) {
			if (esBorde.has(`${x},${y}`) || enHueco(x, y)) continue;
			let m = 99;
			for (const [a, b] of BORDE) m = Math.min(m, Math.max(Math.abs(a - x), Math.abs(b - y)));
			if (m === r) c.push([x, y]);
		}
	return c;
}
const ONDAS = [anillo(2), anillo(3)];

/** Duración de un pulso de prueba (al pasar el ratón, o si lo que suena no sabe su tempo). */
const PULSO_PRUEBA_MS = 400;

/**
 * @param muestra Para enseñarlo en Ajustes: se mueve siempre de esa manera, con pulsos de prueba (o con la música,
 * si suena algo), aunque el logo de arriba esté puesto de otra.
 */
export function Logo({ tam = 28, muestra }: { tam?: number; muestra?: Ajustes["logoAnimacion"] }) {
	const ref = useRef<SVGSVGElement>(null);
	const modo = useAjustes((s) => s.logoAnimacion);
	const modoRef = useRef(modo);
	modoRef.current = muestra ?? modo;
	const enMuestra = useRef(!!muestra);

	useEffect(() => {
		const svg = ref.current;
		if (!svg) return;
		const todas = (sel: string) => [...svg.querySelectorAll<SVGRectElement>(sel)];
		const borde = todas("[data-borde]");
		const centro = svg.querySelector<SVGRectElement>("[data-centro]")!;
		const ondas = [0, 1].map((i) => todas(`[data-onda="${i}"]`));
		const cuerpo = svg.querySelector<SVGGElement>("[data-cuerpo]")!;
		const marcaHover = svg.closest(".logo-ola") ?? svg;

		// Solo se toca el DOM cuando algo cambia
		const antes = new Map<Element, string>();
		const poner = (e: Element, valor: string) => {
			if (antes.get(e) === valor) return;
			antes.set(e, valor);
			if (valor) e.setAttribute("data-luz", valor);
			else e.removeAttribute("data-luz");
		};
		const apretar = (si: boolean) => {
			if ((antes.get(cuerpo) === "si") === si) return;
			antes.set(cuerpo, si ? "si" : "");
			cuerpo.toggleAttribute("data-apretada", si);
		};

		let marco = 0;
		let vivo = false;
		let pruebaHasta = 0;
		let desde = 0;
		let impar = false;

		const limpiar = () => {
			for (const e of [...borde, centro, ...ondas.flat()]) poner(e, "");
			apretar(false);
			delete svg.dataset.vivo;
		};

		const paso = (ahora: number) => {
			const deVerdad = vivo;
			if (!deVerdad && ahora >= pruebaHasta) {
				limpiar();
				marco = 0;
				return;
			}
			marco = requestAnimationFrame(paso);
			// A medio ritmo de pantalla basta, y deja la CPU para el sonido
			impar = !impar;
			if (impar) return;
			svg.dataset.vivo = "";
			const deReloj = (ahora - desde) / PULSO_PRUEBA_MS;
			const pulso = deVerdad ? (pulsoSonando() ?? deReloj) : deReloj;
			const fase = pulso - Math.floor(pulso);
			const m = modoRef.current;

			if (m === "disco") {
				// El borde son 4 lados de 3 casillas: en cada pulso la luz salta al lado siguiente y se
				// enciende de golpe, así se ve el pulso; una vuelta entera es un compás (4 pulsos)
				const lado = ((Math.floor(pulso) % 4) + 4) % 4;
				const golpe = fase < 0.25;
				borde.forEach((e, i) => {
					const atras = (lado - Math.floor(i / 3) + 4) % 4;
					poner(e, atras === 0 ? (golpe ? "cabeza" : "lleno") : atras === 1 ? "cola2" : "tenue");
				});
				poner(centro, lado === 0 && golpe ? "cabeza" : "");
			} else poner(centro, "");

			if (m === "ondas") {
				for (const e of borde) poner(e, fase < 0.12 ? "cabeza" : "");
				for (const e of ondas[0]!) poner(e, fase < 0.14 ? "onda1" : fase < 0.26 ? "onda3" : "");
				for (const e of ondas[1]!)
					poner(e, fase >= 0.12 && fase < 0.26 ? "onda2" : fase >= 0.26 && fase < 0.38 ? "onda4" : "");
				apretar(fase < 0.1);
			} else {
				for (const e of ondas.flat()) poner(e, "");
				apretar(false);
			}
		};

		const arrancar = () => {
			if (!marco) marco = requestAnimationFrame(paso);
		};
		// Mirar de vez en cuando si suena algo; el bucle de cada fotograma solo corre mientras se mueve
		const vigia = setInterval(() => {
			// De muestra: se para si se pide menos animación y vuelve a moverse si se quita
			if (enMuestra.current) {
				if (pocoMovimiento()) pruebaHasta = 0;
				else if (pruebaHasta !== Number.POSITIVE_INFINITY) {
					desde = performance.now();
					pruebaHasta = Number.POSITIVE_INFINITY;
					arrancar();
				}
			}
			const toca = algoSuena() && !pocoMovimiento();
			if (toca && !vivo) {
				vivo = true;
				desde = performance.now();
				arrancar();
			} else if (!toca && vivo) vivo = false;
		}, 250);
		const alPasar = () => {
			if (vivo || enMuestra.current || pocoMovimiento()) return;
			desde = performance.now();
			pruebaHasta = desde + PULSO_PRUEBA_MS * 4;
			arrancar();
		};
		marcaHover.addEventListener("pointerenter", alPasar);
		// De muestra: pulsos de prueba sin parar (si no se ha pedido menos animación)
		if (enMuestra.current && !pocoMovimiento()) {
			desde = performance.now();
			pruebaHasta = Number.POSITIVE_INFINITY;
			arrancar();
		}
		return () => {
			clearInterval(vigia);
			cancelAnimationFrame(marco);
			marcaHover.removeEventListener("pointerenter", alPasar);
		};
	}, []);

	return (
		<svg
			ref={ref}
			className={css.logo}
			width={tam}
			height={tam}
			viewBox="0 0 7 7"
			shapeRendering="crispEdges"
			aria-hidden="true"
		>
			{ONDAS.map((a, i) =>
				a.map(([x, y]) => <rect key={`o${i}-${x}-${y}`} data-onda={i} x={x} y={y} width="1" height="1" />),
			)}
			<g data-cuerpo="">
				{BORDE.map(([x, y]) => (
					<rect key={`b${x}-${y}`} data-borde="" x={x} y={y} width="1" height="1" />
				))}
				<rect data-centro="" x="2.5" y="3" width="1" height="1" />
			</g>
		</svg>
	);
}
