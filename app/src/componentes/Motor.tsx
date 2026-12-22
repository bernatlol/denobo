// Elegir con qué prepara Denobo las canciones (procesador o tarjeta NVIDIA) y ver cómo va su descarga.
import { useState } from "react";
import { api } from "../api/cliente";
import type { Motor, Partes } from "../api/tipos";
import { avisarError } from "../estado/avisos";
import { usePartes } from "../estado/partes";
import { guardarYa } from "../estado/proyecto";
import { faltaTexto, tamanoTexto } from "../textos";
import css from "./Motor.module.css";

const VERSIONES: { id: Motor; nombre: string; para: string; dice: string }[] = [
	{
		id: "procesador",
		nombre: "Ligera",
		para: "Para cualquier PC",
		dice: "Usa el procesador. Cada canción nueva tarda varios minutos en prepararse.",
	},
	{
		id: "nvidia",
		nombre: "Completa",
		para: "Para un PC con tarjeta NVIDIA",
		dice: "Usa la tarjeta gráfica: prepara cada canción mucho más rápido.",
	},
];

/** Lo que queda por bajar para usar ese motor. */
export const porBajar = (p: Partes, m: Motor) =>
	(p.partes[m].puesta ? 0 : p.partes[m].pesa) + (p.partes.modelos.puesta ? 0 : p.partes.modelos.pesa);

export function ElegirMotor() {
	const p = usePartes((s) => s.partes);
	const elegir = usePartes((s) => s.elegir);
	const pidiendo = usePartes((s) => s.pidiendo);
	const repetir = usePartes((s) => s.repetir);
	const [pedida, setPedida] = useState<Motor | null>(null);
	if (!p) return null;
	const mejor: Motor = p.tarjeta.sirve ? "nvidia" : "procesador";
	const bajando = p.descarga?.partes?.find((x): x is Motor => x !== "modelos") ?? null;
	const ocupado = !!p.descarga && p.descarga.paso !== "error";
	return (
		<div className={css.motor}>
			<div className={css.versiones}>
				{VERSIONES.map((v) => {
					const puesta = p.motor === v.id;
					const noVale = v.id === "nvidia" && !p.tarjeta.sirve;
					const baja = porBajar(p, v.id);
					return (
						<div key={v.id} className={css.version} data-puesta={puesta} data-no-vale={noVale}>
							<span className={css.nombre}>
								{v.nombre}
								{puesta ? (
									<span className={css.chapa} data-fuerte="true">
										La que tienes
									</span>
								) : (
									!p.motor && v.id === mejor && <span className={css.chapa}>Recomendada para tu PC</span>
								)}
							</span>
							<strong>{v.id === "nvidia" && p.tarjeta.nombre ? `Para tu ${p.tarjeta.nombre}` : v.para}</strong>
							<span className={css.dice}>{noVale ? p.tarjeta.por_que : v.dice}</span>
							<span className={css.peso}>Ocupa {tamanoTexto(p.partes[v.id].ocupa + p.partes.modelos.ocupa)}</span>
							{p.gestionable && !puesta && !noVale && (
								<button
									type="button"
									className={v.id === mejor ? "primario" : "boton"}
									disabled={ocupado || pidiendo}
									onClick={() => {
										setPedida(v.id);
										elegir(v.id);
									}}
								>
									{bajando === v.id && ocupado
										? "Descargando…"
										: pidiendo && pedida === v.id
											? "Un momento…"
											: `${p.motor ? "Cambiar a esta" : "Descargar"}${baja ? ` (${tamanoTexto(baja)})` : ""}`}
								</button>
							)}
						</div>
					);
				})}
			</div>
			<Descarga p={p} />
			{p.reiniciar && !ocupado && <Reiniciar cambia={p.motor !== p.en_marcha} />}
			{p.gestionable && p.motor && !p.reiniciar && !ocupado && (
				<p className={css.nota}>
					¿Denobo no consigue preparar las canciones?{" "}
					<button
						type="button"
						className="mini"
						disabled={pidiendo}
						onClick={repetir}
						title="Descarga otra vez el motor y los modelos que ya tienes, por si se ha estropeado algún archivo"
					>
						Volver a descargar
					</button>
				</p>
			)}
			{!p.gestionable && (
				<p className={css.nota}>
					En esta instalación viene todo dentro, así que no hay nada que descargar ni que cambiar.
				</p>
			)}
		</div>
	);
}

/** La barra de la descarga, con lo que falta. Si se corta, se sigue por donde iba. */
export function Descarga({ p }: { p: Partes }) {
	const { elegir, parar, tirar } = usePartes.getState();
	const d = p.descarga;
	if (!d)
		return p.a_medias > 0 ? (
			<div className={css.descarga}>
				<div className={css.fila}>
					<span>Hay {tamanoTexto(p.a_medias)} de una descarga sin terminar. Al volver a descargar, sigue por ahí.</span>
					<button type="button" className="mini" onClick={tirar}>
						Borrarlos
					</button>
				</div>
			</div>
		) : null;
	const motor = d.partes?.find((x): x is Motor => x !== "modelos") ?? p.motor;
	const que = d.parte === "modelos" ? "los modelos de IA" : "el motor de IA";
	const f = d.total ? d.hecho / d.total : 0;
	return (
		<div className={css.descarga} role="status" data-error={d.paso === "error"}>
			<div className={css.fila}>
				{d.paso === "error" ? (
					<span>{d.error}</span>
				) : (
					<span>
						<strong>
							{d.paso === "bajando" ? "Descargando" : d.paso === "comprobando" ? "Comprobando" : "Colocando"} {que}
						</strong>
						<span className={css.dice}>
							{d.paso === "bajando"
								? ` ${tamanoTexto(d.hecho)} de ${tamanoTexto(d.total)}${
										d.por_segundo
											? ` · ${tamanoTexto(d.por_segundo)} por segundo · ${faltaTexto((d.total - d.hecho) / d.por_segundo)}`
											: ""
									}`
								: d.paso === "comprobando"
									? " Que ha llegado entero y es el de sus autores"
									: " Ya casi está"}
						</span>
					</span>
				)}
				{d.paso === "error" ? (
					<button type="button" className="mini" onClick={() => motor && elegir(motor)}>
						Seguir
					</button>
				) : (
					<button type="button" className="mini" onClick={parar} title="Lo que ya ha bajado se guarda">
						Parar
					</button>
				)}
			</div>
			<div className="barra-progreso">
				<div style={{ width: `${f * 100}%` }} />
			</div>
			{d.paso !== "error" && <span className={css.dice}>Puedes seguir usando Denobo mientras tanto.</span>}
		</div>
	);
}

function Reiniciar({ cambia }: { cambia: boolean }) {
	const [yendo, setYendo] = useState(false);
	return (
		<div className={css.descarga}>
			<div className={css.fila}>
				<span>
					<strong>Ya está descargada.</strong>
					<span className={css.dice}>
						{" "}
						Se usa al volver a encender Denobo{cambia ? ", y entonces se borra la otra" : ""}.
					</span>
				</span>
				<button
					type="button"
					className="primario"
					disabled={yendo}
					onClick={async () => {
						setYendo(true);
						try {
							await guardarYa();
							await api.reiniciar();
						} catch (e) {
							avisarError(e);
							setYendo(false);
						}
					}}
				>
					{yendo ? "Reiniciando…" : "Reiniciar Denobo"}
				</button>
			</div>
		</div>
	);
}
