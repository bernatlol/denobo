// Directo: dos platos y tocas con el teclado. Lo que grabas se convierte en un proyecto de Montaje.
import { useCallback, useEffect, useMemo, useState } from "react";
import { aProyecto } from "../audio/grabacion";
import { latencia } from "../audio/motor";
import { BarraAyuda } from "../componentes/BarraAyuda";
import { Cabecera } from "../componentes/Cabecera";
import { COLORES_CANCION, Tecla, Ventana } from "../componentes/comunes";
import { Medidor } from "../componentes/Medidor";
import { registrarSonando } from "../componentes/oido";
import { useAjustes } from "../estado/ajustes";
import { avisar, avisarError } from "../estado/avisos";
import { useBiblioteca } from "../estado/biblioteca";
import { useDirecto } from "../estado/directo";
import { siguienteModo, useNavegacion } from "../estado/navegacion";
import { useProyecto } from "../estado/proyecto";
import { useVentanaAjustes } from "../estado/ventanaAjustes";
import { corto } from "../proyecto/modelo";
import { type MapaTeclas as Mapa, useTeclas } from "../teclado";
import css from "./directo/Directo.module.css";
import { EFECTOS, PlatoUI, saltosDe, TECLAS } from "./directo/PlatoUI";
import { useMesa } from "./directo/usarMesa";

const COLOR = [COLORES_CANCION[0]!, COLORES_CANCION[1]!] as const;
const ENTRA_TEXTO = { momento: "al momento", pulso: "en el pulso", compas: "en el compás" } as const;

/** Código de tecla (event.code) de lo que se ve en pantalla */
function codigo(t: string): string {
	if (t === "Ñ") return "Semicolon";
	if (/^\d$/.test(t)) return `Digit${t}`;
	return `Key${t}`;
}

export function Directo() {
	const mesa = useMesa();
	const ajustes = useAjustes();
	const ir = useNavegacion((s) => s.ir);
	const platos = useDirecto((s) => s.platos);
	const canciones = useBiblioteca((s) => s.canciones);
	const verAjustes = useVentanaAjustes((s) => s.abierta);
	const abrirAjustes = useVentanaAjustes((s) => s.abrir);
	const [grabado, setGrabado] = useState<ReturnType<typeof mesa.pararGrabacion>>(null);

	useEffect(
		() =>
			registrarSonando(
				() => mesa.alguienSuena,
				() => (mesa.rejilla.tempo ? mesa.pulsoOido() : null),
			),
		[mesa],
	);
	// Ajustes que usa la mesa
	useEffect(() => {
		mesa.entra = ajustes.entra;
		mesa.compensar = ajustes.compensar;
		mesa.latenciaMs = ajustes.latenciaMs;
	}, [mesa, ajustes.entra, ajustes.compensar, ajustes.latenciaMs]);

	// Cargar en cada plato la canción elegida
	useEffect(() => {
		for (const i of [0, 1] as const) {
			const id = platos[i];
			const p = mesa.platos[i];
			if (!id) {
				if (p.cancion) mesa.vaciar(i);
				continue;
			}
			if (p.cancion === id) continue;
			const b = useBiblioteca.getState();
			b.pedirPicos(id).catch(() => {});
			b.pedirAnalisis(id)
				.then((a) => mesa.cargar(i, id, a))
				.catch(avisarError);
		}
	}, [platos, mesa]);

	// Al salir del Directo se para todo y se suelta la memoria
	useEffect(
		() => () => {
			mesa.cerrar();
		},
		[mesa],
	);

	const nombres = useMemo(() => Object.fromEntries(canciones.map((c) => [c.id, corto(c.nombre)])), [canciones]);

	const alternarGrabar = useCallback(() => {
		if (!mesa.grabando) {
			mesa.grabar();
			return;
		}
		const g = mesa.pararGrabacion();
		const algo = g ? g.fotos.some((f) => f.sonando) && g.hasta - g.desde >= 4 : false;
		if (!g || !algo) {
			avisar("No ha sonado nada mientras grababas, así que no hay nada que pasar al Montaje.");
			return;
		}
		setGrabado(g);
	}, [mesa]);

	const pasarAMontaje = async () => {
		if (!grabado) return;
		const p = aProyecto(grabado.fotos, grabado.desde, grabado.hasta, grabado.tempo, nombres);
		setGrabado(null);
		if (!p) {
			avisar("No ha sonado nada mientras grababas.");
			return;
		}
		try {
			await useProyecto.getState().crear(p);
			ir("montaje");
		} catch (e) {
			avisarError(e);
		}
	};

	// ------------------------------------------------------------ teclado
	const mapa = useMemo(() => {
		const m: Mapa = {};
		for (const i of [0, 1] as const) {
			const t = TECLAS[i];
			t.piezas.forEach((k, n) => {
				m[codigo(k)] = () => mesa.alternarPieza(i, (["voz", "bateria", "bajo", "melodia"] as const)[n]!);
			});
			t.saltos.forEach((k, n) => {
				m[codigo(k)] = () => {
					const s = saltosDe(mesa.platos[i].analisis)[n];
					if (s) mesa.saltar(i, s.desde_compas);
				};
			});
			t.efectos.forEach((k, n) => {
				m[codigo(k)] = {
					abajo: () => mesa.efecto(i, EFECTOS[n]!.id, true),
					arriba: () => mesa.efecto(i, EFECTOS[n]!.id, false),
				};
			});
			m[codigo(t.tocar)] = () => void mesa.alternar(i);
			m[codigo(t.igualar)] = () => mesa.igualar(i);
		}
		// T y Y mueven la mezcla poco a poco mientras las mantienes
		const mover = (dir: number) => {
			let id: ReturnType<typeof setInterval> | undefined;
			return {
				abajo: () => {
					mesa.ponerCruce(mesa.cruce + dir * 0.05);
					clearInterval(id);
					id = setInterval(() => mesa.ponerCruce(mesa.cruce + dir * 0.05), 60);
				},
				arriba: () => clearInterval(id),
			};
		};
		m.KeyT = mover(-1);
		m.KeyY = mover(1);
		m.Space = () => void mesa.espacio();
		m.Enter = alternarGrabar;
		m.Tab = () => ir(siguienteModo("directo"));
		return m;
	}, [mesa, ir, alternarGrabar]);
	useTeclas(mapa, !verAjustes && !grabado);

	const suena = useCallback(() => mesa.alguienSuena, [mesa]);
	const ningunaCargada = !platos[0] && !platos[1];
	const x = mesa.cruce;

	return (
		<div className={css.pagina}>
			<Cabecera modo="directo">
				<button
					type="button"
					className="boton"
					onClick={() => abrirAjustes("directo")}
					data-ayuda="Cuándo entra lo que tocas, los platos y el retraso (en Ajustes)"
				>
					<svg
						width="18"
						height="18"
						viewBox="0 0 18 18"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.6"
						strokeLinecap="round"
						aria-hidden="true"
					>
						<path d="M3 5h12M3 13h12" />
						<circle cx="7" cy="5" r="2" fill="var(--p1)" />
						<circle cx="11" cy="13" r="2" fill="var(--p1)" />
					</svg>
					<span className="etq3">Entra {ENTRA_TEXTO[ajustes.entra]}</span>
				</button>
				<button
					type="button"
					className={`boton ${mesa.grabando ? css.grabando : ""}`}
					aria-pressed={!!mesa.grabando}
					onClick={alternarGrabar}
				>
					<span className={css.punto} aria-hidden="true" />
					{mesa.grabando ? "Parar de grabar" : "Grabar"} <Tecla>Intro</Tecla>
				</button>
			</Cabecera>

			<div className="rodillo">
				<p className={css.ayuda}>
					Cada plato es una canción en 4 piezas. Pulsa una tecla y entra {ENTRA_TEXTO[ajustes.entra]}, a tiempo con lo
					que suena. Si grabas, lo que toques pasa al Montaje para pulirlo.
				</p>

				{ningunaCargada ? (
					<div className={css.vacio}>
						<p>Elige una canción para cada plato (o márcalas en Canciones).</p>
					</div>
				) : null}

				<div className={`${css.mesa} ${ajustes.platos === "encima" ? css.encima : css.lado}`}>
					<PlatoUI indice={0} color={COLOR[0]} />
					<section aria-label="Centro" className={css.centro}>
						<div>
							<div className={css.titulito}>Que suene</div>
							<div className={css.pads}>
								{([0, 1] as const).map((i) => (
									<button
										key={i}
										type="button"
										className={css.pad}
										aria-pressed={mesa.platos[i].sonando}
										disabled={!mesa.platos[i].listo}
										style={{ ["--color" as string]: COLOR[i] }}
										onClick={() => void mesa.alternar(i)}
									>
										<span className="tecla">{TECLAS[i].tocar}</span>
										<span className={css.nombrePad}>
											{mesa.platos[i].sonando ? "Parar" : "Tocar"} {i === 0 ? "A" : "B"}
										</span>
									</button>
								))}
							</div>
						</div>
						<div className={css.cruce}>
							<div className={css.titulito}>Mezcla entre A y B</div>
							<input
								type="range"
								min={0}
								max={1}
								step={0.01}
								value={x}
								aria-label="Mezcla entre A y B"
								onChange={(e) => mesa.ponerCruce(Number(e.currentTarget.value))}
								onDoubleClick={() => mesa.ponerCruce(0.5)}
								className={css.deslizador}
							/>
							<div className={css.porcentajes}>
								<span style={{ color: COLOR[0] }}>A {Math.round(100 * mesa.ganancia(0))} %</span>
								<span className="suave">{Math.abs(x - 0.5) < 0.01 ? "las dos enteras" : ""}</span>
								<span style={{ color: COLOR[1] }}>B {Math.round(100 * mesa.ganancia(1))} %</span>
							</div>
							<div className={css.dosBotones}>
								<button type="button" className="mini" onClick={() => mesa.ponerCruce(x - 0.1)}>
									Más A <Tecla>T</Tecla>
								</button>
								<button type="button" className="mini" onClick={() => mesa.ponerCruce(x + 0.1)}>
									Más B <Tecla>Y</Tecla>
								</button>
							</div>
						</div>
						<Reloj />
						<div style={{ display: "flex", justifyContent: "center" }}>
							<Medidor sonando={suena} />
						</div>
						<div className={css.cajaGrabar} data-activo={!!mesa.grabando}>
							<strong>{mesa.grabando ? "Grabando…" : "Grabar"}</strong>
							<span className="suave">
								{mesa.grabando
									? mesa.grabando.desde === null
										? "Empieza en cuanto suene algo."
										: `${mesa.grabando.acciones} cambios. Pulsa Intro para terminar.`
									: "Pulsa Intro y toca: al terminar se convierte en un proyecto de Montaje. Los efectos no pasan."}
							</span>
						</div>
					</section>
					<PlatoUI indice={1} color={COLOR[1]} />
				</div>

				<MapaTeclas />
			</div>
			<BarraAyuda porDefecto="Pasa el ratón por encima de cualquier cosa y aquí verás para qué sirve." />

			<Ventana abierta={!!grabado} alCerrar={() => setGrabado(null)} titulo="Grabación terminada">
				{grabado && (
					<>
						<p>
							Has grabado {Math.max(1, Math.round((grabado.hasta - grabado.desde) / 4))} compases. ¿Lo paso al Montaje?
							Allí verás cada pieza como un trozo que puedes mover, alargar o quitar.
						</p>
						<div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
							<button type="button" className="boton" onClick={() => setGrabado(null)}>
								Tirarla
							</button>
							<button type="button" className="primario" onClick={pasarAMontaje}>
								Pasar al Montaje
							</button>
						</div>
					</>
				)}
			</Ventana>
		</div>
	);
}

/** Compás que suena ahora */
function Reloj() {
	const mesa = useMesa();
	const [texto, setTexto] = useState("");
	useEffect(() => {
		let id = 0;
		let antes = "";
		const f = () => {
			const r = mesa.rejilla;
			const t =
				r.tempo && mesa.alguienSuena
					? `Compás ${Math.floor(mesa.pulsoOido() / 4) + 1} · velocidad ${r.tempo.toFixed(1).replace(".", ",")}`
					: "";
			if (t !== antes) {
				antes = t;
				setTexto(t);
			}
			id = requestAnimationFrame(f);
		};
		id = requestAnimationFrame(f);
		return () => cancelAnimationFrame(id);
	}, [mesa]);
	const pulso = mesa.rejilla.tempo && mesa.alguienSuena ? Math.floor(mesa.pulsoOido()) : -1;
	return (
		<div className={css.reloj} aria-live="off">
			<span className="numeros">{texto || "Parado"}</span>
			<span className={css.pulsos} aria-hidden="true">
				{[0, 1, 2, 3].map((n) => (
					<i key={n} data-activo={pulso >= 0 && ((pulso % 4) + 4) % 4 === n} />
				))}
			</span>
			<span className="suave" style={{ fontSize: "0.8em" }}>
				Retraso {Math.round(1000 * (mesa.latenciaMs != null ? mesa.latenciaMs / 1000 : latencia().total))} ms
			</span>
		</div>
	);
}

function MapaTeclas() {
	const fila = (teclas: readonly string[], tipo: "a" | "b" | "c") =>
		teclas.map((k) => (
			<span key={k} className={css.tecla} data-tipo={tipo}>
				{k}
			</span>
		));
	return (
		<section aria-label="Mapa del teclado" className={css.mapa}>
			<div className={css.titulito}>Tu teclado</div>
			<div className={css.mapaFilas}>
				<div className={css.fila}>
					{fila(TECLAS[0].piezas, "a")}
					{fila(["5", "6"], "c")}
					{fila(TECLAS[1].piezas, "b")}
					<span className={css.leyenda}>Piezas · que suene</span>
				</div>
				<div className={css.fila} style={{ marginLeft: 22 }}>
					{fila(TECLAS[0].saltos, "a")}
					{fila(["T", "Y"], "c")}
					{fila(TECLAS[1].saltos, "b")}
					<span className={css.leyenda}>Saltar · mezcla</span>
				</div>
				<div className={css.fila} style={{ marginLeft: 34 }}>
					{fila(TECLAS[0].efectos, "a")}
					{fila(["G", "H"], "c")}
					{fila(TECLAS[1].efectos, "b")}
					<span className={css.leyenda}>Efectos (mantén) · igualar</span>
				</div>
			</div>
			<div className={css.siempre}>
				<span className="suave">Siempre:</span>
				<span>
					<Tecla>Espacio</Tecla> parar o seguir
				</span>
				<span>
					<Tecla>Intro</Tecla> grabar
				</span>
				<span>
					<Tecla>Tab</Tecla> cambiar de modo
				</span>
				<span>
					<Tecla>Doble clic</Tecla> en la mezcla: centro
				</span>
			</div>
		</section>
	);
}
