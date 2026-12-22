// Deshacer, rehacer y la lista de cambios, en un solo sitio de la barra.
import { Desplegable, Tecla } from "../../componentes/comunes";
import { useProyecto } from "../../estado/proyecto";
import css from "./Montaje.module.css";

export function Deshacer() {
	const historia = useProyecto((s) => s.historia);
	const futuro = useProyecto((s) => s.futuro);
	const ultimo = historia.at(-1)?.nombre;
	return (
		<div className={css.grupoBotones} role="group" aria-label="Deshacer y rehacer">
			<button
				type="button"
				className="mini"
				onClick={() => useProyecto.getState().deshacer()}
				disabled={historia.length === 0}
				title={ultimo ? `Deshacer: ${ultimo} (Ctrl Z)` : "No hay nada que deshacer"}
			>
				<IconoFlecha /> <span className="etq1">Deshacer</span>
			</button>
			<button
				type="button"
				className="mini"
				onClick={() => useProyecto.getState().rehacer()}
				disabled={futuro.length === 0}
				title={futuro[0] ? `Rehacer: ${futuro[0].nombre} (Ctrl Y)` : "No hay nada que rehacer"}
				aria-label="Rehacer"
			>
				<IconoFlecha rehacer />
			</button>
			<Desplegable
				clase="mini"
				etiqueta="Lista de cambios"
				titulo="Cambios de esta sesión"
				ancho={320}
				boton={<span aria-hidden="true">▾</span>}
			>
				<ListaCambios />
			</Desplegable>
		</div>
	);
}

function ListaCambios() {
	const historia = useProyecto((s) => s.historia);
	const futuro = useProyecto((s) => s.futuro);
	if (historia.length === 0 && futuro.length === 0)
		return (
			<p className="suave" style={{ margin: 0 }}>
				Aún no has cambiado nada desde que abriste el proyecto.
			</p>
		);
	return (
		<>
			<p className="suave" style={{ margin: 0, fontSize: ".85em" }}>
				Haz clic en un cambio para volver a como estaba justo después. Lo tachado se puede rehacer. También:{" "}
				<Tecla>Ctrl Z</Tecla> y <Tecla>Ctrl Y</Tecla>.
			</p>
			<ol className={css.historial}>
				<li>
					<button type="button" onClick={() => useProyecto.getState().irAPaso(-1)} disabled={historia.length === 0}>
						Al abrir el proyecto
					</button>
				</li>
				{historia.map((p, i) => (
					<li key={`${p.cuando}-${i}`}>
						<button
							type="button"
							aria-current={i === historia.length - 1 ? "step" : undefined}
							onClick={() => useProyecto.getState().irAPaso(i)}
						>
							{p.nombre}
						</button>
					</li>
				))}
				{futuro.map((p, i) => (
					<li key={`f${p.cuando}-${i}`} className={css.deshecho}>
						<button
							type="button"
							onClick={() => {
								for (let k = 0; k <= i; k++) useProyecto.getState().rehacer();
							}}
						>
							{p.nombre}
						</button>
					</li>
				))}
			</ol>
		</>
	);
}

function IconoFlecha({ rehacer = false }: { rehacer?: boolean }) {
	return (
		<svg
			width="15"
			height="15"
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className={rehacer ? "ico-rehacer" : "ico-deshacer"}
		>
			<path d="M5 3L2 6l3 3M2 6h7a4.5 4.5 0 0 1 0 9H6" transform={rehacer ? "matrix(-1 0 0 1 16 0)" : undefined} />
		</svg>
	);
}
