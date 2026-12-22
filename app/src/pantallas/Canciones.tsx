// Canciones: todas las tuyas. Suéltalas aquí (o en la carpeta «entrada») y se separan y analizan solas.
import { useEffect, useRef, useState } from "react";
import { api } from "../api/cliente";
import type { Cancion } from "../api/tipos";
import { BarraAyuda } from "../componentes/BarraAyuda";
import { Cabecera } from "../componentes/Cabecera";
import { Barra, COLORES_CANCION, duracionTexto, Ventana } from "../componentes/comunes";
import { avisar, avisarError } from "../estado/avisos";
import { useBiblioteca } from "../estado/biblioteca";
import { montarYo, queLoHagaDenobo, tocarEnDirecto, useHaciendo } from "../estado/mezclar";
import { usePartes } from "../estado/partes";
import { subirCanciones, useSoltar } from "../estado/subir";
import { useVentanaAjustes } from "../estado/ventanaAjustes";
import { corto, limpiarNombre } from "../proyecto/modelo";
import { VentanaRitmo } from "./biblioteca/VentanaRitmo";
import css from "./Canciones.module.css";

const ESTADO: Record<Cancion["estado"], string> = {
	en_cola: "En cola",
	preparando: "Preparando",
	separando: "Separando",
	analizando: "Analizando",
	lista: "Lista",
	error: "Falló",
};

export function Canciones() {
	const { canciones, cargada } = useBiblioteca();
	const [elegidas, setElegidas] = useState<string[]>([]);
	const [busqueda, setBusqueda] = useState("");
	const [subiendo, setSubiendo] = useState(0);
	const faltaMotor = usePartes((s) => !!s.partes && !s.partes.lista);
	const abrirAjustes = useVentanaAjustes((s) => s.abrir);
	const [disco, setDisco] = useState<{ libre: number; poco: boolean; espera: string } | null>(null);
	const [renombrar, setRenombrar] = useState<Cancion | null>(null);
	const [quitar, setQuitar] = useState<Cancion | null>(null);
	const [ritmo, setRitmo] = useState<string | null>(null);
	const [creando, setCreando] = useState(false);
	const haciendo = useHaciendo((s) => s.pareja);
	const archivo = useRef<HTMLInputElement>(null);

	useEffect(() => {
		api
			.estado()
			.then((e) =>
				setDisco({
					libre: e.disco_libre_gb,
					poco: e.poco_disco,
					espera: e.gpu ? "un par de minutos" : "varios minutos",
				}),
			)
			.catch(() => {});
	}, []);

	// Si una canción elegida desaparece, se quita de la elección
	useEffect(() => {
		setElegidas((e) => e.filter((id) => canciones.some((c) => c.id === id && c.estado === "lista")));
	}, [canciones]);

	const q = busqueda.trim().toLowerCase();
	const visibles = canciones.filter((c) => !q || c.nombre.toLowerCase().includes(q));

	function subir(lista: FileList) {
		const n = lista.length;
		setSubiendo((x) => x + n);
		subirCanciones(lista).finally(() => setSubiendo((x) => x - n));
	}
	const { encima, zona } = useSoltar(subir);

	function alternar(id: string) {
		setElegidas((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id]));
	}

	async function empezar(como: () => Promise<void>) {
		setCreando(true);
		try {
			await como();
		} catch (e) {
			avisarError(e);
		} finally {
			setCreando(false);
		}
	}

	const nombres = elegidas.map((id) => corto(canciones.find((c) => c.id === id)?.nombre ?? ""));
	const textoElegidas =
		nombres.length === 0
			? "Elige dos canciones para empezar un mashup. La primera que elijas será la base."
			: nombres.length === 1
				? `Has elegido ${nombres[0]}. Elige al menos otra.`
				: `Base: ${nombres[0]}. Encima: ${nombres.slice(1).join(", ")}.`;

	return (
		<div className={css.pagina} {...zona}>
			<Cabecera titulo="Canciones">
				<div className={css.buscar}>
					<label htmlFor="buscar" className="oculto">
						Buscar canción
					</label>
					<svg
						width="16"
						height="16"
						viewBox="0 0 16 16"
						fill="none"
						stroke="var(--mu)"
						strokeWidth="1.8"
						strokeLinecap="round"
						aria-hidden="true"
					>
						<circle cx="7" cy="7" r="5" />
						<path d="M11 11l3.5 3.5" />
					</svg>
					<input
						id="buscar"
						type="search"
						placeholder="Buscar canción"
						value={busqueda}
						onChange={(e) => setBusqueda(e.target.value)}
					/>
				</div>
				{disco?.poco && (
					<span className="peligro" title="Cada canción separada ocupa unos 100 MB">
						Queda poco espacio en el disco: {disco.libre.toLocaleString("es-ES")} GB
					</span>
				)}
			</Cabecera>

			<div className="rodillo">
				<main className={css.main}>
					{faltaMotor && (
						<div className={css.aviso} role="status">
							Puedes añadir canciones ya, pero para prepararlas falta una descarga.{" "}
							<button type="button" className={css.enlace} onClick={() => abrirAjustes("descargas")}>
								Ver la descarga
							</button>
						</div>
					)}
					<section aria-label="Tus canciones" className={css.seccion}>
						<div className={css.cabeceraSeccion}>
							<h2>Tus canciones</h2>
							<span className="suave">{canciones.length === 1 ? "1 canción" : `${canciones.length} canciones`}</span>
						</div>
						<div className={`${css.soltar} ${encima ? css.encima : ""}`}>
							<svg
								width="28"
								height="28"
								viewBox="0 0 40 40"
								fill="none"
								stroke="var(--acento)"
								strokeWidth="2.4"
								strokeLinecap="round"
								strokeLinejoin="round"
								aria-hidden="true"
							>
								<path d="M20 26V8M13 15l7-7 7 7M8 26v6h24v-6" />
							</svg>
							<div style={{ flex: "1 1 240px" }}>
								<div style={{ fontWeight: 600 }}>{subiendo > 0 ? "Subiendo…" : "Suelta aquí canciones nuevas"}</div>
								<div className="suave" style={{ fontSize: ".9em" }}>
									MP3, WAV, FLAC o M4A. También puedes meterlas en la carpeta{" "}
									<button type="button" className={css.enlace} onClick={() => api.abrirEntrada().catch(avisarError)}>
										«entrada»
									</button>{" "}
									y aparecen solas. Cada una tarda {disco?.espera ?? "unos minutos"} en prepararse.
								</div>
							</div>
							<input
								ref={archivo}
								type="file"
								accept="audio/*,.flac,.m4a"
								multiple
								hidden
								onChange={(e) => e.target.files && subir(e.target.files)}
							/>
							<button type="button" className="boton" onClick={() => archivo.current?.click()}>
								Elegir archivos
							</button>
						</div>

						{cargada && canciones.length === 0 && (
							<p className="suave">
								Todavía no hay canciones. Suelta una arriba y en {disco?.espera ?? "unos minutos"} la tendrás separada
								en voz, batería, bajo y melodía.
							</p>
						)}
						<div className={css.rejilla}>
							{visibles.map((c, i) => (
								<Tarjeta
									key={c.id}
									c={c}
									color={COLORES_CANCION[i % COLORES_CANCION.length]!}
									elegida={elegidas.indexOf(c.id)}
									alElegir={() => alternar(c.id)}
									alRenombrar={() => setRenombrar(c)}
									alQuitar={() => setQuitar(c)}
									alRitmo={() => setRitmo(c.id)}
								/>
							))}
						</div>
					</section>
				</main>
			</div>

			<div className={css.abajo}>
				<div className={css.pie}>
					<span className="suave" style={{ flex: "1 1 260px" }}>
						{textoElegidas}
					</span>
					<button
						type="button"
						className="boton"
						disabled={elegidas.length < 1}
						onClick={() => tocarEnDirecto(...elegidas)}
						title="Directo: las cargas en los dos platos y tocas con el teclado"
					>
						Tocar en directo
					</button>
					<button
						type="button"
						className="boton"
						disabled={elegidas.length !== 2 || creando || !!haciendo}
						onClick={() => empezar(() => queLoHagaDenobo([elegidas[0]!, elegidas[1]!]))}
						title={
							elegidas.length > 2
								? "Simple: de momento, con dos canciones"
								: "Simple: Denobo monta el mashup entero y tú lo cambias si quieres"
						}
					>
						{creando ? "Montándolo…" : "Que lo haga Denobo"}
					</button>
					<button
						type="button"
						className="primario"
						disabled={elegidas.length < 2 || creando}
						onClick={() => empezar(() => montarYo(elegidas))}
						title="Montaje: colocas tú cada trozo"
					>
						Montarlo yo
					</button>
				</div>
				<BarraAyuda porDefecto="Pasa el ratón por encima de cualquier cosa y aquí verás para qué sirve." />
			</div>

			<VentanaRitmo cancion={canciones.find((c) => c.id === ritmo) ?? null} alCerrar={() => setRitmo(null)} />
			<VentanaRenombrar cancion={renombrar} alCerrar={() => setRenombrar(null)} />
			<Ventana abierta={!!quitar} alCerrar={() => setQuitar(null)} titulo="¿Quitar esta canción?">
				<p style={{ margin: 0 }}>
					«{limpiarNombre(quitar?.nombre ?? "")}» saldrá de la biblioteca. No se borra: se guarda en la papelera de la
					biblioteca, por si acaso.
				</p>
				<div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
					<button type="button" className="boton" onClick={() => setQuitar(null)}>
						Cancelar
					</button>
					<button
						type="button"
						className="primario"
						onClick={() => {
							const c = quitar!;
							setQuitar(null);
							api
								.quitar(c.id)
								.then(() => avisar(`«${corto(c.nombre)}» está en la papelera de la biblioteca`), avisarError);
						}}
					>
						Quitar
					</button>
				</div>
			</Ventana>
		</div>
	);
}

function Tarjeta({
	c,
	color,
	elegida,
	alElegir,
	alRenombrar,
	alQuitar,
	alRitmo,
}: {
	c: Cancion;
	color: string;
	elegida: number;
	alElegir: () => void;
	alRenombrar: () => void;
	alQuitar: () => void;
	alRitmo: () => void;
}) {
	const lista = c.estado === "lista";
	const trabajando = ["preparando", "separando", "analizando"].includes(c.estado);
	const [menu, setMenu] = useState(false);
	const datos = lista
		? [c.tempo ? `Velocidad ${Math.round(c.tempo)}` : null, c.tono, duracionTexto(c.duracion)]
				.filter(Boolean)
				.join(" · ")
		: c.mensaje;
	const colorEstado = lista
		? "var(--bien)"
		: c.estado === "error"
			? "var(--peligro)"
			: trabajando
				? "var(--acento)"
				: "var(--mu)";
	return (
		<article className={css.tarjeta} data-elegida={elegida >= 0} data-estado={c.estado}>
			<div style={{ height: 4, background: color }} />
			<div className={css.cuerpo}>
				<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
					<strong className={css.nombre} title={c.nombre}>
						{limpiarNombre(c.nombre)}
					</strong>
					<span className="etq" style={{ color: colorEstado, borderColor: colorEstado }}>
						{ESTADO[c.estado]}
					</span>
					<div style={{ position: "relative" }}>
						<button
							type="button"
							className={css.puntos}
							aria-label={`Más opciones de ${c.nombre}`}
							aria-expanded={menu}
							onClick={() => setMenu(!menu)}
						>
							<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
								<circle cx="3" cy="8" r="1.5" />
								<circle cx="8" cy="8" r="1.5" />
								<circle cx="13" cy="8" r="1.5" />
							</svg>
						</button>
						{menu && (
							<div className={css.menu} onMouseLeave={() => setMenu(false)}>
								<button
									type="button"
									onClick={() => {
										setMenu(false);
										alRenombrar();
									}}
								>
									Cambiar el nombre
								</button>
								{lista && (
									<button
										type="button"
										onClick={() => {
											setMenu(false);
											alRitmo();
										}}
									>
										Arreglar el ritmo…
									</button>
								)}
								{lista && (
									<button
										type="button"
										onClick={() => {
											setMenu(false);
											api.reanalizar(c.id).catch(avisarError);
										}}
									>
										Volver a analizar
									</button>
								)}
								<button
									type="button"
									onClick={() => {
										setMenu(false);
										alQuitar();
									}}
								>
									Quitar de la biblioteca
								</button>
							</div>
						)}
					</div>
				</div>
				<div className="suave" style={{ fontSize: ".9em", minHeight: "1.4em" }}>
					{datos}
				</div>
				{trabajando && <Barra valor={c.progreso} etiqueta={`Preparando ${c.nombre}`} />}
				<div style={{ display: "flex", flexWrap: "wrap", gap: 6, opacity: lista ? 1 : 0.4 }}>
					{["Voz", "Batería", "Bajo", "Melodía"].map((p) => (
						<span key={p} className={css.pieza}>
							{p}
						</span>
					))}
				</div>
				<div style={{ display: "flex", gap: 8, marginTop: "auto" }}>
					{lista && <Escuchar c={c} />}
					{lista && (
						<button type="button" className="chip" aria-pressed={elegida >= 0} onClick={alElegir} style={{ flex: 1 }}>
							{elegida === 0 ? "Elegida · base" : elegida > 0 ? "Elegida" : "Elegir"}
						</button>
					)}
					{c.estado === "error" && (
						<button type="button" className="boton" onClick={() => api.reintentar(c.id).catch(avisarError)}>
							Reintentar
						</button>
					)}
				</div>
			</div>
		</article>
	);
}

let sonandoAhora: HTMLAudioElement | null = null;

/** Escuchar la canción original desde el estribillo. */
function Escuchar({ c }: { c: Cancion }) {
	const [sonando, setSonando] = useState(false);
	const audio = useRef<HTMLAudioElement | null>(null);
	useEffect(
		() => () => {
			audio.current?.pause();
			if (sonandoAhora === audio.current) sonandoAhora = null;
		},
		[],
	);
	async function alternar() {
		if (sonando) {
			audio.current?.pause();
			return;
		}
		sonandoAhora?.pause();
		const a = audio.current ?? new Audio(api.urlOriginal(c.id));
		audio.current = a;
		sonandoAhora = a;
		a.onpause = () => setSonando(false);
		a.onplay = () => setSonando(true);
		try {
			const analisis = await useBiblioteca.getState().pedirAnalisis(c.id);
			if (a.currentTime < 1) a.currentTime = analisis.partes.find((p) => p.tipo === "estribillo")?.desde ?? 0;
		} catch {}
		// Mientras llegaba el análisis se ha pedido otra canción o se ha salido de aquí
		if (sonandoAhora !== a) return;
		a.play().catch(avisarError);
	}
	return (
		<button
			type="button"
			className="chip"
			aria-pressed={sonando}
			onClick={alternar}
			aria-label={sonando ? `Parar ${c.nombre}` : `Escuchar ${c.nombre}`}
		>
			{sonando ? "Parar" : "Escuchar"}
		</button>
	);
}

function VentanaRenombrar({ cancion, alCerrar }: { cancion: Cancion | null; alCerrar: () => void }) {
	const [nombre, setNombre] = useState("");
	useEffect(() => setNombre(cancion?.nombre ?? ""), [cancion]);
	return (
		<Ventana abierta={!!cancion} alCerrar={alCerrar} titulo="Cambiar el nombre">
			<form
				onSubmit={(e) => {
					e.preventDefault();
					if (cancion && nombre.trim()) api.renombrar(cancion.id, nombre.trim()).catch(avisarError);
					alCerrar();
				}}
				style={{ display: "flex", flexDirection: "column", gap: 12 }}
			>
				<input
					className={css.campo}
					value={nombre}
					onChange={(e) => setNombre(e.target.value)}
					aria-label="Nombre de la canción"
				/>
				<div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
					<button type="button" className="boton" onClick={alCerrar}>
						Cancelar
					</button>
					<button type="submit" className="primario">
						Guardar
					</button>
				</div>
			</form>
		</Ventana>
	);
}
