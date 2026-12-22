// Tono del mashup: si las canciones encajan, cuánto se mueve cada una entera, y tres tonos a un clic
// (el de una, el de la otra o a medio camino). El afinado de cada trozo sigue aparte, por encima.
import { useEffect } from "react";
import { reproductor } from "../../audio/montaje";
import { Desplegable, IconoPlay } from "../../componentes/comunes";
import { usePrevia } from "../../estado/previa";
import { useProyecto } from "../../estado/proyecto";
import {
	encajanTodas,
	estaEn,
	limpiarTonos,
	nivelSemitonos,
	nombreClave,
	opcionesTono,
	textoSemitonos,
	tonosCanciones,
} from "../../musica/tonoMashup";
import { duracionProyecto, finDe, type Proyecto } from "../../proyecto/modelo";
import { useMontaje } from "./contexto";
import css from "./Montaje.module.css";

const MAX = 6;

function ponerTonos(paso: string, tonos: Record<string, number>) {
	const p = useProyecto.getState().proyecto;
	if (!p || estaEn(p, tonos)) return;
	useProyecto.getState().cambiar(paso, (d) => {
		d.tonos = limpiarTonos(tonos);
	});
}

function moverCancion(p: Proyecto, id: string, nombre: string, s: number) {
	const tonos = { ...(p.tonos ?? {}), [id]: Math.max(-MAX, Math.min(MAX, s)) };
	ponerTonos(`Tono de ${nombre}: ${s === 0 ? "el suyo" : `${s > 0 ? "+" : ""}${s}`}`, tonos);
}

export function Tono() {
	const proyecto = useProyecto((s) => s.proyecto)!;
	const { analisis } = useMontaje();
	const ts = tonosCanciones(proyecto, analisis);
	if (ts.length < 2) return null;
	const encajan = encajanTodas(proyecto, analisis);
	const movido = Math.max(...ts.map((t) => Math.abs(t.semitonos)));
	const nivel = !encajan ? "mucho" : nivelSemitonos(movido);

	return (
		<Desplegable
			titulo="Tono del mashup"
			clase={`boton ${css.botonVelocidad}`}
			ancho={460}
			etiqueta={`Tono: las canciones ${encajan ? "encajan" : "chocan"}. Cambiarlo`}
			boton={
				<>
					<span className={css.punto} data-nivel={nivel} aria-hidden="true" />
					<span className="suave">Tono</span>
					<strong className={`lcd ${css.lcdVelocidad}`}>{encajan ? "Encajan" : "Chocan"}</strong>
					<span aria-hidden="true" className="suave">
						▾
					</span>
				</>
			}
		>
			<PanelTono proyecto={proyecto} encajan={encajan} />
		</Desplegable>
	);
}

/** Cuánto se oye al probar un tono: cuatro compases */
const LARGO_OIR = 16;

/** El sitio donde mejor se nota el tono: donde suenan más canciones a la vez con voz, bajo o melodía. */
function dondeSeNota(p: Proyecto, raya: number): number {
	let mejor = 0;
	let puntos = -1;
	for (let x = 0; x < duracionProyecto(p); x += 8) {
		const suenan = new Set<string>();
		for (const pista of p.pistas)
			if (!pista.silenciada && pista.pieza !== "bateria")
				if (pista.trozos.some((t) => t.inicio <= x && finDe(t) >= x + LARGO_OIR)) suenan.add(pista.cancion);
		// A igualdad, lo más cerca de la raya
		const n = suenan.size - Math.abs(x - raya) / 1e4;
		if (n > puntos) {
			puntos = n;
			mejor = x;
		}
	}
	return mejor;
}

/** Oír el mashup con otro tono sin ponerlo. */
function BotonOir({ clave, tonos, texto }: { clave: string; tonos: Record<string, number>; texto?: string }) {
	const suena = usePrevia((s) => s.quien === clave);
	function oir() {
		if (suena) return usePrevia.getState().parar();
		const p = useProyecto.getState().proyecto!;
		const zona = usePrevia.getState().zona;
		const desde = zona?.desde ?? dondeSeNota(p, reproductor.pulsoActual());
		usePrevia.getState().oir(clave, { desde, hasta: desde + LARGO_OIR }, { ...p, tonos: limpiarTonos(tonos) });
	}
	return (
		<button
			type="button"
			className="chip"
			aria-pressed={suena}
			onClick={oir}
			aria-label={texto ? undefined : "Oírlo así, sin ponerlo"}
			title={suena ? "Parar" : texto ? "Oír el tono que tiene ahora" : "Oírlo así, sin ponerlo"}
		>
			<IconoPlay sonando={suena} /> {texto}
		</button>
	);
}

function PanelTono({ proyecto, encajan }: { proyecto: Proyecto; encajan: boolean }) {
	const { analisis, nombres, colores } = useMontaje();
	const ts = tonosCanciones(proyecto, analisis);
	const opciones = opcionesTono(proyecto, analisis, nombres);
	useEffect(() => () => usePrevia.getState().parar(), []);

	return (
		<div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
			<p className="suave" style={{ margin: 0, fontSize: ".9em" }}>
				Cada canción está en un tono (la nota en la que «descansa»). Si dos tonos no encajan, al sonar juntas desafinan.
				Aquí mueves canciones enteras, más agudas o más graves, sin cambiar su velocidad.
			</p>

			<ul className={css.listaVelocidades}>
				{ts.map((t) => {
					const nombre = nombres[t.id] ?? "Canción";
					return (
						<li key={t.id}>
							<span className={css.punto} style={{ background: colores[t.id] }} aria-hidden="true" />
							<span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
								<strong className={css.recortar}>{nombre}</strong>
								<span className={`suave ${css.recortar}`} style={{ fontSize: ".85em" }}>
									{nombreClave(t.original)}
									{t.semitonos !== 0 && <> → {nombreClave(t.ahora)}</>}
								</span>
							</span>
							<span
								className={css.cambio}
								data-nivel={nivelSemitonos(t.semitonos)}
								title={`${nombre}: ${textoSemitonos(t.semitonos)}`}
							>
								{t.semitonos === 0
									? "su tono"
									: `${t.semitonos > 0 ? "+" : "−"}${Math.abs(t.semitonos)} ${t.semitonos > 0 ? "más agudo" : "más grave"}`}
							</span>
							<span style={{ display: "flex", gap: 4 }}>
								<button
									type="button"
									className="mini"
									aria-label={`Bajar ${nombre} un semitono`}
									title="Un semitono más grave"
									disabled={t.semitonos <= -MAX}
									onClick={() => moverCancion(proyecto, t.id, nombre, t.semitonos - 1)}
								>
									−
								</button>
								<button
									type="button"
									className="mini"
									aria-label={`Subir ${nombre} un semitono`}
									title="Un semitono más agudo"
									disabled={t.semitonos >= MAX}
									onClick={() => moverCancion(proyecto, t.id, nombre, t.semitonos + 1)}
								>
									+
								</button>
							</span>
						</li>
					);
				})}
			</ul>

			{opciones.length > 0 && (
				<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
					<span className="suave" style={{ fontSize: ".8em" }}>
						Ponerlo…
					</span>
					<div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
						<BotonOir clave="tono-ahora" tonos={proyecto.tonos ?? {}} texto="Oír como está" />
						{opciones.map((o) => (
							<span key={o.titulo} className={css.grupoBotones}>
								<BotonOir clave={`tono-${o.titulo}`} tonos={o.tonos} />
								<button
									type="button"
									className="chip"
									aria-pressed={estaEn(proyecto, o.tonos)}
									onClick={() => ponerTonos(o.titulo, o.tonos)}
									title={ts
										.map((t) => `${nombres[t.id] ?? "Canción"}: ${textoSemitonos(o.tonos[t.id] ?? 0)}`)
										.join(" · ")}
								>
									{o.titulo}
									{o.recomendada && <span className={css.recomendada}>la mejor</span>}
								</button>
							</span>
						))}
					</div>
				</div>
			)}

			{encajan ? (
				<p className="suave" style={{ margin: 0, fontSize: ".9em" }}>
					Así encajan: no desafinan al sonar juntas.
				</p>
			) : (
				<p className={css.avisoVelocidad}>
					Así chocan: si suenan a la vez (sobre todo dos voces o una voz con una melodía), desafinan. Elige una de las
					opciones de arriba.
				</p>
			)}
			{ts.some((t) => Math.abs(t.semitonos) >= 4) && (
				<p className="suave" style={{ margin: 0, fontSize: ".9em" }}>
					Mover una canción 4 semitonos o más se nota, sobre todo en la voz.
				</p>
			)}
		</div>
	);
}
