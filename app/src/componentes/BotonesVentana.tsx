// Minimizar, maximizar y cerrar, dibujados por el estudio (solo en la aplicación de Windows).
// Van por encima de todo, también de las ventanas del estudio: Denobo siempre se puede minimizar o cerrar.
import { createPortal } from "react-dom";
import { enApp, pedir, useVentana } from "../ventana";
import css from "./BotonesVentana.module.css";

export function BotonesVentana() {
	const maximizada = useVentana((s) => s.maximizada);
	const activa = useVentana((s) => s.activa);
	if (!enApp) return null;
	return createPortal(
		<>
			{!maximizada && (
				// Los otros tres bordes para cambiar el tamaño los pone Windows; el de arriba queda dentro de la pantalla
				<div
					className={css.bordeArriba}
					aria-hidden="true"
					onPointerDown={(e) => e.button === 0 && pedir("borde-arriba")}
				/>
			)}
			{/* El atributo evita que React Aria los apague mientras hay una ventana del estudio abierta */}
			<div className={css.botones} data-react-aria-top-layer="true" data-inactiva={!activa || undefined}>
				<button type="button" aria-label="Minimizar" tabIndex={-1} onClick={() => pedir("minimizar")}>
					<svg viewBox="0 0 12 12" aria-hidden="true">
						<path d="M2 6.5h8" />
					</svg>
				</button>
				<button
					type="button"
					aria-label={maximizada ? "Hacer más pequeña la ventana" : "Maximizar"}
					tabIndex={-1}
					onClick={() => pedir("maximizar")}
				>
					<svg viewBox="0 0 12 12" aria-hidden="true">
						{maximizada ? <path d="M2 4.5h5.5V10H2zM4.5 4.5V2H10v5.5H7.5" /> : <path d="M2 2h8v8H2z" />}
					</svg>
				</button>
				<button type="button" aria-label="Cerrar" tabIndex={-1} className={css.cerrar} onClick={() => pedir("cerrar")}>
					<svg viewBox="0 0 12 12" aria-hidden="true">
						<path d="M2 2l8 8M10 2l-8 8" />
					</svg>
				</button>
			</div>
		</>,
		document.body,
	);
}
