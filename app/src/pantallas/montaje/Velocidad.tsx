// Velocidad del mashup: a la vista, con lo que le pasa a cada canción y tres velocidades a un clic.
import { useEffect, useState } from "react";
import { Desplegable } from "../../componentes/comunes";
import { useProyecto } from "../../estado/proyecto";
import {
	nivelCambio,
	numero,
	opcionesVelocidad,
	peorCambio,
	redondearTempo,
	SE_NOTA_MUCHO,
	textoCambio,
	velocidades,
} from "../../musica/velocidad";
import { useMontaje } from "./contexto";
import css from "./Montaje.module.css";

const MIN = 40;
const MAX = 250;

export function poner(tempo: number) {
	const t = Math.min(MAX, Math.max(MIN, redondearTempo(tempo)));
	const p = useProyecto.getState().proyecto;
	if (!p || Math.abs(p.tempo - t) < 0.01) return;
	useProyecto.getState().cambiar(`Velocidad a ${numero(t)}`, (d) => {
		d.tempo = t;
	});
}

export function Velocidad() {
	const proyecto = useProyecto((s) => s.proyecto)!;
	const { analisis, nombres, colores } = useMontaje();
	const peor = peorCambio(proyecto, analisis);
	const nivel = nivelCambio(peor);

	return (
		<Desplegable
			titulo="Velocidad del mashup"
			clase={`boton ${css.botonVelocidad}`}
			ancho={400}
			etiqueta={`Velocidad: ${numero(proyecto.tempo)} pulsos por minuto. Cambiarla`}
			boton={
				<>
					<span className={css.punto} data-nivel={nivel} aria-hidden="true" />
					<span className="suave">Velocidad</span>
					<strong className={`lcd numeros ${css.lcdVelocidad}`}>{numero(proyecto.tempo)}</strong>
					<span aria-hidden="true" className="suave">
						▾
					</span>
				</>
			}
		>
			<PanelVelocidad proyecto={proyecto} analisis={analisis} nombres={nombres} colores={colores} peor={peor} />
		</Desplegable>
	);
}

function PanelVelocidad({
	proyecto,
	analisis,
	nombres,
	colores,
	peor,
}: {
	proyecto: NonNullable<ReturnType<typeof useProyecto.getState>["proyecto"]>;
	analisis: ReturnType<typeof useMontaje>["analisis"];
	nombres: Record<string, string>;
	colores: Record<string, string>;
	peor: number;
}) {
	const [texto, setTexto] = useState(numero(proyecto.tempo));
	useEffect(() => setTexto(numero(proyecto.tempo)), [proyecto.tempo]);
	const vs = velocidades(proyecto, analisis);
	const opciones = opcionesVelocidad(proyecto, analisis, nombres);
	const medio = opciones.find((o) => o.titulo === "A medio camino");

	function confirmar() {
		const n = Number(texto.replace(",", "."));
		if (Number.isFinite(n) && n > 0) poner(n);
		else setTexto(numero(proyecto.tempo));
	}

	return (
		<div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
			<p className="suave" style={{ margin: 0, fontSize: ".9em" }}>
				Todas las canciones del mashup van a esta velocidad. Se cuenta en pulsos por minuto (lo que los DJ llaman BPM).
				Si una canción va mucho más rápida o más lenta de lo normal, sobre todo su voz suena rara.
			</p>
			<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
				<button type="button" className="mini" aria-label="Más lento" onClick={() => poner(proyecto.tempo - 1)}>
					−
				</button>
				<input
					className={css.campoNumero}
					inputMode="decimal"
					aria-label="Velocidad en pulsos por minuto"
					value={texto}
					onChange={(e) => setTexto(e.target.value)}
					onBlur={confirmar}
					onKeyDown={(e) => {
						if (e.key === "Enter") confirmar();
					}}
				/>
				<button type="button" className="mini" aria-label="Más rápido" onClick={() => poner(proyecto.tempo + 1)}>
					+
				</button>
				<span className="suave" style={{ fontSize: ".9em" }}>
					pulsos por minuto
				</span>
			</div>

			<ul className={css.listaVelocidades}>
				{vs.map((v) => {
					const nivel = nivelCambio(v.cambio);
					return (
						<li key={v.id}>
							<span className={css.punto} style={{ background: colores[v.id] }} aria-hidden="true" />
							<span className={css.recortar} style={{ flex: 1 }}>
								<strong>{nombres[v.id]}</strong>
								<span className="suave"> · normal {numero(Math.round(v.normal * 2) / 2)}</span>
							</span>
							<span className={css.cambio} data-nivel={nivel}>
								{textoCambio(v.cambio)}
							</span>
						</li>
					);
				})}
			</ul>

			{opciones.length > 0 && (
				<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
					<span className="suave" style={{ fontSize: ".8em" }}>
						Ponerlo a…
					</span>
					<div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
						{opciones.map((o) => (
							<button
								key={o.titulo}
								type="button"
								className="chip"
								aria-pressed={Math.abs(o.tempo - proyecto.tempo) < 0.3}
								onClick={() => poner(o.tempo)}
								title={`Con esta velocidad, la canción que más cambia lo hace un ${Math.round(o.peor * 100)} %`}
							>
								{o.titulo} · <span className="numeros">{numero(o.tempo)}</span>
								{o.recomendada && <span className={css.recomendada}>la mejor</span>}
							</button>
						))}
					</div>
				</div>
			)}

			{medio && medio.peor >= SE_NOTA_MUCHO && (
				<p className={css.avisoVelocidad}>
					Estas canciones van a velocidades muy distintas. Incluso a medio camino, una cambia un{" "}
					{Math.round(medio.peor * 100)} % y su voz se notará algo distinta. Suena mejor con trozos cortos, o con
					canciones de velocidad parecida.
				</p>
			)}
			{peor < 0.04 && vs.length > 1 && (
				<p className="suave" style={{ margin: 0, fontSize: ".9em" }}>
					Así ninguna canción cambia casi nada: suenan naturales.
				</p>
			)}
		</div>
	);
}
