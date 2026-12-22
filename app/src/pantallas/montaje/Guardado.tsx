// Que se vea que la mezcla está a salvo: se guarda sola, y se puede sacar una copia en un archivo aparte.
import { Desplegable } from "../../componentes/comunes";
import { avisar, avisarError } from "../../estado/avisos";
import { useProyecto } from "../../estado/proyecto";
import { archivoDeProyecto, guardarCopia } from "../../proyecto/archivo";
import { useMontaje } from "./contexto";
import css from "./Montaje.module.css";

export async function sacarCopia(nombres: Record<string, string>): Promise<void> {
	const p = useProyecto.getState().proyecto;
	if (!p) return;
	try {
		const r = await guardarCopia(archivoDeProyecto(p, nombres), p.nombre);
		if (r)
			avisar(`Copia guardada ${r.donde}: ${r.archivo}. Se abre desde la Biblioteca, con «Abrir una copia».`, {
				ms: 9000,
			});
	} catch (e) {
		avisarError(e);
	}
}

export function EstadoGuardado() {
	const guardado = useProyecto((s) => s.guardado);
	const { nombres } = useMontaje();
	const texto = guardado === "guardando" ? "Guardando…" : guardado === "error" ? "Sin guardar" : "Guardado";
	return (
		<Desplegable
			clase={`mini ${css.estadoGuardado}`}
			titulo="Tu mezcla está a salvo"
			ancho={380}
			etiqueta={`${texto}. Más información`}
			boton={
				<>
					<span className={css.puntoGuardado} data-estado={guardado} aria-hidden="true" />
					<span className="etq2">{texto}</span>
				</>
			}
		>
			{(cerrar) => (
				<div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
					{guardado === "error" ? (
						<p style={{ margin: 0 }} className="peligro">
							El último cambio no se ha podido guardar. Mira que el estudio siga abierto (la ventana negra del
							servidor). En cuanto vuelva, se guarda al siguiente cambio.
						</p>
					) : (
						<p style={{ margin: 0 }}>
							<strong>No tienes que pulsar nada:</strong> cada cambio se guarda solo en tu PC al momento, y cada 5
							minutos se guarda además una versión para poder volver atrás.
						</p>
					)}
					<p className="suave" style={{ margin: 0, fontSize: ".9em" }}>
						Si quieres un archivo aparte (para guardarlo en otro sitio, o tenerlo a mano y seguir otro día), saca una
						copia. Se abre desde la Biblioteca, con «Abrir una copia».
					</p>
					<button
						type="button"
						className="boton"
						style={{ alignSelf: "flex-start" }}
						onClick={() => {
							cerrar();
							void sacarCopia(nombres);
						}}
					>
						Guardar una copia… <span className="tecla">Ctrl S</span>
					</button>
				</div>
			)}
		</Desplegable>
	);
}
