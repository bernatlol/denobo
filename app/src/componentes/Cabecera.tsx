import { type ReactNode, useLayoutEffect, useRef } from "react";
import { MODOS, type Modo, siguienteModo, useNavegacion } from "../estado/navegacion";
import css from "./Cabecera.module.css";
import { Tecla } from "./comunes";
import { pocoMovimiento } from "./oido";

/** Dónde estaba la pastilla del modo en la pantalla anterior, para que se deslice desde allí. */
let antes: { modo: Modo; x: number; w: number } | null = null;

export const MODO: Record<Modo, { texto: string; ayuda: string; icono: ReactNode }> = {
	directo: { texto: "Directo", ayuda: "Directo: tocar con el teclado, como un DJ", icono: <IconoDirecto /> },
	simple: { texto: "Simple", ayuda: "Simple: eliges dos canciones y Denobo monta el mashup", icono: <IconoSimple /> },
	montaje: { texto: "Montaje", ayuda: "Montaje: colocar los trozos con el ratón", icono: <IconoMontaje /> },
};

/** Cabecera común: el título, el cambio de modo (Directo / Simple / Montaje) y los controles de cada pantalla. */
export function Cabecera({
	titulo,
	modo,
	sinTab,
	children,
}: {
	titulo?: ReactNode;
	modo?: Modo;
	/** Aquí el tabulador va de un campo a otro, no de un modo a otro */
	sinTab?: boolean;
	children?: ReactNode;
}) {
	const ir = useNavegacion((s) => s.ir);
	const modos = useRef<HTMLElement>(null);
	const pastilla = useRef<HTMLSpanElement>(null);

	// La pastilla se coloca debajo del modo elegido; si venimos del otro modo, sale de donde estaba
	useLayoutEffect(() => {
		const nav = modos.current;
		const p = pastilla.current;
		if (!nav || !p || !modo) return;
		const colocar = () => {
			const boton = nav.querySelector<HTMLElement>("[aria-current='page']");
			if (!boton) return null;
			const x = boton.offsetLeft;
			const w = boton.offsetWidth;
			p.style.setProperty("--x", `${x}px`);
			p.style.setProperty("--w", `${w}`);
			return { x, w };
		};
		const vengoDeOtro = antes && antes.modo !== modo && !pocoMovimiento();
		if (vengoDeOtro && antes) {
			p.dataset.quieta = "";
			p.style.setProperty("--x", `${antes.x}px`);
			p.style.setProperty("--w", `${antes.w}`);
			// Que el navegador apunte la posición vieja: sin esto no habría desde dónde deslizarse
			p.getBoundingClientRect();
			// Un fotograma en la posición vieja y luego, con transición, a la nueva
			requestAnimationFrame(() => {
				delete p.dataset.quieta;
				const r = colocar();
				if (r) antes = { modo, ...r };
			});
			// La pantalla nueva entra deslizándose desde el lado del modo
			const lado = MODOS.indexOf(modo) > MODOS.indexOf(antes.modo) ? 1 : -1;
			document.querySelector("main")?.animate(
				[
					{ opacity: 0.2, transform: `translateX(${lado * 18}px)` },
					{ opacity: 1, transform: "none" },
				],
				{ duration: 260, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)" },
			);
		} else {
			p.dataset.quieta = "";
			const r = colocar();
			if (r) antes = { modo, ...r };
			requestAnimationFrame(() => delete p.dataset.quieta);
		}
		const ro = new ResizeObserver(() => {
			if (p.dataset.quieta !== undefined) return;
			const r = colocar();
			if (r) antes = { modo, ...r };
		});
		// También los botones: al quedarse en icono cambian de ancho
		for (const b of nav.querySelectorAll("button")) ro.observe(b);
		return () => ro.disconnect();
	}, [modo]);

	return (
		<header className={`${css.cabecera} cabecera-encoge`}>
			<div className={css.izq}>{titulo && <span className={css.titulo}>{titulo}</span>}</div>
			{modo && (
				<nav aria-label="Modo" className={css.modos} ref={modos}>
					<span ref={pastilla} className={css.pastilla} aria-hidden="true" />
					{MODOS.map((m) => (
						<button
							key={m}
							type="button"
							className={css.modo}
							aria-current={modo === m ? "page" : undefined}
							onClick={() => ir(m)}
							title={MODO[m].ayuda}
						>
							{MODO[m].icono}
							<span className="etq4">{MODO[m].texto}</span> {!sinTab && m === siguienteModo(modo) && <Tecla>Tab</Tecla>}
						</button>
					))}
				</nav>
			)}
			<div className={css.der}>{children}</div>
		</header>
	);
}

function IconoDirecto() {
	return (
		<svg
			className={css.icoModo}
			width="15"
			height="15"
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.6"
			aria-hidden="true"
		>
			<circle cx="5" cy="8" r="3.6" className={css.plato} />
			<circle cx="5" cy="8" r="0.9" fill="currentColor" stroke="none" className={css.plato} />
			<circle cx="12" cy="8" r="2.6" />
		</svg>
	);
}
function IconoMontaje() {
	return (
		<svg className={css.icoModo} width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
			<rect x="1" y="2.5" width="8" height="3" rx="1" className={css.tira} />
			<rect x="5" y="6.5" width="10" height="3" rx="1" className={css.tira} />
			<rect x="2" y="10.5" width="6" height="3" rx="1" className={css.tira} />
		</svg>
	);
}
function IconoSimple() {
	return (
		<svg className={css.icoModo} width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
			<path className={css.chispa} d="M6.5 2l1.4 4.1L12 7.5 7.9 8.9 6.5 13 5.1 8.9 1 7.5l4.1-1.4z" />
			<path className={css.chispa} d="M12.5 9.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
		</svg>
	);
}
