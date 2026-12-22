// Abajo: el trozo elegido. Cómo entra y cómo sale, volumen, tono, partir, quitar y sus sugerencias.

import { formas } from "../../audio/plan";
import { NOMBRE_PIEZA } from "../../componentes/comunes";
import { Desplegable } from "../../componentes/Desplegable";
import { useProyecto } from "../../estado/proyecto";
import { pasoDeCompas } from "../../musica/rejilla";
import {
	buscarTrozo,
	EFECTOS,
	type Efecto,
	type Entrada,
	efectoDe,
	grupoDe,
	partirTrozo,
	quitarTrozo,
	type Salida,
	type Trozo,
	tonoDeCancion,
} from "../../proyecto/modelo";
import { useMontaje } from "./contexto";
import { enPalabras } from "./Fundidos";
import fcss from "./Fundidos.module.css";
import css from "./Montaje.module.css";
import { IconoBombilla, Sugerencias } from "./Sugerencias";

export const ENTRADAS: { id: Entrada; nombre: string; explica: string }[] = [
	{ id: "limpia", nombre: "Suave", explica: "Sube el volumen poco a poco. Va bien casi siempre." },
	{
		id: "filtro",
		nombre: "Filtro que se abre",
		explica: "Empieza apagado, como lejos, y se va abriendo. Ideal para que una voz entre poco a poco.",
	},
	{
		id: "graves",
		nombre: "Cambio de graves",
		explica: "Entra sin graves y los recupera a mitad del trozo, para que no choquen dos bajos.",
	},
	{ id: "golpe", nombre: "De golpe", explica: "Entra tal cual, en seco. Para cortes en el primer pulso." },
];

const SALIDAS: { id: Salida; nombre: string; explica: string }[] = [
	{ id: "suave", nombre: "Suave", explica: "Baja el volumen poco a poco. Evita el «clic» de cortar en seco." },
	{
		id: "largo",
		nombre: "Fundido largo",
		explica: "Se va apagando durante varios compases, para que la canción se vaya mientras entra otra.",
	},
	{
		id: "filtro",
		nombre: "Filtro que se cierra",
		explica: "Suena cada vez más apagado, como si se alejara. Ideal para sacar una voz sin que se note.",
	},
	{
		id: "eco",
		nombre: "Eco que se va",
		explica: "Lo último que suena se repite en ecos que se apagan solos, aunque el trozo ya haya acabado.",
	},
	{ id: "golpe", nombre: "De golpe", explica: "Se corta en seco en el último pulso. Para paradas con fuerza." },
	{
		id: "frenazo",
		nombre: "Frenazo",
		explica: "Se frena como un disco al pararlo con la mano: cada vez más lento y más grave.",
	},
	{
		id: "subida",
		nombre: "Subida",
		explica: "Pierde los graves poco a poco y crece la tensión, para que lo siguiente entre con más fuerza.",
	},
];

/** Cuánto puede durar una entrada o una salida, en pulsos (sin poner, lo normal de ese tipo). */
const LARGOS: { pulsos: number | undefined; nombre: string }[] = [
	{ pulsos: undefined, nombre: "Normal" },
	{ pulsos: 1, nombre: "1 pulso" },
	{ pulsos: 2, nombre: "2 pulsos" },
	{ pulsos: 4, nombre: "1 compás" },
	{ pulsos: 8, nombre: "2 compases" },
	{ pulsos: 16, nombre: "4 compases" },
];

/** Una fila: qué tipo de entrada o salida, cuánto dura y qué hace. */
function Forma<T extends string>({
	titulo,
	opciones,
	tipo,
	sinFundido,
	actual,
	normal,
	elegido,
	alCambiarTipo,
	alCambiarLargo,
}: {
	titulo: string;
	opciones: { id: T; nombre: string; explica: string }[];
	tipo: T;
	sinFundido: boolean;
	actual: number;
	normal: number;
	elegido: number | undefined;
	alCambiarTipo: (tipo: T) => void;
	alCambiarLargo: (pulsos: number | undefined) => void;
}) {
	const elegida = opciones.find((o) => o.id === tipo)!;
	// Si el trozo es corto, la duración se recorta: se dice la de verdad
	const fija = LARGOS.find((l) => l.pulsos !== undefined && l.pulsos === elegido);
	return (
		<div className={fcss.forma2}>
			<div className={fcss.fila}>
				<div className={fcss.etiqueta}>
					<span>{titulo}</span>
					<Desplegable
						valor={tipo}
						opciones={opciones.map((o) => ({ valor: o.id, nombre: o.nombre, explica: o.explica }))}
						alCambiar={alCambiarTipo}
						etiqueta={titulo}
					/>
				</div>
				<div className={fcss.etiqueta}>
					<span>Dura</span>
					<Desplegable
						valor={sinFundido ? null : fija ? String(fija.pulsos) : elegido !== undefined ? "propio" : "normal"}
						opciones={[
							...LARGOS.map((l) => ({
								valor: l.pulsos === undefined ? "normal" : String(l.pulsos),
								nombre: l.pulsos === undefined ? `Normal (${enPalabras(normal)})` : l.nombre,
							})),
							...(elegido !== undefined && !fija
								? [{ valor: "propio", nombre: enPalabras(elegido), explica: "La que has puesto con la bolita" }]
								: []),
						]}
						alCambiar={(v) => {
							if (v !== "propio") alCambiarLargo(v === "normal" ? undefined : Number(v));
						}}
						etiqueta={`Cuánto dura: ${titulo.toLowerCase()}`}
						desactivado={sinFundido}
					/>
				</div>
			</div>
			<p className={fcss.explica}>
				{elegida.explica}
				{!sinFundido && elegido !== undefined && Math.abs(actual - elegido) > 1e-6 && (
					<> El trozo es corto: dura {enPalabras(actual)}.</>
				)}
			</p>
		</div>
	);
}

export function PanelTrozo() {
	const proyecto = useProyecto((s) => s.proyecto)!;
	const seleccion = useProyecto((s) => s.seleccion);
	const { analisis, nombres, cabezal } = useMontaje();
	const r = seleccion ? buscarTrozo(proyecto, seleccion) : null;
	if (!r)
		return (
			<section aria-label="Trozo elegido" className={css.panelVacio}>
				<IconoBombilla />
				<span>
					Haz clic en un trozo de la línea de tiempo para cambiar cómo entra, su volumen y su tono. Aquí verás también
					las sugerencias para que encaje.
				</span>
			</section>
		);
	const { pista, trozo } = r;
	const grupo = grupoDe(proyecto, trozo.id);
	const a = analisis[pista.cancion];
	const paso = a ? pasoDeCompas(a.tempo, proyecto.tempo) : 1;
	const piezasGrupo = grupo.map((g) => NOMBRE_PIEZA[g.pista.pieza]);

	const cambiarGrupo = (nombre: string, receta: (t: Trozo) => void, juntar?: string) =>
		useProyecto.getState().cambiar(
			nombre,
			(d) => {
				for (const g of grupo) {
					const t = buscarTrozo(d, g.trozo.id)?.trozo;
					if (t) receta(t);
				}
			},
			juntar,
		);

	const c1 = Math.round(trozo.inicio / 4) + 1;
	const c2 = Math.round((trozo.inicio + trozo.duracion) / 4);
	const salidaTipo = trozo.salida ?? "golpe";
	const forma = formas(trozo);
	const p = cabezal();
	const puedePartir = p > trozo.inicio + 0.5 && p < trozo.inicio + trozo.duracion - 0.5;

	return (
		<section aria-label="Trozo elegido" className={css.panelTrozo}>
			<div className={css.bloque} style={{ gap: 4 }}>
				<div className={css.cabeceraBloque}>
					<span>Trozo elegido</span>
					<button
						type="button"
						className={css.cerrar}
						onClick={() => useProyecto.getState().seleccionar(null)}
						aria-label="Dejar de elegir este trozo"
						title="Cerrar (Esc)"
					>
						×
					</button>
				</div>
				<div style={{ fontWeight: 600 }}>
					{trozo.nombre ?? "Trozo"} · {nombres[pista.cancion]}
				</div>
				<div className="suave" style={{ fontSize: ".9em" }}>
					Compases {c1} a {c2} · {piezasGrupo.join(", ")}
				</div>
				<div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
					<button
						type="button"
						className="mini"
						disabled={!puedePartir}
						title={
							puedePartir ? "Parte el trozo donde está el cabezal" : "Pon el cabezal dentro del trozo para partirlo"
						}
						onClick={() => {
							const pulso = Math.round(p);
							useProyecto.getState().cambiar(`Partir en el compás ${Math.floor(pulso / 4) + 1}`, (d) => {
								for (const g of grupo) {
									const x = d.pistas.find((y) => y.id === g.pista.id);
									if (x) partirTrozo(x, g.trozo.id, pulso, paso);
								}
							});
						}}
					>
						Partir en el cabezal
					</button>
					<button
						type="button"
						className="mini"
						onClick={() => {
							useProyecto.getState().cambiar(`Quitar ${trozo.nombre ?? "trozo"}`, (d) => {
								for (const g of grupo) quitarTrozo(d, g.trozo.id);
							});
							useProyecto.getState().seleccionar(null);
						}}
					>
						Quitar <span className="tecla">Supr</span>
					</button>
				</div>
			</div>
			<div className={css.bloque} style={{ gap: 10 }}>
				<Forma
					titulo="Cómo entra"
					opciones={ENTRADAS}
					tipo={trozo.entrada}
					sinFundido={trozo.entrada === "golpe"}
					actual={forma.entrada}
					normal={formas({ ...trozo, largoEntrada: undefined }).entrada}
					elegido={trozo.largoEntrada}
					alCambiarTipo={(tipo) =>
						cambiarGrupo(`Entrada: ${ENTRADAS.find((e) => e.id === tipo)!.nombre.toLowerCase()}`, (t) => {
							t.entrada = tipo;
						})
					}
					alCambiarLargo={(pulsos) =>
						cambiarGrupo(`Entrada: ${pulsos ? enPalabras(pulsos) : "normal"}`, (t) => {
							t.largoEntrada = pulsos;
						})
					}
				/>
				<Forma
					titulo="Cómo sale"
					opciones={SALIDAS}
					tipo={salidaTipo}
					sinFundido={salidaTipo === "golpe"}
					actual={forma.salida}
					normal={formas({ ...trozo, largoSalida: undefined }).salida}
					elegido={trozo.largoSalida}
					alCambiarTipo={(tipo) =>
						cambiarGrupo(`Salida: ${SALIDAS.find((e) => e.id === tipo)!.nombre.toLowerCase()}`, (t) => {
							t.salida = tipo;
						})
					}
					alCambiarLargo={(pulsos) =>
						cambiarGrupo(`Salida: ${pulsos ? enPalabras(pulsos) : "normal"}`, (t) => {
							t.largoSalida = pulsos;
						})
					}
				/>
			</div>
			<div className={css.bloque} style={{ gap: 12 }}>
				<label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
					<span className="suave" style={{ fontSize: ".8em" }}>
						Volumen del trozo · <span className="numeros">{Math.round(trozo.volumen * 100)} %</span>
					</span>
					<input
						type="range"
						min={0}
						max={150}
						step={1}
						value={Math.round(trozo.volumen * 100)}
						style={{ ["--relleno" as string]: `${(trozo.volumen * 100) / 1.5}%` }}
						onChange={(e) =>
							cambiarGrupo("Volumen del trozo", (t) => (t.volumen = Number(e.target.value) / 100), `vol-${trozo.id}`)
						}
						className={css.rango}
					/>
				</label>
				<div style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 26 }}>
					<span className="suave" style={{ fontSize: ".8em", flex: 1 }}>
						{trozo.puntos?.length
							? `Línea de volumen: ${trozo.puntos.length} ${trozo.puntos.length === 1 ? "punto" : "puntos"}. Arrástralos en el trozo; clic derecho en uno lo quita.`
							: "Para que suba y baje dentro del trozo, pulsa «Volumen» arriba (o la V) y pon puntos."}
					</span>
					{trozo.puntos?.length ? (
						<button
							type="button"
							className="mini"
							onClick={() =>
								useProyecto.getState().cambiar("Quitar la línea de volumen", (d) => {
									const t = buscarTrozo(d, trozo.id)?.trozo;
									if (t) delete t.puntos;
								})
							}
							title="Quita todos los puntos: el trozo vuelve a sonar igual de principio a fin"
						>
							Quitar la línea
						</button>
					) : null}
				</div>
				<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
					<span
						className="suave"
						style={{ fontSize: ".8em", flex: 1 }}
						title={
							tonoDeCancion(proyecto, pista.cancion) !== 0
								? "Este afinado va por encima del tono de la canción entera, que se cambia arriba, en «Tono»"
								: "Afina solo este trozo. La canción entera se cambia arriba, en «Tono»"
						}
					>
						Tono
						{tonoDeCancion(proyecto, pista.cancion) !== 0 && (
							<>
								{" "}
								(canción {tonoDeCancion(proyecto, pista.cancion) > 0 ? "+" : ""}
								{tonoDeCancion(proyecto, pista.cancion)})
							</>
						)}
					</span>
					<button
						type="button"
						className="mini"
						aria-label="Bajar un semitono"
						disabled={trozo.tono <= -12}
						onClick={() => cambiarGrupo(`Afinar ${trozo.tono - 1}`, (t) => (t.tono -= 1))}
					>
						−
					</button>
					<span className="lcd numeros" style={{ minWidth: 80, justifyContent: "center" }}>
						{trozo.tono === 0 ? "Original" : `${trozo.tono > 0 ? "+" : ""}${trozo.tono}`}
					</span>
					<button
						type="button"
						className="mini"
						aria-label="Subir un semitono"
						disabled={trozo.tono >= 12}
						onClick={() => cambiarGrupo(`Afinar +${trozo.tono + 1}`, (t) => (t.tono += 1))}
					>
						+
					</button>
				</div>
				<Efectos
					trozo={trozo}
					alCambiar={(e, cuanto, juntar) =>
						cambiarGrupo(
							cuanto === 0
								? `Quitar ${NOMBRE_EFECTO[e].toLowerCase()}`
								: `${NOMBRE_EFECTO[e]} ${Math.round(cuanto * 100)} %`,
							(t) => {
								const ef = { ...(t.efectos ?? {}) };
								if (cuanto === 0) delete ef[e];
								else ef[e] = cuanto;
								t.efectos = Object.keys(ef).length ? ef : undefined;
							},
							juntar,
						)
					}
				/>
			</div>
			<Sugerencias trozo={trozo.id} />
		</section>
	);
}

const NOMBRE_EFECTO: Record<Efecto, string> = { eco: "Eco", sala: "Sala", radio: "Radio" };
const EXPLICA_EFECTO: Record<Efecto, string> = {
	eco: "Repite lo que suena, cada vez más bajo, al ritmo de la canción",
	sala: "Como si sonara en una sala grande: queda una cola que se apaga",
	radio: "Como si saliera de una radio pequeña: sin graves, sin brillo y algo rasposo",
};
const CUANTO_NORMAL = 0.5;

/** Eco, Sala y Radio del trozo: un botón cada uno y, si está puesto, cuánto. */
function Efectos({
	trozo,
	alCambiar,
}: {
	trozo: Trozo;
	alCambiar: (e: Efecto, cuanto: number, juntar?: string) => void;
}) {
	return (
		<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
			<span className="suave" style={{ fontSize: ".8em" }}>
				Efectos
			</span>
			<div style={{ display: "flex", gap: 6 }}>
				{EFECTOS.map((e) => {
					const cuanto = efectoDe(trozo, e);
					return (
						<button
							key={e}
							type="button"
							className="chip"
							aria-pressed={cuanto > 0}
							title={`${EXPLICA_EFECTO[e]}. ${cuanto > 0 ? "Haz clic para quitarlo" : "Haz clic para ponerlo"}`}
							onClick={() => alCambiar(e, cuanto > 0 ? 0 : CUANTO_NORMAL)}
						>
							{NOMBRE_EFECTO[e]}
						</button>
					);
				})}
			</div>
			{EFECTOS.filter((e) => efectoDe(trozo, e) > 0).map((e) => {
				const cuanto = efectoDe(trozo, e);
				return (
					<label key={e} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
						<span className="suave" style={{ fontSize: ".8em" }}>
							Cuánto {NOMBRE_EFECTO[e].toLowerCase()} · <span className="numeros">{Math.round(cuanto * 100)} %</span>
						</span>
						<input
							type="range"
							min={5}
							max={100}
							step={1}
							value={Math.round(cuanto * 100)}
							style={{ ["--relleno" as string]: `${Math.round(((cuanto * 100 - 5) / 95) * 100)}%` }}
							onChange={(ev) => alCambiar(e, Number(ev.target.value) / 100, `efecto-${e}-${trozo.id}`)}
							className={css.rango}
							aria-label={`Cuánto ${NOMBRE_EFECTO[e].toLowerCase()}`}
						/>
					</label>
				);
			})}
		</div>
	);
}
