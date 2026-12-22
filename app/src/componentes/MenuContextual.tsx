// Menú del clic derecho, propio del estudio (el del navegador no se usa). Se cierra al elegir, al hacer
// clic fuera, con Escape o al mover la línea de tiempo.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import css from "./MenuContextual.module.css";

export interface OpcionMenu {
	texto: string;
	/** La tecla que hace lo mismo, para aprenderla */
	tecla?: string;
	/** Explicación que sale en el globito */
	explica?: string;
	desactivada?: boolean;
	/** Quita algo: se pinta en rojo al pasar por encima */
	quita?: boolean;
	accion: () => void;
}

/** Una opción, o una raya para separar grupos */
export type EntradaMenu = OpcionMenu | "raya";

export function MenuContextual({
	x,
	y,
	titulo,
	entradas,
	alCerrar,
}: {
	x: number;
	y: number;
	titulo?: string;
	entradas: EntradaMenu[];
	alCerrar: () => void;
}) {
	const caja = useRef<HTMLDivElement>(null);
	const [sitio, setSitio] = useState<{ left: number; top: number } | null>(null);
	const opciones = entradas.filter((e): e is OpcionMenu => e !== "raya");
	const [foco, setFoco] = useState(-1);

	// Que no se salga de la ventana
	useLayoutEffect(() => {
		const el = caja.current;
		if (!el) return;
		const r = el.getBoundingClientRect();
		setSitio({
			left: Math.max(4, Math.min(x, window.innerWidth - r.width - 4)),
			top: Math.max(4, Math.min(y, window.innerHeight - r.height - 4)),
		});
		el.focus();
	}, [x, y]);

	useEffect(() => {
		const fuera = (e: PointerEvent) => {
			if (!caja.current?.contains(e.target as Node)) alCerrar();
		};
		const cerrar = () => alCerrar();
		window.addEventListener("pointerdown", fuera, true);
		window.addEventListener("wheel", cerrar, true);
		window.addEventListener("resize", cerrar);
		window.addEventListener("blur", cerrar);
		return () => {
			window.removeEventListener("pointerdown", fuera, true);
			window.removeEventListener("wheel", cerrar, true);
			window.removeEventListener("resize", cerrar);
			window.removeEventListener("blur", cerrar);
		};
	}, [alCerrar]);

	function elegir(o: OpcionMenu) {
		if (o.desactivada) return;
		alCerrar();
		o.accion();
	}
	function tecla(e: React.KeyboardEvent) {
		// Las teclas del menú no llegan al Montaje (Espacio no debe ponerlo a sonar)
		e.stopPropagation();
		const activas = opciones.map((o, i) => (o.desactivada ? -1 : i)).filter((i) => i >= 0);
		if (e.key === "Escape") {
			e.preventDefault();
			alCerrar();
		} else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
			e.preventDefault();
			if (!activas.length) return;
			const ahora = activas.indexOf(foco);
			const sig = e.key === "ArrowDown" ? (ahora + 1) % activas.length : (ahora - 1 + activas.length) % activas.length;
			setFoco(activas[ahora < 0 && e.key === "ArrowUp" ? activas.length - 1 : sig]!);
		} else if (e.key === "Enter" || e.key === " ") {
			e.preventDefault();
			const o = opciones[foco];
			if (o) elegir(o);
		}
	}

	let i = -1;
	return createPortal(
		<div
			ref={caja}
			role="menu"
			tabIndex={-1}
			aria-label={titulo ?? "Menú"}
			className={css.menu}
			style={sitio ?? { left: x, top: y, visibility: "hidden" }}
			onKeyDown={tecla}
			onContextMenu={(e) => e.preventDefault()}
		>
			{titulo && <div className={css.titulo}>{titulo}</div>}
			{entradas.map((e, n) => {
				if (e === "raya") return <div key={`raya-${n}`} className={css.raya} role="separator" />;
				i++;
				const indice = i;
				return (
					<div
						key={e.texto}
						role="menuitem"
						tabIndex={-1}
						aria-disabled={e.desactivada || undefined}
						data-foco={foco === indice || undefined}
						data-quita={e.quita || undefined}
						className={css.opcion}
						title={e.explica}
						onPointerEnter={() => setFoco(e.desactivada ? -1 : indice)}
						onClick={() => elegir(e)}
						onKeyDown={tecla}
					>
						<span className={css.texto}>{e.texto}</span>
						{e.tecla && <span className="tecla">{e.tecla}</span>}
					</div>
				);
			})}
		</div>,
		document.body,
	);
}
