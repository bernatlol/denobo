// Simple: eliges dos canciones y Denobo monta el mashup entero. Se escucha, se le pide otra versión o se cambia
// una parte, y en cualquier momento se abre en el Montaje, porque por dentro es un mashup como los demás.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { noExiste } from "../api/cliente";
import type { Analisis } from "../api/tipos";
import { reproductor } from "../audio/montaje";
import { despertar } from "../audio/motor";
import { BarraAyuda } from "../componentes/BarraAyuda";
import { Cabecera } from "../componentes/Cabecera";
import { COLORES_CANCION, IconoPlay, Tecla, Ventana } from "../componentes/comunes";
import { Desplegable } from "../componentes/Desplegable";
import { registrarSonando } from "../componentes/oido";
import { Segmentos } from "../componentes/VentanaAjustes";
import { useAjustes } from "../estado/ajustes";
import { avisarError } from "../estado/avisos";
import { useBiblioteca } from "../estado/biblioteca";
import {
	cambiadoAMano,
	oirPareja,
	type Pareja,
	ponerPlan,
	queLoHagaDenobo,
	useHaciendo,
	versiones,
} from "../estado/mezclar";
import { ponerProyectoEnHash, proyectoEnHash, siguienteModo, useNavegacion } from "../estado/navegacion";
import { useProyecto } from "../estado/proyecto";
import { useVentanaAjustes } from "../estado/ventanaAjustes";
import { type Bloque, cambiarBloque, type Deseos, planear } from "../musica/automatico";
import { mejoresParejas, textoPareja } from "../musica/parejas";
import { textoSemitonos } from "../musica/tonoMashup";
import { corto, duracionProyecto, limpiarNombre, type PlanSimple, type Proyecto } from "../proyecto/modelo";
import { useTeclas } from "../teclado";
import comun from "./Canciones.module.css";
import { VentanaExportar } from "./montaje/VentanaExportar";
import css from "./Simple.module.css";

export function Simple() {
	const proyecto = useProyecto((s) => s.proyecto);
	const id = useProyecto((s) => s.id);
	const [otro, setOtro] = useState(false);
	const [abriendo, setAbriendo] = useState(() => !proyecto && !!proyectoEnHash());
	useEffect(() => {
		const enHash = proyectoEnHash();
		if (useProyecto.getState().proyecto || !enHash) return;
		useProyecto
			.getState()
			.abrir(enHash)
			.catch((e) => {
				avisarError(e);
				if (noExiste(e)) ponerProyectoEnHash(null);
			})
			.finally(() => setAbriendo(false));
	}, []);
	const deSimple = !!proyecto?.simple?.pareja;

	if (abriendo) return <Cabecera modo="simple" sinTab />;
	if (deSimple && !otro) return <Hecho key={id} alPedirOtro={() => setOtro(true)} />;
	return (
		<Elegir
			alHacer={() => setOtro(false)}
			volverA={deSimple && proyecto ? limpiarNombre(proyecto.nombre) : undefined}
		/>
	);
}

// ------------------------------------------------------------------ elegir las dos canciones

function Elegir({ alHacer, volverA }: { alHacer: () => void; volverA?: string }) {
	const canciones = useBiblioteca((s) => s.canciones);
	const ir = useNavegacion((s) => s.ir);
	const listas = useMemo(() => canciones.filter((c) => c.estado === "lista"), [canciones]);
	const parejas = useMemo(() => mejoresParejas(canciones, 5), [canciones]);
	const [a, setA] = useState<string | null>(null);
	const [b, setB] = useState<string | null>(null);
	const haciendo = useHaciendo((s) => !!s.pareja);
	const ajustes = useVentanaAjustes((s) => s.abierta);
	useTeclas({ Escape: alHacer }, !!volverA && !haciendo && !ajustes);
	async function hacer(x: string, y: string) {
		try {
			await queLoHagaDenobo([x, y]);
			alHacer();
		} catch (e) {
			avisarError(e);
		}
	}
	const opciones = (menos: string | null) =>
		listas.filter((c) => c.id !== menos).map((c) => ({ valor: c.id, nombre: corto(c.nombre) }));
	return (
		<div className={comun.pagina}>
			<Cabecera modo="simple" sinTab>
				{volverA && !haciendo && (
					<button type="button" className="boton" onClick={alHacer}>
						Volver a «{volverA}» <Tecla>Esc</Tecla>
					</button>
				)}
			</Cabecera>
			<div className="rodillo">
				<main className={css.elegir}>
					{haciendo ? (
						<div className={css.montando} role="status">
							<span className={css.barritas} aria-hidden="true">
								{[0, 1, 2, 3, 4].map((i) => (
									<i key={i} style={{ ["--i" as string]: i }} />
								))}
							</span>
							<h2>Montando tu mashup</h2>
							<p className="suave">Denobo está oyendo las dos canciones para ver qué voz pega con qué música.</p>
						</div>
					) : listas.length < 2 ? (
						<div className={css.montando}>
							<h2>Hacen falta dos canciones</h2>
							<p className="suave">Añádelas, espera a que se preparen y Denobo montará el mashup.</p>
							<button type="button" className="primario" onClick={() => ir("canciones")}>
								Añadir canciones
							</button>
						</div>
					) : (
						<>
							<div className={css.titular}>
								<h2>Elige dos canciones y Denobo hace el mashup</h2>
								<p className="suave">
									Pone la velocidad, el tono, las partes y las transiciones. Luego cambias lo que quieras.
								</p>
							</div>
							<div className={css.dos}>
								<Desplegable
									etiqueta="Primera canción"
									textoVacio="Primera canción"
									valor={a}
									opciones={opciones(b)}
									alCambiar={setA}
								/>
								<span className="suave" aria-hidden="true">
									×
								</span>
								<Desplegable
									etiqueta="Segunda canción"
									textoVacio="Segunda canción"
									valor={b}
									opciones={opciones(a)}
									alCambiar={setB}
								/>
								<button type="button" className="primario" disabled={!a || !b} onClick={() => hacer(a!, b!)}>
									Hacer el mashup
								</button>
							</div>
							{parejas.length > 0 && (
								<div className={css.sugeridas}>
									<h3>O una de estas parejas, que encajan muy bien</h3>
									{parejas.map((p) => (
										<button
											key={p.a.id + p.b.id}
											type="button"
											className={css.pareja}
											onClick={() => hacer(p.a.id, p.b.id)}
											data-ayuda="Hace el mashup con estas dos canciones"
										>
											<strong>
												{corto(p.a.nombre)} <span className="suave">×</span> {corto(p.b.nombre)}
											</strong>
											<span className="suave">{textoPareja(p)}</span>
										</button>
									))}
								</div>
							)}
						</>
					)}
				</main>
			</div>
			<BarraAyuda porDefecto="Lo que haga Denobo es un mashup normal: lo puedes abrir en el Montaje y cambiarlo entero." />
		</div>
	);
}

// ------------------------------------------------------------------ el mashup hecho

const minutos = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function Hecho({ alPedirOtro }: { alPedirOtro: () => void }) {
	const proyecto = useProyecto((s) => s.proyecto)!;
	const plan = proyecto.simple!;
	const [idA, idB] = plan.pareja!;
	const canciones = useBiblioteca((s) => s.canciones);
	const analisisTodos = useBiblioteca((s) => s.analisis);
	const ir = useNavegacion((s) => s.ir);
	const [pareja, setPareja] = useState<Pareja | null>(null);
	const [sonando, setSonando] = useState(false);
	const [cargando, setCargando] = useState(true);
	const [elegido, setElegido] = useState<number | null>(null);
	const [exportar, setExportar] = useState(false);
	const veces = useRef(new Map<number, number>());
	const ajustes = useVentanaAjustes((s) => s.abierta);

	useEffect(() => {
		oirPareja([idA, idB]).then(setPareja, avisarError);
	}, [idA, idB]);
	useEffect(() => {
		for (const c of proyecto.canciones) useBiblioteca.getState().pedirAnalisis(c).catch(avisarError);
	}, [proyecto.canciones]);
	const analisis = useMemo(() => {
		const r: Record<string, Analisis> = {};
		for (const c of proyecto.canciones) if (analisisTodos[c]) r[c] = analisisTodos[c];
		return r;
	}, [proyecto.canciones, analisisTodos]);
	const todoCargado = proyecto.canciones.every((c) => analisis[c]);

	useEffect(
		() =>
			registrarSonando(
				() => reproductor.sonando,
				() => reproductor.pulsoActual(),
			),
		[],
	);
	useEffect(() => {
		reproductor.alCambiar = setSonando;
		return () => {
			reproductor.cerrar();
			reproductor.alCambiar = () => {};
		};
	}, []);
	useEffect(() => {
		if (!todoCargado) return;
		let vivo = true;
		reproductor
			.actualizar(proyecto, analisis)
			.catch(avisarError)
			.finally(() => vivo && setCargando(false));
		return () => {
			vivo = false;
		};
	}, [proyecto, analisis, todoCargado]);

	const alPausar = useAjustes((s) => s.alPausar);
	useEffect(() => {
		reproductor.volverAlPausar = alPausar === "volver";
	}, [alPausar]);

	const nombre = useCallback(
		(id: string) => corto(canciones.find((c) => c.id === id)?.nombre ?? "canción que ya no está"),
		[canciones],
	);
	const color = (id: string) => COLORES_CANCION[id === idA ? 0 : 1]!;
	const orden = useMemo(() => (pareja ? versiones(pareja, plan.deseos) : null), [pareja, plan.deseos]);
	const numero = orden ? orden.indexOf(plan.semilla) : -1;
	const aMano = cambiadoAMano(proyecto);
	const ritmoCambiado = !!plan.ritmoCambiado;
	const [porConfirmar, setPorConfirmar] = useState<(() => void) | null>(null);
	/** Lo que quita el trabajo hecho a mano se pregunta antes. */
	const conPermiso = (hacer: () => void) => (aMano ? setPorConfirmar(() => hacer) : hacer());
	const bloque = elegido === null ? null : (plan.bloques[elegido] ?? null);

	async function tocarDesde(pulso?: number) {
		try {
			await despertar();
			if (pulso !== undefined) reproductor.buscar(pulso);
			if (!reproductor.sonando) await reproductor.tocar(pulso);
		} catch (e) {
			avisarError(e);
		}
	}
	const alternar = () => (reproductor.sonando ? reproductor.parar() : tocarDesde());

	function poner(nuevo: PlanSimple, paso: string, desde: number) {
		if (!pareja) return;
		ponerPlan(pareja, nuevo, paso);
		tocarDesde(desde);
	}
	function otraVersion(d: 1 | -1) {
		if (!pareja || !orden) return;
		const i = (numero + d + orden.length) % orden.length;
		conPermiso(() => {
			setElegido(null);
			poner(planear(...pareja, orden[i]!, plan.deseos), `Versión ${i + 1}`, 0);
		});
	}
	function pedir(cambio: Partial<Deseos>, paso: string) {
		const deseos = { ...plan.deseos, ...cambio };
		if (!pareja || (Object.keys(cambio) as (keyof Deseos)[]).every((k) => cambio[k] === plan.deseos[k])) return;
		conPermiso(() => {
			setElegido(null);
			poner(planear(...pareja, versiones(pareja, deseos)[0]!, deseos), paso, 0);
		});
	}
	function montarOtraVez() {
		if (pareja) poner(planear(...pareja, plan.semilla, plan.deseos), "Montarlo otra vez", 0);
	}
	function cambiarParte(i: number) {
		if (!pareja) return;
		const vez = (veces.current.get(i) ?? 0) + 1;
		veces.current.set(i, vez);
		const b = plan.bloques[i]!;
		poner(cambiarBloque(...pareja, plan, i, vez), `Cambiar «${b.titulo}»`, Math.max(0, b.inicio * 4 - 4));
	}

	useTeclas(
		{
			Space: alternar,
			"Ctrl+KeyZ": () => useProyecto.getState().deshacer(),
			"Ctrl+KeyY": () => useProyecto.getState().rehacer(),
			Home: () => reproductor.buscar(0),
			Escape: () => setElegido(null),
			Tab: () => ir(siguienteModo("simple")),
		},
		!exportar && !ajustes && !porConfirmar,
	);

	return (
		<div className={comun.pagina}>
			<Cabecera modo="simple" titulo={limpiarNombre(proyecto.nombre)}>
				<button
					type="button"
					className="boton"
					onClick={() => ir("montaje")}
					data-ayuda="Abre este mismo mashup en el Montaje, con todos sus trozos, para cambiarlo a mano"
				>
					Retocarlo en el Montaje
				</button>
				<button type="button" className="primario" onClick={() => setExportar(true)} disabled={!todoCargado}>
					Exportar canción
				</button>
			</Cabecera>
			<div className="rodillo">
				<main className={css.hecho}>
					<div className={css.mandos}>
						<button type="button" className={css.play} onClick={alternar} disabled={cargando} aria-pressed={sonando}>
							<IconoPlay sonando={sonando} />
							{cargando ? "Cargando…" : sonando ? "Pausa" : "Escuchar"} <Tecla>Espacio</Tecla>
						</button>
						<Tiempo proyecto={proyecto} />
						<div className={css.version}>
							<button
								type="button"
								className="boton"
								onClick={() => otraVersion(-1)}
								disabled={!orden || numero <= 0}
								aria-label="Versión anterior"
								title="La versión de antes"
							>
								‹
							</button>
							<span>{numero >= 0 ? `Versión ${numero + 1}` : "Versión"}</span>
							<button
								type="button"
								className="primario"
								onClick={() => otraVersion(1)}
								disabled={!orden}
								data-ayuda="Denobo lo piensa otra vez: otras partes, otro orden y otras transiciones"
							>
								Otra versión
							</button>
						</div>
					</div>

					<Franja
						plan={plan}
						nombre={nombre}
						color={color}
						elegido={elegido}
						alElegir={(i) => {
							setElegido(i);
							tocarDesde(plan.bloques[i]!.inicio * 4);
						}}
					/>

					<div className={css.parte} data-vacia={!bloque}>
						{bloque ? (
							<>
								<p>
									<strong>{bloque.titulo}.</strong> {contar(bloque, nombre)}
								</p>
								<button
									type="button"
									className="boton"
									disabled={!pareja || aMano || ritmoCambiado}
									onClick={() => cambiarParte(elegido!)}
									data-ayuda="Prueba otra idea solo aquí. Lo demás se queda igual. Ctrl Z vuelve a la de antes"
								>
									Cambiar solo esta parte
								</button>
							</>
						) : (
							<p className="suave">Haz clic en una parte para oírla desde ahí o cambiarla.</p>
						)}
					</div>
					{aMano && (
						<p className={css.aviso}>
							Has cambiado cosas a mano en el Montaje. Si pides otra versión, Denobo te pregunta antes de quitarlas.
						</p>
					)}
					{ritmoCambiado && (
						<p className={css.aviso}>
							Se ha corregido el ritmo de una de las canciones después de montar esto. Suena bien, pero para cambiar
							partes sueltas hay que montarlo otra vez.{" "}
							<button type="button" className="mini" disabled={!pareja} onClick={montarOtraVez}>
								Montarlo otra vez
							</button>
						</p>
					)}

					<div className={css.deseos}>
						<Deseo titulo="Quién canta más">
							<Segmentos
								etiqueta="Quién canta más"
								valor={plan.deseos.voz}
								alCambiar={(voz) => pedir({ voz }, "Quién canta más")}
								opciones={[
									{ v: "primera", texto: nombre(idA) },
									{ v: "repartida", texto: "Las dos" },
									{ v: "segunda", texto: nombre(idB) },
								]}
							/>
						</Deseo>
						<Deseo titulo="Cuánto dura">
							<Segmentos
								etiqueta="Cuánto dura"
								valor={plan.deseos.largo}
								alCambiar={(largo) => pedir({ largo }, "Cuánto dura")}
								opciones={[
									{ v: "corto", texto: "Corto" },
									{ v: "normal", texto: "Normal" },
									{ v: "largo", texto: "Largo" },
								]}
							/>
						</Deseo>
						<Deseo titulo="Cómo suena">
							<Segmentos
								etiqueta="Cómo suena"
								valor={plan.deseos.fuerza}
								alCambiar={(fuerza) => pedir({ fuerza }, "Cómo suena")}
								opciones={[
									{ v: "tranquila", texto: "Tranquilo" },
									{ v: "normal", texto: "Normal" },
									{ v: "fuerte", texto: "Con fuerza" },
								]}
							/>
						</Deseo>
					</div>
					<p className={css.hecho2}>
						<span className="suave">
							Las dos van a velocidad {plan.tempo.toLocaleString("es-ES")}. {tonosEnTexto(plan, [idA, idB], nombre)}
						</span>
						<button type="button" className={comun.enlace} onClick={alPedirOtro}>
							Hacer otro con otras canciones
						</button>
					</p>
				</main>
			</div>
			<BarraAyuda porDefecto="Pasa el ratón por encima de cualquier cosa y aquí verás para qué sirve." />
			<VentanaExportar analisis={analisis} abierta={exportar} alCerrar={() => setExportar(false)} />
			<Ventana
				abierta={!!porConfirmar}
				alCerrar={() => setPorConfirmar(null)}
				titulo="¿Quitar lo que cambiaste a mano?"
			>
				<p style={{ margin: 0 }}>
					Denobo va a montar el mashup de nuevo, y lo que cambiaste en el Montaje desaparece. Con Ctrl Z vuelve,
					mientras no cierres el mashup.
				</p>
				<div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
					<button type="button" className="boton" onClick={() => setPorConfirmar(null)}>
						Dejarlo como está
					</button>
					<button
						type="button"
						className="primario"
						onClick={() => {
							porConfirmar?.();
							setPorConfirmar(null);
						}}
					>
						Montarlo de nuevo
					</button>
				</div>
			</Ventana>
		</div>
	);
}

function Deseo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
	return (
		<div className={css.deseo}>
			<span>{titulo}</span>
			{children}
		</div>
	);
}

function tonosEnTexto(plan: PlanSimple, ids: readonly string[], nombre: (id: string) => string): string {
	const movidas = ids.filter((id) => plan.tonos[id]);
	if (!movidas.length) return "Cada una en su tono: ya encajaban.";
	return `Para que no desafinen, ${movidas.map((id) => `${nombre(id)} va ${textoSemitonos(plan.tonos[id]!)}`).join(" y ")}.`;
}

function contar(b: Bloque, nombre: (id: string) => string): string {
	const musica = b.piezas.length === 1 ? `la melodía de ${nombre(b.musica)}` : `la música de ${nombre(b.musica)}`;
	if (!b.voz) return `Suena ${musica}, sin voz.`;
	return b.voz === b.musica
		? `Suena ${nombre(b.voz)} tal cual, con su voz y su música.`
		: `Canta ${nombre(b.voz)} sobre ${musica}.`;
}

/** El mashup de un vistazo: arriba quién canta y abajo de quién es la música, con la raya que avanza. */
function Franja({
	plan,
	nombre,
	color,
	elegido,
	alElegir,
}: {
	plan: PlanSimple;
	nombre: (id: string) => string;
	color: (id: string) => string;
	elegido: number | null;
	alElegir: (i: number) => void;
}) {
	const total = plan.bloques.reduce((s, b) => s + b.compases, 0);
	const raya = useRef<HTMLDivElement>(null);
	const caja = useRef<HTMLDivElement>(null);
	useEffect(() => {
		let id = 0;
		const f = () => {
			const x = Math.min(1, Math.max(0, reproductor.pulsoActual() / (total * 4)));
			if (raya.current && caja.current) raya.current.style.transform = `translateX(${x * caja.current.clientWidth}px)`;
			id = requestAnimationFrame(f);
		};
		id = requestAnimationFrame(f);
		return () => cancelAnimationFrame(id);
	}, [total]);
	return (
		<section className={css.franja} aria-label="Partes del mashup">
			<div className={css.leyenda} aria-hidden="true">
				<span />
				<span>Voz</span>
				<span>Música</span>
			</div>
			<div className={css.bloques} ref={caja}>
				{plan.bloques.map((b, i) => (
					<button
						key={i}
						type="button"
						className={css.bloque}
						style={{ flexGrow: b.compases }}
						aria-pressed={elegido === i}
						onClick={() => alElegir(i)}
						data-ayuda={`${b.titulo}: ${contar(b, nombre)}`}
					>
						<span className={css.tituloBloque}>{b.titulo}</span>
						<span
							className={css.tira}
							data-callada={!b.voz}
							style={b.voz ? { ["--c" as string]: color(b.voz) } : undefined}
						>
							{b.voz && <span>{nombre(b.voz)}</span>}
						</span>
						<span
							className={css.tira}
							data-floja={b.piezas.length === 1}
							style={{ ["--c" as string]: color(b.musica) }}
						>
							<span>{nombre(b.musica)}</span>
						</span>
					</button>
				))}
				<div ref={raya} className={css.raya} aria-hidden="true" />
			</div>
		</section>
	);
}

function Tiempo({ proyecto }: { proyecto: Proyecto }) {
	const ref = useRef<HTMLSpanElement>(null);
	const sxp = 60 / proyecto.tempo;
	const total = duracionProyecto(proyecto) * sxp;
	useEffect(() => {
		const id = setInterval(() => {
			if (ref.current) ref.current.textContent = minutos(Math.min(total, Math.max(0, reproductor.pulsoActual() * sxp)));
		}, 200);
		return () => clearInterval(id);
	}, [sxp, total]);
	return (
		<span className={css.tiempo}>
			<span ref={ref}>0:00</span> <span className="suave">de {minutos(total)}</span>
		</span>
	);
}
