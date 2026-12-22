// Montaje: colocar trozos en la línea de tiempo con calma, oírlo y exportarlo.
// Arriba, una fila con el proyecto; debajo, los controles; en medio, las canciones y la línea de tiempo;
// abajo, el trozo elegido con sus sugerencias.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { noExiste } from "../api/cliente";
import type { Analisis, Picos } from "../api/tipos";
import { reproductor } from "../audio/montaje";
import { despertar } from "../audio/motor";
import { BarraAyuda } from "../componentes/BarraAyuda";
import { Cabecera } from "../componentes/Cabecera";
import { COLORES_CANCION, IconoPlay, Tecla, Ventana } from "../componentes/comunes";
import { Medidor, Pulsos } from "../componentes/Medidor";
import { pocoMovimiento, registrarSonando } from "../componentes/oido";
import { useAjustes } from "../estado/ajustes";
import { avisarError } from "../estado/avisos";
import { useBiblioteca } from "../estado/biblioteca";
import { ponerProyectoEnHash, proyectoEnHash, siguienteModo, useNavegacion } from "../estado/navegacion";
import { usePrevia } from "../estado/previa";
import { useProyecto } from "../estado/proyecto";
import { useVentanaAjustes } from "../estado/ventanaAjustes";
import { principiosDeFrase } from "../musica/sugerencias";
import { buscarTrozo, corto, duracionProyecto, grupoDe, limpiarNombre, quitarTrozo } from "../proyecto/modelo";
import { useTeclas } from "../teclado";
import { ContextoMontaje, type DatosMontaje } from "./montaje/contexto";
import { copiarTrozo, duplicarTrozo, pegarEn } from "./montaje/copiarPegar";
import { EstadoGuardado, sacarCopia } from "./montaje/Guardado";
import { Deshacer } from "./montaje/Historial";
import { Linea } from "./montaje/Linea";
import css from "./montaje/Montaje.module.css";
import { PanelCanciones } from "./montaje/PanelCanciones";
import { PanelTrozo } from "./montaje/PanelTrozo";
import { Tono } from "./montaje/Tono";
import { Velocidad } from "./montaje/Velocidad";
import { VentanaExportar } from "./montaje/VentanaExportar";
import { VentanaVideo } from "./montaje/VentanaVideo";

export function Montaje() {
	const proyecto = useProyecto((s) => s.proyecto);
	const id = useProyecto((s) => s.id);
	const [abriendo, setAbriendo] = useState(false);
	const ir = useNavegacion((s) => s.ir);

	// Al recargar la página: abrir el proyecto que dice la dirección
	useEffect(() => {
		const enHash = proyectoEnHash();
		if (!proyecto && enHash && !abriendo) {
			setAbriendo(true);
			useProyecto
				.getState()
				.abrir(enHash)
				.catch((e) => {
					avisarError(e);
					if (noExiste(e)) ponerProyectoEnHash(null);
					ir("inicio");
				})
				.finally(() => setAbriendo(false));
		}
	}, [proyecto, abriendo, ir]);

	if (!proyecto || !id) {
		return (
			<div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
				<Cabecera modo="montaje" />
				<main style={{ padding: 40, display: "flex", flexDirection: "column", gap: 14, alignItems: "flex-start" }}>
					<h1 style={{ margin: 0, fontSize: "1.3em" }}>
						{abriendo ? "Abriendo el proyecto…" : "No hay ningún mashup abierto"}
					</h1>
					{!abriendo && (
						<>
							<p className="suave" style={{ margin: 0 }}>
								Abre uno de tus mashups en Inicio, o elige dos canciones para empezar otro.
							</p>
							<div style={{ display: "flex", gap: 10 }}>
								<button type="button" className="primario" onClick={() => ir("inicio")}>
									Ir a Inicio
								</button>
								<button type="button" className="boton" onClick={() => ir("canciones")}>
									Elegir canciones
								</button>
							</div>
						</>
					)}
				</main>
			</div>
		);
	}
	return <MontajeAbierto key={id} />;
}

function MontajeAbierto() {
	const proyecto = useProyecto((s) => s.proyecto)!;
	const seleccion = useProyecto((s) => s.seleccion);
	const canciones = useBiblioteca((s) => s.canciones);
	const analisisTodos = useBiblioteca((s) => s.analisis);
	const picosTodos = useBiblioteca((s) => s.picos);
	const ir = useNavegacion((s) => s.ir);
	const [sonando, setSonando] = useState(false);
	const [cargando, setCargando] = useState(true);
	const [zoom, setZoom] = useState(() => useAjustes.getState().zoomMontaje);
	useEffect(() => {
		if (useAjustes.getState().zoomMontaje !== zoom) useAjustes.getState().cambiar({ zoomMontaje: zoom });
	}, [zoom]);
	const [exportar, setExportar] = useState(false);
	const [video, setVideo] = useState(false);
	const ajustes = useVentanaAjustes((s) => s.abierta);
	const [renombrar, setRenombrar] = useState(false);
	const [repetir, setRepetir] = useState(false);
	const compasRef = useRef<HTMLSpanElement>(null);
	const totalRef = useRef<HTMLSpanElement>(null);
	const tiempoRef = useRef<HTMLSpanElement>(null);
	const avanceRef = useRef<HTMLDivElement>(null);

	// Análisis y ondas de todas las canciones del mashup
	useEffect(() => {
		for (const c of proyecto.canciones) {
			useBiblioteca.getState().pedirAnalisis(c).catch(avisarError);
			useBiblioteca
				.getState()
				.pedirPicos(c)
				.catch(() => {});
		}
	}, [proyecto.canciones]);
	const analisis = useMemo(() => {
		const r: Record<string, Analisis> = {};
		for (const c of proyecto.canciones) if (analisisTodos[c]) r[c] = analisisTodos[c];
		return r;
	}, [proyecto.canciones, analisisTodos]);
	const picos = useMemo(() => {
		const r: Record<string, Picos> = {};
		for (const c of proyecto.canciones) if (picosTodos[c]) r[c] = picosTodos[c];
		return r;
	}, [proyecto.canciones, picosTodos]);
	const nombres = useMemo(
		() =>
			Object.fromEntries(proyecto.canciones.map((c) => [c, corto(canciones.find((x) => x.id === c)?.nombre ?? "…")])),
		[proyecto.canciones, canciones],
	);
	const colores = useMemo(
		() => Object.fromEntries(proyecto.canciones.map((c, i) => [c, COLORES_CANCION[i % COLORES_CANCION.length]!])),
		[proyecto.canciones],
	);
	const todoCargado = proyecto.canciones.every((c) => analisis[c]);

	// El reproductor sigue al proyecto: cada cambio se oye al momento
	useEffect(
		() =>
			registrarSonando(
				() => reproductor.sonando,
				() => reproductor.pulsoActual(),
			),
		[],
	);
	useEffect(() => {
		reproductor.alCambiar = (si) => {
			setSonando(si);
			if (!si) usePrevia.getState().parar();
		};
		return () => {
			usePrevia.getState().parar();
			reproductor.cerrar();
			reproductor.alCambiar = () => {};
		};
	}, []);
	const enPrueba = usePrevia((s) => s.proyecto);
	useEffect(() => {
		if (!todoCargado) return;
		let vivo = true;
		reproductor
			.actualizar(enPrueba ?? proyecto, analisis)
			.catch(avisarError)
			.finally(() => vivo && setCargando(false));
		return () => {
			vivo = false;
		};
	}, [proyecto, enPrueba, analisis, todoCargado]);

	const cabezal = useCallback(() => reproductor.pulsoActual(), []);
	const suena = useCallback(() => reproductor.sonando, []);
	const pulsoSonando = useCallback(() => (reproductor.sonando ? reproductor.pulsoActual() : null), []);
	const buscar = useCallback((p: number) => reproductor.buscar(Math.max(0, p)), []);
	const imanA = useAjustes((s) => s.imanA);
	const frases = useMemo(
		() => (imanA === "frase" ? principiosDeFrase(proyecto, analisis) : []),
		[proyecto, analisis, imanA],
	);
	const clic = useAjustes((s) => (s.clic ? s.clicVolumen : 0));
	useEffect(() => {
		reproductor.ponerClic(clic);
		return () => reproductor.ponerClic(0);
	}, [clic]);
	const alPausar = useAjustes((s) => s.alPausar);
	useEffect(() => {
		reproductor.volverAlPausar = alPausar === "volver";
	}, [alPausar]);
	const [cortar, setCortar] = useState(false);
	const [volumenes, setVolumenes] = useState(false);
	// Un modo cada vez: con las tijeras puestas un clic corta, y con el volumen pone un punto
	const ponerModo = useCallback((modo: "cortar" | "volumen" | null) => {
		setCortar(modo === "cortar");
		setVolumenes(modo === "volumen");
	}, []);
	const datos: DatosMontaje = useMemo(
		() => ({ analisis, picos, nombres, colores, zoom, cabezal, buscar, frases, cortar, volumenes }),
		[analisis, picos, nombres, colores, zoom, cabezal, buscar, frases, cortar, volumenes],
	);

	// Repetir el trozo elegido: la zona sigue al trozo aunque se mueva o se estire
	const probando = usePrevia((s) => s.quien !== null);
	const zona = useMemo(() => {
		if (!repetir || !seleccion) return null;
		const g = grupoDe(proyecto, seleccion);
		if (!g.length) return null;
		const desde = Math.min(...g.map((x) => x.trozo.inicio));
		const hasta = Math.max(...g.map((x) => x.trozo.inicio + x.trozo.duracion));
		return { desde, hasta };
	}, [repetir, seleccion, proyecto]);
	useEffect(() => {
		if (repetir && !zona) setRepetir(false);
	}, [repetir, zona]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: solo cuando cambia la zona de verdad, no el objeto
	useEffect(() => {
		// Mientras se prueba algo, la zona que se repite es la suya
		if (!probando) reproductor.repetir(zona);
	}, [zona?.desde, zona?.hasta, probando]);

	// Dónde está el cabezal, sin repintar React
	useEffect(() => {
		let id = 0;
		const tempo = proyecto.tempo;
		const total = Math.max(1, Math.ceil(duracionProyecto(proyecto) / 4));
		const pulsos = Math.max(1, duracionProyecto(proyecto));
		let compasAntes = "";
		let avanceAntes = -1;
		const f = () => {
			if (compasRef.current && totalRef.current && tiempoRef.current) {
				const p = reproductor.pulsoActual();
				const s = Math.max(0, (p * 60) / tempo);
				const compas = String(Math.floor(p / 4) + 1);
				if (compas !== compasAntes) {
					// El número nuevo entra rodando desde abajo, como un contador
					if (compasAntes && !pocoMovimiento())
						compasRef.current.animate(
							[
								{ transform: "translateY(45%)", opacity: 0.25 },
								{ transform: "none", opacity: 1 },
							],
							{ duration: 160, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" },
						);
					compasRef.current.textContent = compas;
					compasAntes = compas;
				}
				totalRef.current.textContent = `de ${total}`;
				tiempoRef.current.textContent = `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
				// Línea de avance bajo la barra: solo se toca si se ha movido algo a la vista
				const avance = Math.round(Math.min(1, Math.max(0, p / pulsos)) * 2000) / 2000;
				if (avance !== avanceAntes && avanceRef.current) {
					avanceRef.current.style.transform = `scaleX(${avance})`;
					avanceAntes = avance;
				}
			}
			id = requestAnimationFrame(f);
		};
		id = requestAnimationFrame(f);
		return () => cancelAnimationFrame(id);
	}, [proyecto]);

	async function alternar() {
		if (reproductor.sonando) {
			reproductor.parar();
			return;
		}
		try {
			await despertar();
			await reproductor.tocar();
		} catch (e) {
			avisarError(e);
		}
	}

	const quitarElegido = () => {
		const s = useProyecto.getState();
		if (!s.seleccion || !buscarTrozo(s.proyecto!, s.seleccion)) return;
		const grupo = grupoDe(s.proyecto!, s.seleccion);
		s.cambiar(`Quitar ${grupo[0]?.trozo.nombre ?? "trozo"}`, (d) => {
			for (const g of grupo) quitarTrozo(d, g.trozo.id);
		});
		s.seleccionar(null);
	};

	useTeclas(
		{
			Space: () => alternar(),
			"Ctrl+KeyZ": () => useProyecto.getState().deshacer(),
			"Ctrl+KeyY": () => useProyecto.getState().rehacer(),
			"Ctrl+Shift+KeyZ": () => useProyecto.getState().rehacer(),
			"Ctrl+KeyS": () => void sacarCopia(nombres),
			"Ctrl+KeyC": () => {
				const id = useProyecto.getState().seleccion;
				if (id) copiarTrozo(id);
			},
			"Ctrl+KeyV": () => pegarEn(reproductor.pulsoActual(), analisis),
			"Ctrl+KeyD": () => {
				const id = useProyecto.getState().seleccion;
				if (id) duplicarTrozo(id, analisis);
			},
			KeyR: () => useProyecto.getState().seleccion && setRepetir((r) => !r),
			Delete: quitarElegido,
			Backspace: quitarElegido,
			Home: () => buscar(zona?.desde ?? 0),
			End: () => buscar(duracionProyecto(proyecto)),
			ArrowLeft: { abajo: () => buscar(Math.ceil(reproductor.pulsoActual() / 4) * 4 - 4), repetir: true },
			ArrowRight: { abajo: () => buscar(Math.floor(reproductor.pulsoActual() / 4) * 4 + 4), repetir: true },
			Escape: () => {
				if (cortar || volumenes) ponerModo(null);
				else useProyecto.getState().seleccionar(null);
			},
			KeyC: () => ponerModo(cortar ? null : "cortar"),
			KeyV: () => ponerModo(volumenes ? null : "volumen"),
			Tab: () => ir(siguienteModo("montaje")),
			Equal: () => setZoom((z) => Math.min(40, z * 1.25)),
			Minus: () => setZoom((z) => Math.max(1.5, z / 1.25)),
		},
		!exportar && !video && !ajustes && !renombrar,
	);

	// Ctrl + rueda: zoom
	const zonaRef = useRef<HTMLElement>(null);
	useEffect(() => {
		const el = zonaRef.current;
		if (!el) return;
		const rueda = (e: WheelEvent) => {
			if (!e.ctrlKey) return;
			e.preventDefault();
			setZoom((z) => Math.min(40, Math.max(1.5, z * (e.deltaY < 0 ? 1.15 : 1 / 1.15))));
		};
		el.addEventListener("wheel", rueda, { passive: false });
		return () => el.removeEventListener("wheel", rueda);
	}, []);

	const iman = useAjustes((s) => s.iman);
	const volumen = useAjustes((s) => s.volumen);
	const cambiarAjustes = useAjustes((s) => s.cambiar);

	return (
		<ContextoMontaje.Provider value={datos}>
			<div className={css.pagina}>
				<Cabecera
					modo="montaje"
					titulo={
						<button
							type="button"
							className={css.nombreProyecto}
							onClick={() => setRenombrar(true)}
							title="Cambiar el nombre del mashup"
						>
							<span className={css.textoNombre}>{limpiarNombre(proyecto.nombre)}</span>
							<IconoLapiz />
						</button>
					}
				>
					<EstadoGuardado />
					<button
						type="button"
						className="boton"
						onClick={() => void sacarCopia(nombres)}
						title="Guardar una copia del mashup en un archivo aparte"
					>
						<IconoCopia /> <span className="etq2">Guardar copia</span>
					</button>
					<button
						type="button"
						className="boton"
						onClick={() => setVideo(true)}
						disabled={!todoCargado}
						title="Exportar un vídeo del mashup"
					>
						<IconoVideo /> <span className="etq2">Exportar vídeo</span>
					</button>
					<button
						type="button"
						className="primario"
						onClick={() => setExportar(true)}
						disabled={!todoCargado}
						title="Exportar la canción terminada (MP3 o WAV)"
					>
						<IconoExportar /> <span className="etq3">Exportar canción</span>
					</button>
				</Cabecera>

				<div className={`${css.barra} barra-encoge`} role="toolbar" aria-label="Controles del montaje">
					<button type="button" className={css.escuchar} onClick={alternar} aria-pressed={sonando} disabled={cargando}>
						<span key={String(sonando)} className={css.icoPlay}>
							<IconoPlay sonando={sonando} />
						</span>
						{cargando ? "Cargando…" : sonando ? "Pausa" : "Escuchar"}
						<Tecla>Espacio</Tecla>
					</button>
					<span className={`lcd ${css.posicion}`} aria-live="off" data-ayuda="Dónde está la raya: compás y minuto">
						<span className={css.lcdEtq}>Compás</span>
						<span ref={compasRef} className={css.lcdGrande}>
							1
						</span>
						<span ref={totalRef} className={css.lcdPeq} />
						<span ref={tiempoRef} className={css.lcdTiempo}>
							0:00
						</span>
					</span>
					<Pulsos pulso={pulsoSonando} />
					<span className="sobra-estrecho">
						<Medidor sonando={suena} />
					</span>
					<span className={css.separador} aria-hidden="true" />
					<Velocidad />
					<Tono />
					<label className={css.volumen} title="Volumen general (solo lo que oyes, no cambia la mezcla)">
						<IconoAltavoz />
						<span className="oculto">Volumen general</span>
						<input
							type="range"
							min={0}
							max={100}
							value={Math.round(volumen * 100)}
							style={{ ["--relleno" as string]: `${Math.round(volumen * 100)}%` }}
							onChange={(e) => cambiarAjustes({ volumen: Number(e.target.value) / 100 })}
						/>
					</label>
					<button
						type="button"
						className="mini"
						aria-pressed={repetir}
						disabled={!seleccion}
						onClick={() => setRepetir(!repetir)}
						title={
							seleccion ? "Repite el trozo elegido sin parar, para probarlo a gusto" : "Elige un trozo para repetirlo"
						}
					>
						<IconoRepetir /> <span className="etq1">Repetir trozo</span> <Tecla>R</Tecla>
					</button>
					<button
						type="button"
						className="mini"
						aria-pressed={cortar}
						onClick={() => ponerModo(cortar ? null : "cortar")}
						title={
							cortar
								? "Tijeras puestas: pasa el ratón por un trozo y elige cortar o quitar un lado. Esc para dejarlas"
								: "Tijeras: para cortar trozos o quitarles un lado donde quieras"
						}
					>
						<IconoTijeras /> <span className="etq2">Cortar</span> <Tecla>C</Tecla>
					</button>
					<button
						type="button"
						className="mini"
						aria-pressed={volumenes}
						onClick={() => ponerModo(volumenes ? null : "volumen")}
						title={
							volumenes
								? "Haz clic en un trozo para poner un punto y arrástralo. Clic derecho en un punto lo quita. Esc para salir"
								: "Puntos de volumen: dibuja dónde sube y dónde baja cada trozo, arrastrando puntitos"
						}
					>
						<IconoPuntos /> <span className="etq3">Volumen</span> <Tecla>V</Tecla>
					</button>
					<div className={css.barraDer}>
						<Deshacer />
						<span className={css.separador} aria-hidden="true" />
						<button
							type="button"
							className="mini"
							aria-pressed={iman}
							onClick={() => cambiarAjustes({ iman: !iman })}
							title={
								iman
									? "Imán puesto: al soltar un trozo, se pega al principio de la frase o del compás más cercano"
									: "Imán quitado: los trozos se mueven libres, pulso a pulso"
							}
						>
							<IconoIman /> <span className="etq2">Imán</span>
						</button>
						<div className={css.grupoBotones} role="group" aria-label="Zoom">
							<button
								type="button"
								className="mini"
								onClick={() => setZoom((z) => Math.max(1.5, z / 1.25))}
								aria-label="Alejar"
								title="Alejar (−, o Ctrl + rueda)"
							>
								−
							</button>
							<button
								type="button"
								className="mini"
								onClick={() => setZoom((z) => Math.min(40, z * 1.25))}
								aria-label="Acercar"
								title="Acercar (+, o Ctrl + rueda)"
							>
								+
							</button>
						</div>
					</div>
					<div className={css.avance} aria-hidden="true">
						<div ref={avanceRef} />
					</div>
				</div>

				<main className={css.main}>
					<PanelCanciones />
					<section aria-label="Línea de tiempo" className={css.centro} ref={zonaRef}>
						{todoCargado ? (
							<Linea zona={zona} />
						) : (
							<p style={{ padding: 20, margin: 0 }} className="suave">
								Cargando las canciones…
							</p>
						)}
					</section>
				</main>
				<PanelTrozo />
				<BarraAyuda
					porDefecto={
						volumenes
							? "Volumen: haz clic en un trozo para poner un punto y arrástralo. Arriba suena más fuerte y abajo más flojo. Clic derecho en un punto lo quita."
							: "Haz clic en un trozo para cambiar cómo entra, su volumen y su tono. Pasa el ratón por encima de cualquier cosa y aquí verás para qué sirve."
					}
				/>
				<VentanaExportar analisis={analisis} abierta={exportar} alCerrar={() => setExportar(false)} />
				<VentanaVideo abierta={video} alCerrar={() => setVideo(false)} />
				<VentanaNombre abierta={renombrar} alCerrar={() => setRenombrar(false)} />
			</div>
		</ContextoMontaje.Provider>
	);
}

function VentanaNombre({ abierta, alCerrar }: { abierta: boolean; alCerrar: () => void }) {
	const actual = useProyecto((s) => s.proyecto?.nombre ?? "");
	const [nombre, setNombre] = useState(actual);
	useEffect(() => {
		if (abierta) setNombre(limpiarNombre(actual));
	}, [abierta, actual]);
	return (
		<Ventana abierta={abierta} alCerrar={alCerrar} titulo="Nombre del mashup">
			<form
				style={{ display: "flex", flexDirection: "column", gap: 12 }}
				onSubmit={(e) => {
					e.preventDefault();
					const n = nombre.trim();
					if (n && n !== actual)
						useProyecto.getState().cambiar("Cambiar el nombre", (d) => {
							d.nombre = n;
						});
					alCerrar();
				}}
			>
				<input
					value={nombre}
					onChange={(e) => setNombre(e.target.value)}
					aria-label="Nombre del mashup"
					className="campo"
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

const icono = {
	width: 16,
	height: 16,
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: 1.7,
	strokeLinecap: "round" as const,
	strokeLinejoin: "round" as const,
};

function IconoLapiz() {
	return (
		<svg aria-hidden="true" {...icono} width={13} height={13} style={{ marginLeft: 6, opacity: 0.6, flex: "none" }}>
			<path d="M11 2.5l2.5 2.5L6 12.5H3.5V10z" />
		</svg>
	);
}
function IconoCopia() {
	return (
		<svg aria-hidden="true" {...icono} className="ico-copia">
			<rect x="5" y="5" width="8.5" height="8.5" rx="1.5" />
			<path className="ico-hoja" d="M10.5 3V3a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5" />
		</svg>
	);
}
function IconoVideo() {
	return (
		<svg aria-hidden="true" {...icono} className="ico-video">
			<rect x="1.5" y="3.5" width="9" height="9" rx="1.5" />
			<path className="ico-lente" d="M10.5 7l4-2.5v7l-4-2.5" />
		</svg>
	);
}
function IconoExportar() {
	return (
		<svg aria-hidden="true" {...icono} className="ico-exportar">
			<path d="M2.5 10.5v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2" />
			<path className="ico-flecha" d="M8 10V2.5M5 5.5l3-3 3 3" />
		</svg>
	);
}
function IconoAltavoz() {
	return (
		<svg aria-hidden="true" {...icono} className="ico-altavoz">
			<path d="M2.5 6h2.5l3.5-3v10L5 10H2.5zM11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.5a6 6 0 0 1 0 9" />
		</svg>
	);
}
function IconoRepetir() {
	return (
		<svg aria-hidden="true" {...icono} className="ico-girar">
			<path d="M3 7V6a2 2 0 0 1 2-2h7.5M10.5 2l2 2-2 2M13 9v1a2 2 0 0 1-2 2H3.5M5.5 14l-2-2 2-2" />
		</svg>
	);
}
export function IconoTijeras() {
	return (
		<svg aria-hidden="true" {...icono} className="ico-tijeras">
			<g className="ico-hoja-a">
				<circle cx="4" cy="12" r="2" />
				<path d="M5.4 10.6 12 2" />
			</g>
			<g className="ico-hoja-b">
				<circle cx="12" cy="12" r="2" />
				<path d="M10.6 10.6 4 2" />
			</g>
		</svg>
	);
}
function IconoPuntos() {
	return (
		<svg aria-hidden="true" {...icono}>
			<path d="M1.5 12.5L5 6.5l5 3 4.5-6" />
			<circle cx="5" cy="6.5" r="1.7" fill="currentColor" />
			<circle cx="10" cy="9.5" r="1.7" fill="currentColor" />
		</svg>
	);
}
function IconoIman() {
	return (
		<svg aria-hidden="true" {...icono} className="ico-iman">
			<path d="M3 2v6a5 5 0 0 0 10 0V2M3 5h3M10 5h3" />
		</svg>
	);
}
