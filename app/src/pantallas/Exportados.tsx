// Exportados: las canciones y los vídeos terminados, para oírlos, verlos y encontrarlos en la carpeta.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/cliente";
import type { Exportado } from "../api/tipos";
import { salida } from "../audio/motor";
import { BarraAyuda } from "../componentes/BarraAyuda";
import { Cabecera } from "../componentes/Cabecera";
import { duracionTexto, IconoPlay, Ventana } from "../componentes/comunes";
import { useAjustes } from "../estado/ajustes";
import { avisar, avisarError } from "../estado/avisos";
import { cuando } from "../proyecto/archivo";
import { tamanoTexto } from "../textos";
import comun from "./Canciones.module.css";
import css from "./Exportados.module.css";

export function Exportados() {
	const [lista, setLista] = useState<Exportado[] | null>(null);
	const [abierto, setAbierto] = useState<string | null>(null);
	const [quitar, setQuitar] = useState<Exportado | null>(null);
	const cargar = useCallback(() => {
		api.exportados().then(setLista, avisarError);
	}, []);
	useEffect(cargar, [cargar]);
	const total = lista?.reduce((s, x) => s + x.mb, 0) ?? 0;

	return (
		<div className={comun.pagina}>
			<Cabecera titulo="Exportados">
				<button
					type="button"
					className="boton"
					onClick={() => api.abrirExportados().catch(avisarError)}
					data-ayuda="Abre en Windows la carpeta donde se guardan"
				>
					Abrir la carpeta
				</button>
			</Cabecera>
			<div className="rodillo">
				<main className={comun.main}>
					{lista?.length === 0 && (
						<p className="suave" style={{ margin: "30px auto", textAlign: "center" }}>
							Aquí saldrán tus mashups terminados. Se crean con «Exportar canción» o «Exportar vídeo», dentro de cada
							uno.
						</p>
					)}
					{lista && lista.length > 0 && (
						<section className={comun.seccion} aria-label="Exportados">
							<div className={comun.cabeceraSeccion}>
								<h2>Terminados</h2>
								<span className="suave">
									{lista.length === 1 ? "1 archivo" : `${lista.length} archivos`} · {tamanoTexto(total * 1e6)}
								</span>
							</div>
							<div className={css.lista}>
								{lista.map((x) => (
									<Fila
										key={x.archivo}
										x={x}
										abierto={abierto === x.archivo}
										alAbrir={() => setAbierto(abierto === x.archivo ? null : x.archivo)}
										alQuitar={() => setQuitar(x)}
									/>
								))}
							</div>
						</section>
					)}
				</main>
			</div>
			<BarraAyuda porDefecto="Pasa el ratón por encima de cualquier cosa y aquí verás para qué sirve." />
			<Ventana abierta={!!quitar} alCerrar={() => setQuitar(null)} titulo="¿Quitar este archivo?">
				<p style={{ margin: 0 }}>
					«{quitar?.archivo}» irá a la papelera de Windows, de donde lo puedes recuperar. El mashup no se toca.
				</p>
				<div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
					<button type="button" className="boton" onClick={() => setQuitar(null)}>
						Cancelar
					</button>
					<button
						type="button"
						className="primario"
						onClick={() => {
							const x = quitar!;
							setQuitar(null);
							// Se cierra antes: Windows no deja mover un archivo que se está oyendo
							setAbierto(null);
							setTimeout(
								() =>
									api
										.quitarExportado(x.archivo)
										.then(
											({ donde }) =>
												avisar(
													donde === "windows"
														? `«${x.archivo}» está en la papelera de Windows`
														: `«${x.archivo}» está en la carpeta «_papelera», dentro de la de exportados`,
												),
											avisarError,
										)
										.finally(cargar),
								150,
							);
						}}
					>
						Quitar
					</button>
				</div>
			</Ventana>
		</div>
	);
}

function Fila({
	x,
	abierto,
	alAbrir,
	alQuitar,
}: {
	x: Exportado;
	abierto: boolean;
	alAbrir: () => void;
	alQuitar: () => void;
}) {
	return (
		<div className={css.fila} data-abierta={abierto}>
			<div className={css.linea}>
				<button
					type="button"
					className={css.play}
					onClick={alAbrir}
					aria-label={abierto ? "Cerrar" : `Abrir ${x.archivo}`}
				>
					<IconoPlay sonando={abierto} />
				</button>
				<div className={css.nombre}>
					<strong title={x.archivo}>{x.archivo.replace(/\.[^.]+$/, "")}</strong>
					<span className="suave">
						{x.video ? "Vídeo" : x.archivo.toLowerCase().endsWith(".wav") ? "Canción sin pérdida" : "Canción"} ·{" "}
						{tamanoTexto(x.mb * 1e6)} · {cuando(x.fecha)}
					</span>
				</div>
				<button
					type="button"
					className="mini"
					onClick={() => api.abrirExportados(x.archivo).catch(avisarError)}
					title="Abre la carpeta con este archivo marcado, para mandarlo o copiarlo"
				>
					Ver en la carpeta
				</button>
				<button type="button" className="mini" onClick={alQuitar} title="Mandarlo a la papelera de Windows">
					Quitar
				</button>
			</div>
			{abierto && <Reproductor x={x} />}
		</div>
	);
}

/** Oír o ver un archivo terminado, con su barra para moverse. */
function Reproductor({ x }: { x: Exportado }) {
	const ref = useRef<HTMLVideoElement>(null);
	const [sonando, setSonando] = useState(false);
	const [ahora, setAhora] = useState(0);
	const [total, setTotal] = useState(0);
	const volumen = useAjustes((s) => s.volumen);
	useEffect(() => {
		if (ref.current) ref.current.volume = volumen;
	}, [volumen]);
	useEffect(() => {
		salida(); // el motor despierto: así el sonido sale por el mismo sitio que el resto
		const v = ref.current;
		if (!v) return;
		v.src = api.urlExportado(x.archivo);
		v.play().catch(() => {});
		// Sin `src`, el navegador suelta el archivo y Windows deja moverlo
		return () => {
			v.pause();
			v.removeAttribute("src");
			v.load();
		};
	}, [x.archivo]);
	const alternar = () => (ref.current?.paused ? ref.current.play().catch(avisarError) : ref.current?.pause());
	const f = total ? ahora / total : 0;
	return (
		<div className={css.reproductor}>
			{/* biome-ignore lint/a11y/useMediaCaption: música, sin diálogos que subtitular */}
			<video
				ref={ref}
				className={x.video ? css.video : "oculto"}
				onClick={alternar}
				onPlay={() => setSonando(true)}
				onPause={() => setSonando(false)}
				onTimeUpdate={(e) => setAhora(e.currentTarget.currentTime)}
				onLoadedMetadata={(e) => setTotal(e.currentTarget.duration)}
			/>
			<div className={css.mandos}>
				<button type="button" className="mini" onClick={alternar} aria-label={sonando ? "Pausa" : "Seguir"}>
					<IconoPlay sonando={sonando} />
				</button>
				<span className={css.tiempo}>{duracionTexto(ahora)}</span>
				<input
					type="range"
					min={0}
					max={1000}
					value={Math.round(f * 1000)}
					aria-label="Por dónde va"
					style={{ ["--relleno" as string]: `${f * 100}%` }}
					onChange={(e) => {
						if (ref.current && total) ref.current.currentTime = (Number(e.target.value) / 1000) * total;
					}}
				/>
				<span className={css.tiempo}>{duracionTexto(total)}</span>
			</div>
		</div>
	);
}
