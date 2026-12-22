// Exportar un vídeo del mashup: la mezcla en pantalla o una versión sencilla para redes, entero o un tramo.
// Se dibuja fotograma a fotograma (no se graba la pantalla): no pide permisos y sale a tempo aunque el ordenador vaya lento.
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api/cliente";
import { reproductor } from "../../audio/montaje";
import { sonarAviso } from "../../audio/motor";
import { Barra, Ventana } from "../../componentes/comunes";
import { useAjustes } from "../../estado/ajustes";
import { avisarError } from "../../estado/avisos";
import { useProyecto } from "../../estado/proyecto";
import { duracionProyecto, grupoDe, limpiarNombre } from "../../proyecto/modelo";
import { cargarLetras, leerPaleta } from "../../video/dibujo";
import { reloj, textoQuedan } from "../../video/escena";
import {
	type Avance,
	crearEscena,
	dibujar,
	type FormaVideo,
	grabarVideo,
	lecturaDeMuestra,
	puedeGrabar,
	type TipoVideo,
	tamanoVideo,
} from "../../video/grabar";
import { useMontaje } from "./contexto";
import css from "./VentanaVideo.module.css";

type Fase =
	| { tipo: "listo" }
	| { tipo: "grabando"; avance: Avance }
	| { tipo: "hecho"; archivo: string; mb: number; segundos: number };

export function VentanaVideo({ abierta, alCerrar }: { abierta: boolean; alCerrar: () => void }) {
	const proyecto = useProyecto((s) => s.proyecto)!;
	const seleccion = useProyecto((s) => s.seleccion);
	const { analisis, picos, nombres, colores, cabezal } = useMontaje();
	const enlace = useAjustes((s) => s.enlaceVideo);
	const calidad = useAjustes((s) => s.calidadVideo);
	const cambiarAjustes = useAjustes((s) => s.cambiar);
	const [tipo, setTipo] = useState<TipoVideo>("mezcla");
	const [forma, setForma] = useState<FormaVideo>("vertical");
	const [entero, setEntero] = useState(true);
	const [compasDesde, setCompasDesde] = useState(1);
	const [compasHasta, setCompasHasta] = useState(8);
	const [nombre, setNombre] = useState(limpiarNombre(proyecto.nombre));
	const [fase, setFase] = useState<Fase>({ tipo: "listo" });
	const [soporte, setSoporte] = useState<"mp4" | "convertir" | "no" | null>(null);
	const cancelar = useRef<AbortController | null>(null);

	const total = duracionProyecto(proyecto);
	const compases = Math.max(1, Math.ceil(total / 4));
	const sxp = 60 / proyecto.tempo;

	// Al abrir: el nombre del mashup y, si hay un trozo elegido, su tramo ya puesto
	// biome-ignore lint/correctness/useExhaustiveDependencies: solo al abrir la ventana
	useEffect(() => {
		if (!abierta) return;
		setNombre(limpiarNombre(proyecto.nombre));
		setFase({ tipo: "listo" });
		puedeGrabar().then(setSoporte, () => setSoporte("no"));
		const g = seleccion ? grupoDe(proyecto, seleccion) : [];
		if (g.length) {
			setCompasDesde(Math.floor(Math.min(...g.map((x) => x.trozo.inicio)) / 4) + 1);
			setCompasHasta(Math.ceil(Math.max(...g.map((x) => x.trozo.inicio + x.trozo.duracion)) / 4));
		} else {
			const desde = Math.min(compases, Math.floor(cabezal() / 4) + 1);
			setCompasDesde(desde);
			setCompasHasta(Math.min(compases, desde + 7));
		}
	}, [abierta]);

	const desde = Math.max(1, Math.min(compasDesde, compases));
	const hasta = Math.max(desde, Math.min(compasHasta, compases));
	const tramo = entero ? null : { desde: (desde - 1) * 4, hasta: hasta * 4 };
	const segundos = ((tramo ? tramo.hasta - tramo.desde : total) * sxp) | 0;
	const ocupado = fase.tipo === "grabando";

	const datos = useMemo(
		() => ({ proyecto, analisis, picos, nombres, colores }),
		[proyecto, analisis, picos, nombres, colores],
	);

	async function grabar() {
		const control = new AbortController();
		cancelar.current = control;
		reproductor.parar();
		try {
			setFase({ tipo: "grabando", avance: { fase: "sonido", f: 0 } });
			const v = await grabarVideo(
				datos,
				{ tipo, forma, tramo, enlace, calidad },
				(avance) => setFase({ tipo: "grabando", avance }),
				control.signal,
			);
			setFase({ tipo: "grabando", avance: { fase: "guardando" } });
			const r = await api.exportarVideo(v.wav, v.imagen, nombre.trim() || proyecto.nombre, v.fps, v.codigo);
			setFase({ tipo: "hecho", archivo: r.archivo, mb: r.mb, segundos: v.segundos });
			const { avisoSonido, abrirCarpeta } = useAjustes.getState();
			if (avisoSonido) sonarAviso();
			if (abrirCarpeta) await api.abrirExportados(r.archivo);
		} catch (e) {
			if (!control.signal.aborted) avisarError(e);
			setFase({ tipo: "listo" });
		} finally {
			cancelar.current = null;
		}
	}

	return (
		<Ventana abierta={abierta} alCerrar={() => !ocupado && alCerrar()} titulo="Exportar un vídeo" ancho={760}>
			{fase.tipo === "hecho" ? (
				<>
					<p style={{ margin: 0 }}>
						Listo: <strong>{fase.archivo}</strong> ({reloj(fase.segundos)}, {fase.mb.toLocaleString("es-ES")} MB), en la
						carpeta «exportados». Se puede subir tal cual a Instagram, TikTok, YouTube o WhatsApp.
					</p>
					<div className={css.botones}>
						<button type="button" className="boton" onClick={alCerrar}>
							Cerrar
						</button>
						<button
							type="button"
							className="primario"
							onClick={() => api.abrirExportados(fase.archivo).catch(avisarError)}
						>
							Abrir la carpeta
						</button>
					</div>
				</>
			) : (
				<>
					<fieldset className={css.grupo} disabled={ocupado}>
						<legend className={css.titulo}>Qué se ve</legend>
						<div className={css.tarjetas}>
							<Tarjeta
								elegida={tipo === "mezcla"}
								alElegir={() => setTipo("mezcla")}
								titulo="La mezcla en pantalla"
								texto="La línea de tiempo con la raya avanzando, los medidores y las luces, como la ves al escuchar."
							>
								<Muestra datos={datos} tipo="mezcla" forma={forma} enlace={enlace} pulso={tramo?.desde ?? cabezal()} />
							</Tarjeta>
							<Tarjeta
								elegida={tipo === "redes"}
								alElegir={() => setTipo("redes")}
								titulo="Versión sencilla para redes"
								texto="Los nombres de las canciones, cuál suena, unas barras que bailan con la música y tu web."
							>
								<Muestra datos={datos} tipo="redes" forma={forma} enlace={enlace} pulso={tramo?.desde ?? cabezal()} />
							</Tarjeta>
						</div>
					</fieldset>

					{tipo === "redes" && (
						<fieldset className={css.grupo} disabled={ocupado}>
							<legend className={css.titulo}>Forma</legend>
							<div className={css.fila} role="group" aria-label="Forma del vídeo">
								<button
									type="button"
									className="chip"
									aria-pressed={forma === "vertical"}
									onClick={() => setForma("vertical")}
								>
									De pie · para TikTok, Reels y Shorts
								</button>
								<button
									type="button"
									className="chip"
									aria-pressed={forma === "horizontal"}
									onClick={() => setForma("horizontal")}
								>
									Tumbado · para YouTube
								</button>
							</div>
						</fieldset>
					)}

					<fieldset className={css.grupo} disabled={ocupado}>
						<legend className={css.titulo}>Cuánto</legend>
						<div className={css.fila} role="group" aria-label="Cuánto se graba">
							<button type="button" className="chip" aria-pressed={entero} onClick={() => setEntero(true)}>
								Todo el mashup · {reloj(total * sxp)}
							</button>
							<button type="button" className="chip" aria-pressed={!entero} onClick={() => setEntero(false)}>
								Un tramo
							</button>
						</div>
						{!entero && (
							<div className={css.fila}>
								<label className={css.compas}>
									Del compás
									<input
										type="number"
										className="campo"
										min={1}
										max={compases}
										value={compasDesde}
										onChange={(e) => {
											// El final sigue al principio: se mantiene cuántos compases se graban
											const nuevo = Number(e.target.value) || 1;
											setCompasHasta((h) => Math.max(nuevo, h + nuevo - compasDesde));
											setCompasDesde(nuevo);
										}}
									/>
								</label>
								<label className={css.compas}>
									al
									<input
										type="number"
										className="campo"
										min={1}
										max={compases}
										value={compasHasta}
										onChange={(e) => setCompasHasta(Number(e.target.value) || 1)}
									/>
								</label>
								<span className="suave">
									{hasta - desde + 1} {hasta - desde + 1 === 1 ? "compás" : "compases"} · {reloj(segundos)}
								</span>
							</div>
						)}
					</fieldset>

					<fieldset className={css.grupo} disabled={ocupado}>
						<legend className={css.titulo}>Calidad</legend>
						<div className={css.fila} role="group" aria-label="Calidad del vídeo">
							<button
								type="button"
								className="chip"
								aria-pressed={calidad === "alta"}
								onClick={() => cambiarAjustes({ calidadVideo: "alta" })}
							>
								Alta
							</button>
							<button
								type="button"
								className="chip"
								aria-pressed={calidad === "ligera"}
								onClick={() => cambiarAjustes({ calidadVideo: "ligera" })}
							>
								Ligera
							</button>
							<span className="suave" style={{ fontSize: ".86em" }}>
								{calidad === "alta"
									? "La más nítida, también en pantallas grandes."
									: "Pesa un tercio menos y es más fácil de enviar; en el móvil casi no se nota."}
							</span>
						</div>
					</fieldset>

					<div className={css.dos}>
						<label className={css.campo}>
							<span className="suave">Tu web (sale en el vídeo; vacío para no ponerla)</span>
							<input
								value={enlace}
								onChange={(e) => cambiarAjustes({ enlaceVideo: e.target.value })}
								disabled={ocupado}
								className="campo"
								placeholder="denobo.bernat.lol"
							/>
						</label>
						<label className={css.campo}>
							<span className="suave">Nombre del archivo</span>
							<input value={nombre} onChange={(e) => setNombre(e.target.value)} disabled={ocupado} className="campo" />
						</label>
					</div>

					{ocupado ? (
						<div className={css.avance}>
							<span>{textoAvance(fase.avance)}</span>
							<Barra valor={valorAvance(fase.avance)} etiqueta="Progreso del vídeo" />
							<span className="suave" style={{ fontSize: ".86em" }}>
								Se dibuja fotograma a fotograma: si el ordenador va cargado tarda más, pero el sonido sale igual de a
								tempo.
							</span>
						</div>
					) : (
						<p className={`suave ${css.nota}`}>
							{soporte === "no"
								? "Este navegador no sabe crear vídeos. Abre el estudio con Chrome o Edge al día."
								: soporte === "convertir"
									? "Se guarda como MP4 (vale para Instagram, TikTok, YouTube y WhatsApp). Este navegador no sabe crear MP4 directamente: el estudio lo convierte al final, y tarda un poco más."
									: "Se guarda como MP4 (vale para Instagram, TikTok, YouTube y WhatsApp) en la carpeta «exportados». No hace falta dar ningún permiso."}
						</p>
					)}

					<div className={css.botones}>
						{ocupado ? (
							<button type="button" className="boton" onClick={() => cancelar.current?.abort()}>
								Cancelar
							</button>
						) : (
							<>
								<button type="button" className="boton" onClick={alCerrar}>
									Cerrar
								</button>
								<button type="button" className="primario" onClick={grabar} disabled={soporte === "no"}>
									Grabar vídeo
								</button>
							</>
						)}
					</div>
				</>
			)}
		</Ventana>
	);
}

function textoAvance(a: Avance): string {
	if (a.fase === "sonido") return "Mezclando el sonido…";
	if (a.fase === "imagen") {
		const cuenta = `Dibujando el vídeo: fotograma ${a.fotograma.toLocaleString("es-ES")} de ${a.total.toLocaleString("es-ES")}`;
		return a.quedan === null ? cuenta : `${cuenta} · ${textoQuedan(a.quedan)}`;
	}
	return "Juntando imagen y sonido en el MP4…";
}

function valorAvance(a: Avance): number {
	if (a.fase === "sonido") return a.f * 0.2;
	if (a.fase === "imagen") return 0.2 + a.f * 0.75;
	return 0.97;
}

function Tarjeta({
	elegida,
	alElegir,
	titulo,
	texto,
	children,
}: {
	elegida: boolean;
	alElegir: () => void;
	titulo: string;
	texto: string;
	children: React.ReactNode;
}) {
	return (
		<button type="button" className={css.tarjeta} aria-pressed={elegida} onClick={alElegir} aria-label={titulo}>
			<span className={css.muestra}>{children}</span>
			<span className={css.nombreTarjeta}>
				<span className="led" data-encendida={elegida} aria-hidden="true" />
				{titulo}
			</span>
			<span className={`suave ${css.textoTarjeta}`}>{texto}</span>
		</button>
	);
}

/** Cómo se verá el vídeo, en pequeño (con unas barras y medidores de muestra). */
function Muestra({
	datos,
	tipo,
	forma,
	enlace,
	pulso,
}: {
	datos: Parameters<typeof crearEscena>[0];
	tipo: TipoVideo;
	forma: FormaVideo;
	enlace: string;
	pulso: number;
}) {
	const ref = useRef<HTMLCanvasElement>(null);
	const { ancho, alto } = tamanoVideo({ tipo, forma });
	const altoMuestra = 176;
	const anchoMuestra = Math.round((altoMuestra * ancho) / alto);
	useEffect(() => {
		let vivo = true;
		cargarLetras().then(() => {
			const c = ref.current;
			const g = c?.getContext("2d");
			if (!vivo || !c || !g) return;
			const dpr = window.devicePixelRatio || 1;
			c.width = Math.round(anchoMuestra * dpr);
			c.height = Math.round(altoMuestra * dpr);
			const escena = crearEscena(datos, { tramo: null, enlace });
			const p = Math.min(Math.max(0, pulso), Math.max(0, escena.total - 0.01));
			dibujar(
				g,
				escena,
				{ tipo, forma },
				{ t: 0, pulso: p, lectura: lecturaDeMuestra() },
				leerPaleta(),
				c.width / ancho,
			);
		});
		return () => {
			vivo = false;
		};
	}, [datos, tipo, forma, enlace, pulso, ancho, anchoMuestra]);
	return (
		<canvas
			ref={ref}
			style={{ width: anchoMuestra, height: altoMuestra }}
			className={css.lienzo}
			aria-hidden="true"
			tabIndex={-1}
		/>
	);
}
