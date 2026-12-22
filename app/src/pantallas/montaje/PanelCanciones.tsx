// Izquierda: las canciones del mashup, una pestaña por canción, con sus partes para arrastrar a la línea de tiempo.
import { useState } from "react";
import { PIEZAS, type Pieza } from "../../api/tipos";
import { duracionTexto, NOMBRE_PIEZA, Ventana } from "../../componentes/comunes";
import { useAjustes } from "../../estado/ajustes";
import { useBiblioteca } from "../../estado/biblioteca";
import { useProyecto } from "../../estado/proyecto";
import { pasoDeCompas } from "../../musica/rejilla";
import { numero } from "../../musica/velocidad";
import { asegurarPista, colocarParte, corto } from "../../proyecto/modelo";
import { arrastre, imantar, TIPO_PARTE, useMontaje } from "./contexto";
import css from "./Montaje.module.css";

export function PanelCanciones() {
	const proyecto = useProyecto((s) => s.proyecto)!;
	const { nombres, colores } = useMontaje();
	const [anadir, setAnadir] = useState(false);
	// Por defecto, la primera canción que no es la base: es de la que sueles coger trozos
	const [elegida, setElegida] = useState<string>(
		() => proyecto.canciones.find((c) => c !== proyecto.base) ?? proyecto.base,
	);
	const activa = proyecto.canciones.includes(elegida) ? elegida : proyecto.base;

	return (
		<aside aria-label="Canciones del mashup" className={css.izquierda}>
			<div role="tablist" aria-label="Canciones" className={css.pestanas}>
				{proyecto.canciones.map((c) => (
					<button
						key={c}
						type="button"
						role="tab"
						aria-selected={c === activa}
						className={css.pestana}
						onClick={() => setElegida(c)}
						title={nombres[c]}
					>
						<span className={css.punto} style={{ background: colores[c] }} aria-hidden="true" />
						<span className={css.recortar}>{nombres[c]}</span>
					</button>
				))}
				<button
					type="button"
					className={css.pestanaMas}
					onClick={() => setAnadir(true)}
					aria-label="Añadir otra canción"
					title="Añadir otra canción"
				>
					+
				</button>
			</div>
			<TarjetaCancion key={activa} cancion={activa} />
			<VentanaAnadir
				abierta={anadir}
				alCerrar={() => setAnadir(false)}
				alAnadir={(id) => {
					setElegida(id);
					setAnadir(false);
				}}
			/>
		</aside>
	);
}

function TarjetaCancion({ cancion }: { cancion: string }) {
	const proyecto = useProyecto((s) => s.proyecto)!;
	const { analisis, nombres, colores, cabezal, frases } = useMontaje();
	const iman = useAjustes((s) => s.iman);
	const esBase = cancion === proyecto.base;
	const [piezas, setPiezas] = useState<Pieza[]>(esBase ? [...PIEZAS] : ["voz"]);
	const a = analisis[cancion];

	function poner(p: { desde_compas: number; hasta_compas: number; nombre: string }) {
		if (!a || piezas.length === 0) return;
		const inicio = imantar(cabezal(), frases, iman);
		const paso = pasoDeCompas(a.tempo, proyecto.tempo);
		let ids: string[] = [];
		useProyecto.getState().cambiar(`Poner ${p.nombre}`, (d) => {
			ids = colocarParte(d, {
				cancion,
				piezas,
				desdeCompas: p.desde_compas,
				hastaCompas: p.hasta_compas,
				inicio,
				paso,
				nombre: p.nombre,
				entrada: useAjustes.getState().entradaNueva,
			});
		});
		if (ids[0]) useProyecto.getState().seleccionar(ids[0]);
	}

	return (
		<section className={css.tarjetaCancion} role="tabpanel" aria-label={nombres[cancion]}>
			<div className={css.datosCancion}>
				<div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
					<strong className={css.recortar} title={nombres[cancion]}>
						{nombres[cancion]}
					</strong>
					{esBase && (
						<span className="etq" title="La base marca la velocidad y las partes de la línea de tiempo">
							Base
						</span>
					)}
				</div>
				<span className="suave" style={{ fontSize: ".85em" }}>
					{a
						? [`Velocidad normal ${numero(Math.round(a.tempo * 2) / 2)}`, a.tono?.nombre].filter(Boolean).join(" · ")
						: "Cargando…"}
				</span>
			</div>

			<div>
				<div className="suave" style={{ fontSize: ".8em", marginBottom: 6 }}>
					Qué coges de esta canción
				</div>
				<div className={css.piezas} role="group" aria-label="Piezas">
					{PIEZAS.map((p) => (
						<button
							key={p}
							type="button"
							className="mini"
							aria-pressed={piezas.includes(p)}
							onClick={() =>
								setPiezas((x) =>
									x.includes(p) ? x.filter((y) => y !== p) : PIEZAS.filter((y) => y === p || x.includes(y)),
								)
							}
						>
							{NOMBRE_PIEZA[p]}
						</button>
					))}
				</div>
			</div>

			<div className={css.listaPartes}>
				<div className="suave" style={{ fontSize: ".8em" }}>
					{piezas.length === 0
						? "Elige al menos una pieza."
						: "Arrastra una parte a la línea de tiempo, o haz clic y se pone donde está la raya."}
				</div>
				{a?.partes.map((p) => (
					<button
						key={p.desde_compas}
						type="button"
						className={css.parteChip}
						data-tipo={p.tipo}
						title={`${p.nombre}: dura ${duracionTexto(p.hasta - p.desde)} en la canción original`}
						draggable={piezas.length > 0}
						disabled={piezas.length === 0}
						style={{ ["--color" as string]: colores[cancion] }}
						onDragStart={(e) => {
							arrastre.parte = { cancion, desdeCompas: p.desde_compas, hastaCompas: p.hasta_compas, nombre: p.nombre };
							arrastre.piezas = piezas;
							e.dataTransfer.setData(TIPO_PARTE, p.nombre);
							e.dataTransfer.effectAllowed = "copy";
						}}
						onDragEnd={() => {
							arrastre.parte = null;
						}}
						onClick={() => poner(p)}
					>
						<svg width="10" height="14" viewBox="0 0 12 14" fill="var(--mu)" aria-hidden="true">
							<circle cx="3" cy="3" r="1.3" />
							<circle cx="9" cy="3" r="1.3" />
							<circle cx="3" cy="7" r="1.3" />
							<circle cx="9" cy="7" r="1.3" />
							<circle cx="3" cy="11" r="1.3" />
							<circle cx="9" cy="11" r="1.3" />
						</svg>
						<span className={css.recortar} style={{ flex: 1 }}>
							{p.nombre}
						</span>
						<span className="suave numeros" style={{ fontSize: ".85em" }}>
							{duracionTexto(p.hasta - p.desde)}
						</span>
					</button>
				))}
			</div>
		</section>
	);
}

function VentanaAnadir({
	abierta,
	alCerrar,
	alAnadir,
}: {
	abierta: boolean;
	alCerrar: () => void;
	alAnadir: (id: string) => void;
}) {
	const proyecto = useProyecto((s) => s.proyecto)!;
	const canciones = useBiblioteca((s) => s.canciones).filter(
		(c) => c.estado === "lista" && !proyecto.canciones.includes(c.id),
	);
	return (
		<Ventana abierta={abierta} alCerrar={alCerrar} titulo="Añadir otra canción">
			{canciones.length === 0 ? (
				<p className="suave" style={{ margin: 0 }}>
					No hay más canciones listas. Añádelas en la biblioteca.
				</p>
			) : (
				<div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 360, overflow: "auto" }}>
					{canciones.map((c) => (
						<button
							key={c.id}
							type="button"
							className="chip"
							style={{ justifyContent: "space-between" }}
							onClick={() => {
								useProyecto.getState().cambiar(`Añadir ${corto(c.nombre)}`, (d) => {
									asegurarPista(d, c.id, "voz");
								});
								useBiblioteca.getState().pedirAnalisis(c.id);
								alAnadir(c.id);
							}}
						>
							<span>{corto(c.nombre)}</span>
							<span className="suave">{c.tempo ? `velocidad ${Math.round(c.tempo)}` : ""}</span>
						</button>
					))}
				</div>
			)}
		</Ventana>
	);
}
