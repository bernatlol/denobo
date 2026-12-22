// Menú desplegable propio, en vez del del navegador: botón con lo elegido y una lista que se abre
// hacia donde haya sitio. Se maneja con el ratón y con las flechas, Intro y Esc.
import { type KeyboardEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import css from "./Desplegable.module.css";

export interface Opcion<V extends string> {
	valor: V;
	nombre: string;
	/** Una línea que explica la opción, debajo de su nombre */
	explica?: string;
}

export function Desplegable<V extends string>({
	valor,
	opciones,
	alCambiar,
	etiqueta,
	desactivado,
	textoVacio = "—",
}: {
	valor: V | null;
	opciones: Opcion<V>[];
	alCambiar: (v: V) => void;
	/** Nombre para los lectores de pantalla */
	etiqueta: string;
	desactivado?: boolean;
	/** Lo que se ve si no hay nada elegido */
	textoVacio?: string;
}) {
	const [abierto, setAbierto] = useState(false);
	const [foco, setFoco] = useState(0);
	const [sitio, setSitio] = useState<{ left: number; top?: number; bottom?: number; width: number } | null>(null);
	const boton = useRef<HTMLButtonElement>(null);
	const lista = useRef<HTMLDivElement>(null);
	const id = useId();
	const elegida = opciones.find((o) => o.valor === valor);

	const abrir = () => {
		if (desactivado) return;
		setFoco(
			Math.max(
				0,
				opciones.findIndex((o) => o.valor === valor),
			),
		);
		setAbierto(true);
	};
	const cerrar = (volverAlBoton = true) => {
		setAbierto(false);
		if (volverAlBoton) boton.current?.focus();
	};
	const elegir = (v: V) => {
		if (v !== valor) alCambiar(v);
		cerrar();
	};

	// Dónde se abre: debajo si cabe, si no encima
	useLayoutEffect(() => {
		if (!abierto || !boton.current) return;
		const r = boton.current.getBoundingClientRect();
		const alto = lista.current?.offsetHeight ?? 0;
		const ancho = Math.max(r.width, 180);
		const left = Math.min(r.left, window.innerWidth - ancho - 8);
		if (r.bottom + alto + 6 <= window.innerHeight) setSitio({ left, top: r.bottom + 3, width: ancho });
		else setSitio({ left, bottom: window.innerHeight - r.top + 3, width: ancho });
	}, [abierto]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: solo al abrir o cerrar
	useEffect(() => {
		if (!abierto) return;
		const fuera = (e: PointerEvent) => {
			const t = e.target as Node;
			if (!lista.current?.contains(t) && !boton.current?.contains(t)) cerrar(false);
		};
		const cerrarSinFoco = () => cerrar(false);
		document.addEventListener("pointerdown", fuera, true);
		window.addEventListener("resize", cerrarSinFoco);
		window.addEventListener("blur", cerrarSinFoco);
		return () => {
			document.removeEventListener("pointerdown", fuera, true);
			window.removeEventListener("resize", cerrarSinFoco);
			window.removeEventListener("blur", cerrarSinFoco);
		};
	}, [abierto]);

	// El foco pasa a la lista cuando ya está colocada (oculta no se puede enfocar)
	useEffect(() => {
		if (abierto && sitio) lista.current?.focus();
	}, [abierto, sitio]);
	useEffect(() => {
		if (!abierto) setSitio(null);
	}, [abierto]);

	const teclaBoton = (e: KeyboardEvent) => {
		if (abierto) return teclaLista(e);
		if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
			e.preventDefault();
			e.stopPropagation();
			abrir();
		}
	};
	const teclaLista = (e: KeyboardEvent) => {
		e.stopPropagation();
		if (e.key === "ArrowDown") setFoco((f) => Math.min(opciones.length - 1, f + 1));
		else if (e.key === "ArrowUp") setFoco((f) => Math.max(0, f - 1));
		else if (e.key === "Home") setFoco(0);
		else if (e.key === "End") setFoco(opciones.length - 1);
		else if (e.key === "Enter" || e.key === " ") {
			const o = opciones[foco];
			if (o) elegir(o.valor);
		} else if (e.key === "Escape" || e.key === "Tab") cerrar(e.key === "Escape");
		else return;
		e.preventDefault();
	};

	return (
		<>
			<button
				ref={boton}
				type="button"
				className={css.boton}
				data-abierto={abierto || undefined}
				disabled={desactivado}
				aria-haspopup="listbox"
				aria-expanded={abierto}
				aria-controls={abierto ? id : undefined}
				aria-label={`${etiqueta}: ${elegida?.nombre ?? textoVacio}`}
				onClick={() => (abierto ? cerrar() : abrir())}
				onKeyDown={teclaBoton}
			>
				<span className={css.texto}>{desactivado || !elegida ? textoVacio : elegida.nombre}</span>
				<svg className={css.flecha} viewBox="0 0 10 6" aria-hidden="true">
					<path d="M1 1l4 4 4-4" />
				</svg>
			</button>
			{abierto &&
				createPortal(
					<div
						ref={lista}
						id={id}
						role="listbox"
						tabIndex={-1}
						aria-label={etiqueta}
						aria-activedescendant={`${id}-${foco}`}
						className={css.lista}
						style={sitio ? { ...sitio } : { visibility: "hidden", left: 0, top: 0 }}
						onKeyDown={teclaLista}
					>
						{opciones.map((o, i) => (
							<div
								key={o.valor}
								id={`${id}-${i}`}
								role="option"
								tabIndex={-1}
								aria-selected={o.valor === valor}
								data-foco={i === foco || undefined}
								className={css.opcion}
								onPointerEnter={() => setFoco(i)}
								onClick={() => elegir(o.valor)}
								onKeyDown={teclaLista}
							>
								<span className={css.marca} aria-hidden="true" />
								<span>
									<span className={css.nombre}>{o.nombre}</span>
									{o.explica && <span className={css.explica}>{o.explica}</span>}
								</span>
							</div>
						))}
					</div>,
					document.body,
				)}
		</>
	);
}
