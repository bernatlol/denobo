// Sugerencias para el trozo elegido. Nada se cambia solo: cada una tiene su botón y se pueden ocultar.
import { produce } from "immer";
import { useEffect, useMemo, useState } from "react";
import { duracionEntrada } from "../../audio/plan";
import { IconoPlay } from "../../componentes/comunes";
import { usePrevia } from "../../estado/previa";
import { useProyecto } from "../../estado/proyecto";
import { type Sugerencia, sugerencias } from "../../musica/sugerencias";
import { buscarTrozo, finDe, grupoDe, type Proyecto } from "../../proyecto/modelo";
import { useMontaje } from "./contexto";
import css from "./Montaje.module.css";

type Hecha = { tipo: string; titulo: string; texto: string };

export function Sugerencias({ trozo }: { trozo: string }) {
	const proyecto = useProyecto((s) => s.proyecto)!;
	const { analisis, nombres } = useMontaje();
	const [hechas, setHechas] = useState<Hecha[]>([]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: se vacía al elegir otro trozo
	useEffect(() => {
		setHechas([]);
		return () => usePrevia.getState().parar();
	}, [trozo]);

	const lista = useMemo(() => sugerencias(proyecto, trozo, analisis, nombres), [proyecto, trozo, analisis, nombres]);
	const grupo = grupoDe(proyecto, trozo).map((g) => g.trozo.id);
	const ignorada = grupo.some((id) => proyecto.ignoradas.includes(id));
	const pendientes = lista.filter((s) => !hechas.some((h) => h.tipo === s.tipo));

	function aplicar(s: Sugerencia) {
		usePrevia.getState().parar();
		useProyecto.getState().cambiar(s.paso, s.aplicar);
		setHechas((h) => [...h, { tipo: s.tipo, titulo: s.titulo, texto: s.hecho }]);
	}
	function aplicarTodo() {
		// Una por una, recalculando: aplicar una puede cambiar las demás (p. ej. el sitio)
		const aplicadas: Hecha[] = [];
		for (const tipo of ["velocidad", "sitio", "tono", "volumen", "pisan"] as const) {
			const p = useProyecto.getState().proyecto!;
			const s = sugerencias(p, trozo, analisis, nombres).find((x) => x.tipo === tipo);
			if (!s) continue;
			useProyecto.getState().cambiar(s.paso, s.aplicar);
			aplicadas.push({ tipo: s.tipo, titulo: s.titulo, texto: s.hecho });
		}
		setHechas((h) => [...h, ...aplicadas]);
	}
	function ignorar(si: boolean) {
		useProyecto.getState().cambiar(si ? "Ocultar sugerencias" : "Ver sugerencias", (d) => {
			d.ignoradas = si
				? [...d.ignoradas, ...grupo.filter((id) => !d.ignoradas.includes(id))]
				: d.ignoradas.filter((id) => !grupo.includes(id));
		});
	}

	return (
		<section className={css.sugerencias} aria-label="Sugerencias">
			<div className={css.cabeceraBloque}>
				<IconoBombilla />
				<span>Sugerencias</span>
				{!ignorada && pendientes.length > 0 && (
					<span className="etq" style={{ marginLeft: "auto" }}>
						{pendientes.length === 1 ? "1 por mirar" : `${pendientes.length} por mirar`}
					</span>
				)}
			</div>
			{ignorada ? (
				<div className={css.sugerencia}>
					<p style={{ margin: 0 }} className="suave">
						Las has ocultado para este trozo. Se queda como lo dejaste.
					</p>
					<button type="button" className="mini" style={{ alignSelf: "flex-start" }} onClick={() => ignorar(false)}>
						Volver a verlas
					</button>
				</div>
			) : (
				<>
					{hechas.map((h) => (
						<div key={h.tipo} className={css.sugerencia} data-hecha="">
							<p style={{ margin: 0, display: "flex", gap: 8, alignItems: "flex-start" }}>
								<IconoHecho />
								<span>{h.texto}</span>
							</p>
						</div>
					))}
					{pendientes.map((s) => (
						<div key={s.tipo} className={css.sugerencia}>
							<div className={css.tituloSug}>{s.titulo}</div>
							<p style={{ margin: 0 }}>{s.texto}</p>
							<AntesDespues trozo={trozo} s={s} />
							<button type="button" className="mini" style={{ alignSelf: "flex-start" }} onClick={() => aplicar(s)}>
								{s.boton}
							</button>
						</div>
					))}
					{pendientes.length === 0 && hechas.length === 0 && (
						<p className="suave" style={{ margin: 0 }}>
							Este trozo encaja bien. No hay nada que sugerir.
						</p>
					)}
					{pendientes.length > 0 && (
						<div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
							{pendientes.length > 1 && (
								<button type="button" className="mini" data-fuerte="" onClick={aplicarTodo}>
									Aplicar todas
								</button>
							)}
							<button type="button" className="mini" onClick={() => ignorar(true)}>
								Ocultar
							</button>
						</div>
					)}
				</>
			)}
		</section>
	);
}

/** Cuánto se oye al comparar: cuatro compases */
const LARGO_COMPARAR = 16;

/** Escuchar el trozo como está y como quedaría, antes de aceptar la sugerencia. */
function AntesDespues({ trozo, s }: { trozo: string; s: Sugerencia }) {
	const quien = usePrevia((x) => x.quien);
	function oir(cual: "antes" | "despues") {
		const clave = `${trozo}|${s.tipo}|${cual}`;
		if (quien === clave) return usePrevia.getState().parar();
		const p = useProyecto.getState().proyecto!;
		const con = cual === "despues" ? produce(p, s.aplicar) : p;
		const t = buscarTrozo(con, trozo)?.trozo;
		if (!t) return;
		const desde = t.inicio + (cuerpo(p, trozo) ?? 0);
		usePrevia.getState().oir(clave, { desde, hasta: Math.min(finDe(t), desde + LARGO_COMPARAR) }, con);
	}
	const boton = (cual: "antes" | "despues", texto: string) => {
		const suena = quien === `${trozo}|${s.tipo}|${cual}`;
		return (
			<button
				type="button"
				className="mini"
				aria-pressed={suena}
				onClick={() => oir(cual)}
				title={
					suena ? "Parar" : cual === "antes" ? "Escucharlo como está ahora" : "Escucharlo con el cambio, sin ponerlo"
				}
			>
				<IconoPlay sonando={suena} /> {texto}
			</button>
		);
	};
	return (
		<div className={css.grupoBotones}>
			{boton("antes", "Antes")}
			{boton("despues", "Después")}
		</div>
	);
}

/** Pulsos del trozo que es mejor saltarse para comparar: si entra poco a poco, se oye cuando ya ha entrado. */
function cuerpo(p: Proyecto, id: string): number | null {
	const t = buscarTrozo(p, id)?.trozo;
	if (!t) return null;
	const entrada = duracionEntrada(t);
	return entrada > 2 && t.duracion - entrada >= 8 ? Math.floor(entrada / 4) * 4 : 0;
}

export function IconoBombilla() {
	return (
		<svg
			width="16"
			height="16"
			viewBox="0 0 18 18"
			fill="none"
			stroke="var(--acento)"
			strokeWidth="1.8"
			strokeLinecap="round"
			aria-hidden="true"
		>
			<path d="M9 2a5 5 0 0 0-3 9v2h6v-2a5 5 0 0 0-3-9zM7 16h4" />
		</svg>
	);
}

function IconoHecho() {
	return (
		<svg
			width="18"
			height="18"
			viewBox="0 0 18 18"
			fill="none"
			stroke="var(--bien)"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			style={{ flex: "none", marginTop: 1 }}
		>
			<path d="M3.5 9.5l3.5 3.5 7.5-8" />
		</svg>
	);
}
