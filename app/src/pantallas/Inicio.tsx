// Inicio: seguir con lo último, parejas de canciones que encajan y todos tus mashups.
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api/cliente";
import type { Partes, ResumenProyecto } from "../api/tipos";
import { BarraAyuda } from "../componentes/BarraAyuda";
import { Cabecera, MODO } from "../componentes/Cabecera";
import { Descarga } from "../componentes/Motor";
import { avisarError } from "../estado/avisos";
import { useBiblioteca } from "../estado/biblioteca";
import { useBienvenida } from "../estado/bienvenida";
import { abrirMashup, clavePareja, montarYo, queLoHagaDenobo, useHaciendo } from "../estado/mezclar";
import { MODOS, type Modo, useNavegacion } from "../estado/navegacion";
import { usePartes } from "../estado/partes";
import { useVentanaAjustes } from "../estado/ventanaAjustes";
import { mejoresParejas, type Pareja, textoPareja } from "../musica/parejas";
import { cuando } from "../proyecto/archivo";
import { corto, limpiarNombre } from "../proyecto/modelo";
import { TusMashups } from "./biblioteca/TusMashups";
import comun from "./Canciones.module.css";
import css from "./Inicio.module.css";

const PAREJAS = 4;

export function Inicio() {
	const canciones = useBiblioteca((s) => s.canciones);
	const cargada = useBiblioteca((s) => s.cargada);
	const ir = useNavegacion((s) => s.ir);
	const [proyectos, setProyectos] = useState<ResumenProyecto[] | null>(null);
	const [fallo, setFallo] = useState(false);
	const cargar = useCallback(() => {
		api
			.proyectos()
			.then((p) => {
				setProyectos(p);
				setFallo(false);
			})
			.catch(() => setFallo(true));
	}, []);
	useEffect(cargar, [cargar]);

	const partes = usePartes((s) => s.partes);
	const preparando = canciones.some((c) => c.estado !== "lista" && c.estado !== "error");
	const parejas = useMemo(
		() => mejoresParejas(canciones, PAREJAS, proyectos?.map((p) => p.canciones) ?? []),
		[canciones, proyectos],
	);
	const ultimo = proyectos?.[0];

	return (
		<div className={comun.pagina}>
			<Cabecera titulo="Inicio" />
			<div className="rodillo">
				<main className={comun.main}>
					{partes && !partes.lista ? (
						<FaltaDescarga p={partes} nuevo={!proyectos?.length && !canciones.some((c) => c.estado === "lista")} />
					) : (
						cargada &&
						canciones.length === 0 && (
							<section className={css.seguir}>
								<div className={css.texto}>
									<h2>Empieza por tus canciones</h2>
									<span className="suave">
										Mete dos o más y Denobo separa cada una en voz, batería, bajo y melodía para mezclarlas.
									</span>
								</div>
								<button type="button" className="primario" onClick={() => ir("canciones")}>
									Añadir canciones
								</button>
							</section>
						)
					)}
					{partes?.lista && proyectos?.length === 0 && canciones.length > 0 && parejas.length === 0 && (
						<section className={css.seguir}>
							<div className={css.texto}>
								<h2>{preparando ? "Se están preparando tus canciones" : "Te falta otra canción"}</h2>
								<span className="suave">
									{preparando
										? "En cuanto haya dos listas, aquí verás qué tal encajan."
										: "Con dos ya puedes hacer tu primer mashup."}
								</span>
							</div>
							<button type="button" className="primario" onClick={() => ir("canciones")}>
								{preparando ? "Ver cómo van" : "Ir a Canciones"}
							</button>
						</section>
					)}
					{proyectos?.length === 0 && <Maneras />}
					{ultimo && <Seguir p={ultimo} />}
					{parejas.length > 0 && (
						<section aria-label="Parejas que encajan" className={comun.seccion}>
							<div className={comun.cabeceraSeccion}>
								<h2>Parejas que encajan</h2>
							</div>
							<div className={css.parejas}>
								{parejas.map((p) => (
									<FilaPareja key={p.a.id + p.b.id} p={p} />
								))}
							</div>
						</section>
					)}
					{fallo && (
						<section className={css.seguir} role="alert">
							<div className={css.texto}>
								<h2>No he podido leer tus mashups</h2>
								<span className="suave">Siguen guardados. El motor del estudio no ha contestado.</span>
							</div>
							<button type="button" className="primario" onClick={cargar}>
								Reintentar
							</button>
						</section>
					)}
					{!!proyectos?.length && (
						<TusMashups proyectos={proyectos} canciones={canciones} cargada={cargada} alCambiar={cargar} />
					)}
				</main>
			</div>
			<BarraAyuda porDefecto="Pasa el ratón por encima de cualquier cosa y aquí verás para qué sirve." />
		</div>
	);
}

/** Se ha entrado sin la descarga: o se está bajando, o hay que pedirla. */
function FaltaDescarga({ p, nuevo }: { p: Partes; nuevo: boolean }) {
	const abrirAjustes = useVentanaAjustes((s) => s.abrir);
	const volver = useBienvenida((s) => s.volver);
	if (p.descarga) return <Descarga p={p} />;
	return (
		<section className={css.seguir}>
			<div className={css.texto}>
				<h2>Falta una descarga</h2>
				<span className="suave">
					Es lo que separa las canciones en voz, batería, bajo y melodía. Solo se hace una vez.
				</span>
			</div>
			<button type="button" className="primario" onClick={() => (nuevo ? volver() : abrirAjustes("descargas"))}>
				Ver la descarga
			</button>
		</section>
	);
}

const MANERAS: Record<Modo, string> = {
	directo: "Tocas con el teclado, como un DJ con dos platos.",
	simple: "Eliges dos canciones y Denobo te monta el mashup.",
	montaje: "Colocas tú cada trozo con el ratón, donde quieras.",
};

/** Antes del primer mashup: qué se puede hacer aquí. */
function Maneras() {
	const ir = useNavegacion((s) => s.ir);
	return (
		<section aria-label="Tres maneras de mezclar" className={comun.seccion}>
			<div className={comun.cabeceraSeccion}>
				<h2>Tres maneras de mezclar</h2>
			</div>
			<div className={css.maneras}>
				{MODOS.map((m) => (
					<button key={m} type="button" className={css.manera} onClick={() => ir(m)}>
						{MODO[m].icono}
						<strong>{MODO[m].texto}</strong>
						<span className="suave">{MANERAS[m]}</span>
					</button>
				))}
			</div>
		</section>
	);
}

function Seguir({ p }: { p: ResumenProyecto }) {
	const canciones = useBiblioteca((s) => s.canciones);
	const nombres = p.canciones.map((id) =>
		corto(canciones.find((c) => c.id === id)?.nombre ?? "canción que ya no está"),
	);
	return (
		<section aria-label="Sigue donde lo dejaste" className={css.seguir}>
			<div className={css.texto}>
				<span className={css.antetitulo}>Sigue donde lo dejaste</span>
				<h2 title={limpiarNombre(p.nombre)}>{limpiarNombre(p.nombre)}</h2>
				<span className="suave">
					{nombres.join(" + ")} · guardado {cuando(p.actualizado)}
				</span>
			</div>
			<button
				type="button"
				className="primario"
				onClick={() => abrirMashup(p.id).catch(avisarError)}
				data-ayuda="Abre el último mashup tal como lo dejaste"
			>
				Seguir
			</button>
		</section>
	);
}

function FilaPareja({ p }: { p: Pareja }) {
	const [abriendo, setAbriendo] = useState(false);
	const enCurso = useHaciendo((s) => s.pareja);
	async function hacer(como: () => Promise<void>) {
		setAbriendo(true);
		try {
			await como();
		} catch (e) {
			avisarError(e);
		} finally {
			setAbriendo(false);
		}
	}
	return (
		<div className={css.pareja}>
			<div className={css.texto}>
				<strong>
					{corto(p.a.nombre)} <span className="suave">y</span> {corto(p.b.nombre)}
				</strong>
				<span className="suave">{textoPareja(p)}</span>
			</div>
			<button
				type="button"
				className="boton"
				disabled={abriendo || !!enCurso}
				onClick={() => hacer(() => queLoHagaDenobo([p.a.id, p.b.id]))}
				title="Simple: Denobo monta el mashup entero y tú lo cambias si quieres"
			>
				{enCurso === clavePareja(p.a.id, p.b.id) ? "Montándolo…" : "Que lo haga Denobo"}
			</button>
			<button
				type="button"
				className="boton"
				disabled={abriendo || !!enCurso}
				onClick={() => hacer(() => montarYo([p.a.id, p.b.id]))}
				title="Montaje: colocas tú cada trozo"
			>
				Montarlo yo
			</button>
		</div>
	);
}
