// La forma de la entrada y de la salida dibujada sobre cada trozo, y las bolitas para alargarlas.
import type { PointerEvent as EventoPuntero } from "react";
import type { Entrada, Salida } from "../../proyecto/modelo";
import css from "./Fundidos.module.css";

const ALTO = 100; // el dibujo se estira al alto del trozo

/** «1 compás», «2 pulsos», «1,5 pulsos», «5,3 compases»… */
export function enPalabras(pulsos: number): string {
	const n = (x: number) => (Math.round(x * 10) / 10).toLocaleString("es");
	if (pulsos >= 4) {
		const c = pulsos / 4;
		if (Number.isInteger(c)) return c === 1 ? "1 compás" : `${c} compases`;
		return `${n(c)} compases`;
	}
	const p = Math.round(pulsos * 4) / 4;
	return `${n(p)} ${p === 1 ? "pulso" : "pulsos"}`;
}

/** Camino de la línea de volumen, de 0 a 100 de ancho; `y` 0 es arriba (suena entero). */
function linea(tipo: Entrada | Salida, lado: "entrada" | "salida"): string {
	const puntos: string[] = [];
	for (let k = 0; k <= 16; k++) {
		const x = k / 16;
		// Lo que queda de sonido en ese punto (1 entero, 0 nada)
		const queda = lado === "entrada" ? x : tipo === "largo" ? (1 - x) ** 2 : tipo === "frenazo" ? 1 - x ** 3 : 1 - x;
		puntos.push(`${(x * 100).toFixed(1)},${((1 - queda) * ALTO).toFixed(1)}`);
	}
	return puntos.join(" ");
}

export function FormaFundido({
	lado,
	tipo,
	ancho,
}: {
	lado: "entrada" | "salida";
	tipo: Entrada | Salida;
	ancho: number;
}) {
	if (ancho < 2) return null;
	const p = linea(tipo, lado);
	// Filtros y eco no bajan el volumen: línea discontinua
	const discontinua = tipo === "filtro" || tipo === "graves" || tipo === "eco" || tipo === "subida";
	// Lo apagado queda por encima de la línea
	const sombra = `0,0 ${p} 100,0`;
	return (
		<svg
			className={`${css.forma} ${lado === "entrada" ? css.formaEntrada : css.formaSalida}`}
			style={{ width: ancho }}
			viewBox={`0 0 100 ${ALTO}`}
			preserveAspectRatio="none"
			aria-hidden="true"
		>
			{tipo === "eco" ? (
				[0, 1, 2, 3].map((k) => (
					<rect
						key={k}
						className={css.eco}
						x={20 + k * 20}
						y={10 + k * 12}
						width={9}
						height={ALTO - 20 - k * 24}
						opacity={0.85 - k * 0.2}
					/>
				))
			) : (
				<>
					<polygon className={css.sombra} points={sombra} />
					<polyline
						className={css.linea}
						points={p}
						strokeDasharray={discontinua ? "4 3" : undefined}
						vectorEffect="non-scaling-stroke"
					/>
				</>
			)}
		</svg>
	);
}

/** Bolita para arrastrar: cambia cuánto dura la entrada (izquierda) o la salida (derecha). */
export function Bolita({
	lado,
	x,
	alEmpezar,
	alMover,
	alSoltar,
}: {
	lado: "entrada" | "salida";
	x: number;
	alEmpezar: (e: EventoPuntero) => void;
	alMover: (e: EventoPuntero) => void;
	alSoltar: () => void;
}) {
	return (
		<div
			className={css.asa}
			style={{ left: x }}
			onPointerDown={alEmpezar}
			onPointerMove={alMover}
			onPointerUp={alSoltar}
			onPointerCancel={alSoltar}
			title={
				lado === "entrada"
					? "Arrastra para que entre más poco a poco (Mayús: más fino)"
					: "Arrastra para que salga más poco a poco (Mayús: más fino)"
			}
			role="presentation"
		/>
	);
}
