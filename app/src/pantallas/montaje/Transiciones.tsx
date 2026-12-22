// La fila de transiciones: un botón donde se juntan dos trozos. Al abrirlo se elige una, se oye al momento en bucle
// y se puede cambiar por otra o quitar. Cada elección es un solo paso del historial.
import { useEffect, useMemo, useRef, useState } from "react";
import { Desplegable } from "../../componentes/comunes";
import { usePrevia } from "../../estado/previa";
import { useProyecto } from "../../estado/proyecto";
import {
	type Junta,
	juntas,
	ponerTransicion,
	porQueNo,
	TRANSICIONES,
	type Transicion,
} from "../../musica/transiciones";
import { duracionProyecto, type Proyecto } from "../../proyecto/modelo";
import { useMontaje } from "./contexto";
import css from "./Transiciones.module.css";

const ANTES = 16; // pulsos que se oyen antes de la junta
const DESPUES = 12;

export function FilaTransiciones({ ancho, vista }: { ancho: number; vista: { desde: number; hasta: number } }) {
	const proyecto = useProyecto((s) => s.proyecto)!;
	const { analisis, zoom } = useMontaje();
	const lista = useMemo(() => juntas(proyecto, analisis), [proyecto, analisis]);
	// Mientras una está abierta su botón no se mueve, aunque la transición cambie los trozos
	const [abierta, setAbierta] = useState<Junta | null>(null);
	const botones = abierta ? [abierta, ...lista.filter((j) => Math.abs(j.pulso - abierta.pulso) > 16)] : lista;
	return (
		<div className={css.pista} style={{ width: ancho }}>
			{botones
				.filter((j) => j === abierta || (j.pulso >= vista.desde && j.pulso <= vista.hasta))
				.map((j) => (
					<Boton key={j.pulso} junta={j} x={j.pulso * zoom} abierto={j === abierta} alAbrir={setAbierta} />
				))}
		</div>
	);
}

function Boton({
	junta,
	x,
	abierto,
	alAbrir,
}: {
	junta: Junta;
	x: number;
	abierto: boolean;
	alAbrir: (j: Junta | null) => void;
}) {
	const compas = Math.floor(junta.pulso / 4) + 1;
	return (
		<div className={css.sitio} style={{ left: x }}>
			<Desplegable
				clase={css.boton}
				etiqueta={`Transición en el compás ${compas}`}
				titulo={`Transición en el compás ${compas}`}
				ancho={500}
				abierto={abierto}
				alCambiar={(si) => {
					alAbrir(si ? junta : null);
					if (!si) usePrevia.getState().parar();
				}}
				boton={<IconoJunta />}
			>
				<Elegir junta={junta} compas={compas} />
			</Desplegable>
		</div>
	);
}

function Elegir({ junta, compas }: { junta: Junta; compas: number }) {
	const { analisis } = useMontaje();
	// El mashup como estaba al abrir: cada opción se pone sobre él, no encima de la anterior
	const inicial = useRef<Proyecto>(useProyecto.getState().proyecto!).current;
	const [elegida, setElegida] = useState<Transicion | null>(null);
	const quien = usePrevia((s) => s.quien);
	const clave = `transicion-${junta.pulso}`;
	const zona = {
		desde: Math.max(0, junta.pulso - ANTES),
		hasta: Math.min(duracionProyecto(inicial), junta.pulso + DESPUES),
	};
	const oir = () => usePrevia.getState().oir(clave, zona);
	const enBucle = quien === clave;
	useEffect(() => () => usePrevia.getState().parar(), []);

	/** Deshace la que se haya puesto aquí, si sigue siendo lo último que se ha hecho. */
	function volver() {
		const s = useProyecto.getState();
		if (elegida && s.historia.at(-1)?.antes === inicial) s.deshacer();
	}
	function elegir(t: Transicion | null) {
		volver();
		setElegida(t);
		if (t)
			useProyecto
				.getState()
				.cambiar(`${TRANSICIONES.find((x) => x.id === t)!.nombre} en el compás ${compas}`, (d) =>
					ponerTransicion(d as Proyecto, analisis, junta, t),
				);
		oir();
	}

	return (
		<div className={css.elegir}>
			<p className="suave">Haz clic en una y la oyes al momento. Puedes probarlas todas: solo se queda la última.</p>
			<div className={css.lista}>
				<button type="button" className={css.opcion} aria-pressed={!elegida} onClick={() => elegir(null)}>
					<strong>Como está</strong>
					<span className="suave">Sin transición, para comparar.</span>
				</button>
				{TRANSICIONES.map((t) => {
					const no = porQueNo(inicial, analisis, junta, t.id);
					return (
						<button
							key={t.id}
							type="button"
							className={css.opcion}
							aria-pressed={elegida === t.id}
							disabled={!!no}
							onClick={() => elegir(t.id)}
						>
							<strong>{t.nombre}</strong>
							<span className="suave">{no ?? t.explica}</span>
						</button>
					);
				})}
			</div>
			<div className={css.pie}>
				<button type="button" className="mini" onClick={() => (enBucle ? usePrevia.getState().parar() : oir())}>
					{enBucle ? "Parar" : "Escuchar otra vez"}
				</button>
				<span className="suave">Si luego no te convence, Ctrl Z la quita.</span>
			</div>
		</div>
	);
}

function IconoJunta() {
	return (
		<svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true">
			<path d="M1 2.5c6 0 8 7 14 7M1 9.5c6 0 8-7 14-7" fill="none" stroke="currentColor" strokeWidth="1.8" />
		</svg>
	);
}
