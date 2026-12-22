// Tijeras: la raya donde se cortaría el trozo y un menú pequeño para cortar o quitar un lado.
import { useState } from "react";
import css from "./Corte.module.css";

export type Accion = "cortar" | "izquierda" | "derecha";

const ANCHO_MENU = 214;

export function Corte({
	x,
	ancho,
	compas,
	alFijar,
	alElegir,
}: {
	/** Dónde está la raya, en píxeles desde el principio del trozo */
	x: number;
	/** Ancho del trozo, para que el menú no se salga */
	ancho: number;
	compas: number;
	alFijar: (fijo: boolean) => void;
	alElegir: (accion: Accion) => void;
}) {
	const [previa, setPrevia] = useState<Accion | null>(null);
	const izquierda = Math.min(Math.max(2, x - ANCHO_MENU / 2), Math.max(2, ancho - ANCHO_MENU - 2));
	const boton = (accion: Accion, texto: string, icono: React.ReactNode, corto: string) => (
		<button
			type="button"
			className={css.boton}
			data-accion={accion}
			onPointerDown={(e) => e.stopPropagation()}
			onPointerEnter={() => setPrevia(accion)}
			onPointerLeave={() => setPrevia(null)}
			onClick={(e) => {
				e.stopPropagation();
				alElegir(accion);
			}}
			aria-label={texto}
			title={texto}
		>
			{accion === "derecha" ? (
				<>
					<span>{corto}</span>
					{icono}
				</>
			) : (
				<>
					{icono}
					<span>{corto}</span>
				</>
			)}
		</button>
	);
	return (
		<>
			{previa === "izquierda" && <div className={css.quitar} style={{ left: 0, width: x }} />}
			{previa === "derecha" && <div className={css.quitar} style={{ left: x, right: 0 }} />}
			<div className={css.raya} style={{ left: x }} data-previa={previa ?? undefined} />
			<div
				className={css.menu}
				style={{ left: izquierda, width: ANCHO_MENU }}
				onPointerEnter={() => alFijar(true)}
				onPointerLeave={() => {
					setPrevia(null);
					alFijar(false);
				}}
				role="toolbar"
				aria-label={`Cortar en el compás ${compas}`}
			>
				{boton(
					"izquierda",
					`Quitar lo de la izquierda (antes del compás ${compas})`,
					<svg viewBox="0 0 16 16" aria-hidden="true">
						<path d="M7 4 3 8l4 4M3 8h7" />
						<path d="M12 3v10" />
					</svg>,
					"Quitar",
				)}
				{boton(
					"cortar",
					`Cortar aquí, en el compás ${compas}`,
					<svg viewBox="0 0 16 16" aria-hidden="true">
						<circle cx="4" cy="12" r="2" />
						<circle cx="12" cy="12" r="2" />
						<path d="M5.4 10.6 12 2M10.6 10.6 4 2" />
					</svg>,
					"Cortar",
				)}
				{boton(
					"derecha",
					`Quitar lo de la derecha (desde el compás ${compas})`,
					<svg viewBox="0 0 16 16" aria-hidden="true">
						<path d="m9 4 4 4-4 4M13 8H6" />
						<path d="M4 3v10" />
					</svg>,
					"Quitar",
				)}
			</div>
		</>
	);
}
