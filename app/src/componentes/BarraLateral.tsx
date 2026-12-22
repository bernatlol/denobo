// El menú de la izquierda: siempre a la vista. En los modos de mezclar se queda en iconos para dejar sitio.
import type { ReactNode } from "react";
import { useBiblioteca } from "../estado/biblioteca";
import { esModo, type Pantalla, useNavegacion } from "../estado/navegacion";
import { useVentanaAjustes } from "../estado/ventanaAjustes";
import css from "./BarraLateral.module.css";
import { Logo } from "./Logo";

const SITIOS: { id: Pantalla; texto: string; ayuda: string; icono: ReactNode }[] = [
	{
		id: "inicio",
		texto: "Inicio",
		ayuda: "Inicio: seguir donde lo dejaste y parejas que encajan",
		icono: <IcoInicio />,
	},
	{ id: "canciones", texto: "Canciones", ayuda: "Canciones: añadir, escuchar y elegir", icono: <IcoCanciones /> },
	{ id: "montaje", texto: "Montaje", ayuda: "Montaje: el mashup que tienes abierto", icono: <IcoMontaje /> },
	{
		id: "exportados",
		texto: "Exportados",
		ayuda: "Exportados: tus canciones y vídeos terminados",
		icono: <IcoExportados />,
	},
];

export function BarraLateral() {
	const pantalla = useNavegacion((s) => s.pantalla);
	const ir = useNavegacion((s) => s.ir);
	const abrirAjustes = useVentanaAjustes((s) => s.abrir);
	const ajustes = useVentanaAjustes((s) => s.abierta);
	const preparando = useBiblioteca(
		(s) => s.canciones.filter((c) => c.estado !== "lista" && c.estado !== "error").length,
	);
	const encogida = esModo(pantalla);
	const actual = (id: Pantalla) => id === pantalla || (id === "montaje" && encogida);
	return (
		<aside className={css.barra} data-encogida={encogida}>
			<div className={`${css.marca} logo-ola`} role="img" aria-label="Denobo Studio">
				<Logo />
				<span className={css.nombre}>
					{[..."Denobo"].map((l, i) => (
						<span key={i} aria-hidden="true" style={{ ["--i" as string]: i }}>
							{l}
						</span>
					))}
				</span>
			</div>
			<nav aria-label="Menú" className={css.menu}>
				{SITIOS.map((s) => (
					<button
						key={s.id}
						type="button"
						className={css.sitio}
						aria-current={actual(s.id) ? "page" : undefined}
						onClick={() => ir(s.id)}
						title={encogida ? s.texto : undefined}
						data-ayuda={s.ayuda}
					>
						{s.icono}
						<span className={css.texto}>{s.texto}</span>
						{s.id === "canciones" && preparando > 0 && (
							<span className={css.numero} title={`Preparando ${preparando}`}>
								{preparando}
							</span>
						)}
					</button>
				))}
			</nav>
			<button
				type="button"
				className={css.sitio}
				onClick={() => abrirAjustes()}
				aria-haspopup="dialog"
				aria-expanded={ajustes}
				title={encogida ? "Ajustes" : undefined}
				data-ayuda="Ajustes: colores, letra, sonido, descargas y espacio"
			>
				<IcoAjustes />
				<span className={css.texto}>Ajustes</span>
			</button>
		</aside>
	);
}

const ico = {
	width: 18,
	height: 18,
	viewBox: "0 0 18 18",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: 1.7,
	strokeLinecap: "round" as const,
	strokeLinejoin: "round" as const,
};
function IcoInicio() {
	return (
		<svg aria-hidden="true" {...ico}>
			<path d="M2.5 8.5L9 3l6.5 5.5M4.5 7.5V15h9V7.5" />
		</svg>
	);
}
function IcoCanciones() {
	return (
		<svg aria-hidden="true" {...ico}>
			<path d="M7 13.5V4l8-1.5v9.5" />
			<circle cx="5" cy="13.5" r="2" />
			<circle cx="13" cy="12" r="2" />
		</svg>
	);
}
function IcoMontaje() {
	return (
		<svg aria-hidden="true" {...ico} strokeWidth={2.4}>
			<path d="M3 4.5h7M7 9h8.5M4 13.5h6" />
		</svg>
	);
}
function IcoExportados() {
	return (
		<svg aria-hidden="true" {...ico}>
			<rect x="2" y="4.5" width="9.5" height="9" rx="1.5" />
			<path d="M11.5 8l4.5-2.5v7L11.5 10" />
		</svg>
	);
}
function IcoAjustes() {
	return (
		<svg aria-hidden="true" {...ico} className={css.engranaje}>
			<g fill="currentColor" stroke="none">
				{[0, 45, 90, 135, 180, 225, 270, 315].map((g) => (
					<rect key={g} x="7.6" y="0.9" width="2.8" height="3.6" rx="0.6" transform={`rotate(${g} 9 9)`} />
				))}
			</g>
			<circle cx="9" cy="9" r="5.2" strokeWidth="2.4" />
			<circle cx="9" cy="9" r="1.7" fill="currentColor" stroke="none" />
		</svg>
	);
}
