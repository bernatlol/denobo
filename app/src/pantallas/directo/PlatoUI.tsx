// Un plato en pantalla: onda con sus partes, piezas, saltos, efectos y la sugerencia de igualar.
import { useEffect, useMemo, useRef, useState } from "react";
import { type Analisis, type Parte, PIEZAS, type Pieza } from "../../api/tipos";
import { latencia } from "../../audio/motor";
import type { Efecto } from "../../audio/plato";
import { NOMBRE_PIEZA, Tecla, Ventana } from "../../componentes/comunes";
import { Onda } from "../../componentes/Onda";
import { useBiblioteca } from "../../estado/biblioteca";
import { useDirecto } from "../../estado/directo";
import { numero } from "../../musica/velocidad";
import { corto, limpiarNombre } from "../../proyecto/modelo";
import css from "./Directo.module.css";
import { useMesa } from "./usarMesa";

export const TECLAS = {
	0: {
		piezas: ["1", "2", "3", "4"],
		saltos: ["Q", "W", "E", "R"],
		efectos: ["A", "S", "D", "F"],
		tocar: "5",
		igualar: "G",
		cruce: "T",
	},
	1: {
		piezas: ["7", "8", "9", "0"],
		saltos: ["U", "I", "O", "P"],
		efectos: ["J", "K", "L", "Ñ"],
		tocar: "6",
		igualar: "H",
		cruce: "Y",
	},
} as const;

export const EFECTOS: { id: Efecto; nombre: string }[] = [
	{ id: "filtro", nombre: "Filtro" },
	{ id: "eco", nombre: "Eco" },
	{ id: "reverb", nombre: "Reverb" },
	{ id: "bucle", nombre: "Bucle" },
];

/** Las 4 partes a las que se salta con teclas: intro, verso, estribillo y final (o las primeras que haya). */
export function saltosDe(a: Analisis | null): Parte[] {
	if (!a) return [];
	const primera = (tipo: string) => a.partes.find((p) => p.tipo === tipo);
	const elegidas: Parte[] = [];
	for (const p of [
		primera("intro"),
		primera("verso"),
		primera("estribillo"),
		[...a.partes].reverse().find((p) => p.tipo === "final"),
	])
		if (p && !elegidas.includes(p)) elegidas.push(p);
	for (const p of a.partes) if (elegidas.length < 4 && !elegidas.includes(p)) elegidas.push(p);
	return elegidas.slice(0, 4).sort((x, y) => x.desde - y.desde);
}

export function PlatoUI({ indice, color }: { indice: 0 | 1; color: string }) {
	const mesa = useMesa();
	const plato = mesa.platos[indice];
	const otro = mesa.platos[indice === 0 ? 1 : 0];
	const teclas = TECLAS[indice];
	const canciones = useBiblioteca((s) => s.canciones);
	const picos = useBiblioteca((s) => (plato.cancion ? s.picos[plato.cancion] : undefined));
	const [elegir, setElegir] = useState(false);
	const nombre = plato.cancion ? corto(canciones.find((c) => c.id === plato.cancion)?.nombre ?? "…") : null;
	const a = plato.analisis;
	const saltos = useMemo(() => saltosDe(a), [a]);
	const letra = indice === 0 ? "A" : "B";

	// Onda de toda la canción (la pieza más alta en cada momento)
	const onda = useMemo(() => {
		if (!picos) return undefined;
		const largo = Math.max(...PIEZAS.map((p) => picos.piezas[p]?.length ?? 0));
		const r = new Array<number>(largo).fill(0);
		for (const p of PIEZAS) {
			const v = picos.piezas[p];
			if (v) for (let i = 0; i < v.length; i++) r[i] = Math.max(r[i]!, v[i]!);
		}
		return r;
	}, [picos]);

	// Cabezal con requestAnimationFrame
	const cabezal = useRef<HTMLDivElement>(null);
	useEffect(() => {
		let id = 0;
		const f = () => {
			if (cabezal.current && plato.analisis) {
				const s = plato.segundosEn(plato.c.currentTime - latencia().salida);
				cabezal.current.style.left = `${(100 * Math.max(0, s)) / plato.fin}%`;
			}
			id = requestAnimationFrame(f);
		};
		id = requestAnimationFrame(f);
		return () => cancelAnimationFrame(id);
	}, [plato]);

	const tempo = plato.tempoAhora;
	const intermedia = a && plato.igualado ? mesa.intermedia(indice) : null;
	let sugerencia: string;
	let puedeIgualar = false;
	if (!a) sugerencia = plato.cargando ? "Cargando las piezas…" : "Elige una canción para este plato.";
	else if (!mesa.rejilla.tempo)
		sugerencia = `Va a velocidad ${Math.round(a.tempo)}. El primer plato que suene marca el ritmo.`;
	else if (plato.igualado) {
		sugerencia = `Va a la velocidad común (${numero(mesa.rejilla.tempo)})${Math.abs(a.tempo / plato.paso - mesa.rejilla.tempo) > 1 ? `; la suya es ${Math.round(a.tempo)}` : ""}.`;
		if (intermedia)
			sugerencia += ` Cambia mucho y su voz se puede notar rara: a ${numero(intermedia)} las dos cambian la mitad.`;
		puedeIgualar = otro.sonando;
	} else {
		sugerencia = `Va a velocidad ${Math.round(a.tempo)} y la mezcla a ${Math.round(mesa.rejilla.tempo)}. «Igualar» las pone a la misma velocidad y a tiempo.`;
		puedeIgualar = true;
	}

	return (
		<section aria-label={`Plato ${letra}`} className={css.plato} style={{ gridArea: indice === 0 ? "a" : "b" }}>
			<div className={css.cabezaPlato}>
				<span className="etq" style={{ color, borderColor: color }}>
					Plato {letra}
				</span>
				<strong className={css.recortar} title={nombre ?? undefined}>
					{nombre ?? "Sin canción"}
				</strong>
				<span className="suave numeros" style={{ marginLeft: "auto", whiteSpace: "nowrap" }}>
					{tempo ? `Velocidad ${Math.round(tempo)} · ` : ""}
					{plato.sonando ? "Sonando" : plato.cargando ? "Cargando" : a ? "Parado" : ""}
				</span>
				<button type="button" className="mini" onClick={() => setElegir(true)}>
					{a ? "Cambiar" : "Elegir canción"}
				</button>
			</div>

			<div
				className={css.onda}
				onPointerDown={(e) => {
					if (!a) return;
					const r = e.currentTarget.getBoundingClientRect();
					const seg = ((e.clientX - r.left) / r.width) * plato.fin;
					// Salta al compás entero más cercano
					const compas = Math.round(a.compases.findIndex((x) => x > seg) - 1);
					mesa.saltar(indice, Math.max(0, compas));
				}}
				title="Haz clic para saltar ahí"
			>
				{a && (
					<Onda
						picos={onda}
						porSegundo={picos?.por_segundo}
						desde={0}
						hasta={plato.fin}
						color={color}
						alto={64}
						opacidad={0.55}
					/>
				)}
				{a?.partes.map((p, i) => {
					// Cada nombre cabe hasta donde empieza la parte siguiente: así no se pisan
					const hasta = a.partes[i + 1]?.desde ?? plato.fin;
					return (
						<span
							key={p.desde_compas}
							className={css.marcaParte}
							style={{ left: `${(100 * p.desde) / plato.fin}%`, width: `${(100 * (hasta - p.desde)) / plato.fin}%` }}
						>
							{p.nombre}
						</span>
					);
				})}
				<div ref={cabezal} className={css.cabezal} aria-hidden="true" />
			</div>

			<div>
				<div className={css.titulito}>Piezas · clic o tecla para quitar o poner</div>
				<div className={css.pads}>
					{PIEZAS.map((p, i) => (
						<Pad
							key={p}
							tecla={teclas.piezas[i]!}
							activo={!!a && plato.piezas[p]}
							color={color}
							desactivado={!a}
							onClick={() => mesa.alternarPieza(indice, p as Pieza)}
						>
							{NOMBRE_PIEZA[p]}
						</Pad>
					))}
				</div>
			</div>
			<div>
				<div className={css.titulito}>Saltar a</div>
				<div className={css.pads}>
					{[0, 1, 2, 3].map((i) => {
						const s = saltos[i];
						return (
							<Pad
								key={i}
								tecla={teclas.saltos[i]!}
								color={color}
								desactivado={!s}
								onClick={() => s && mesa.saltar(indice, s.desde_compas)}
							>
								{s?.nombre ?? "—"}
							</Pad>
						);
					})}
				</div>
			</div>
			<div>
				<div className={css.titulito}>Efectos · mantén pulsado</div>
				<div className={css.pads}>
					{EFECTOS.map((e, i) => (
						<Pad
							key={e.id}
							tecla={teclas.efectos[i]!}
							activo={!!a && plato.efectos[e.id]}
							color={color}
							desactivado={!a}
							mantener={(on) => mesa.efecto(indice, e.id, on)}
						>
							{e.nombre}
						</Pad>
					))}
				</div>
			</div>
			<div className={css.sugerencia}>
				<svg
					width="16"
					height="16"
					viewBox="0 0 18 18"
					fill="none"
					stroke="var(--acento)"
					strokeWidth="1.8"
					strokeLinecap="round"
					aria-hidden="true"
					style={{ flex: "none" }}
				>
					<path d="M9 2a5 5 0 0 0-3 9v2h6v-2a5 5 0 0 0-3-9zM7 16h4" />
				</svg>
				<span style={{ flex: "1 1 180px" }}>{sugerencia}</span>
				{intermedia && (
					<button
						type="button"
						className="boton"
						onClick={() => mesa.ponerTempo(intermedia)}
						title="Pone la mezcla a medio camino entre las dos velocidades, sin cortar"
					>
						Poner a {numero(intermedia)}
					</button>
				)}
				{puedeIgualar && (
					<button type="button" className="boton" onClick={() => mesa.igualar(indice)}>
						{plato.igualado ? "Soltar" : "Igualar"} <Tecla>{teclas.igualar}</Tecla>
					</button>
				)}
			</div>

			<Ventana abierta={elegir} alCerrar={() => setElegir(false)} titulo={`Canción para el plato ${letra}`}>
				<div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 380, overflow: "auto" }}>
					{canciones
						.filter((c) => c.estado === "lista")
						.map((c) => (
							<button
								key={c.id}
								type="button"
								className="chip"
								aria-pressed={c.id === plato.cancion}
								style={{ justifyContent: "space-between" }}
								onClick={() => {
									useDirecto.getState().cargarEn(indice, c.id);
									setElegir(false);
								}}
							>
								<span>{limpiarNombre(c.nombre)}</span>
								<span className="suave">{c.tempo ? `Velocidad ${Math.round(c.tempo)}` : ""}</span>
							</button>
						))}
				</div>
			</Ventana>
		</section>
	);
}

function Pad({
	tecla,
	activo,
	color,
	desactivado,
	onClick,
	mantener,
	children,
}: {
	tecla: string;
	activo?: boolean;
	color: string;
	desactivado?: boolean;
	onClick?: () => void;
	mantener?: (on: boolean) => void;
	children: React.ReactNode;
}) {
	const pulsado = useRef(false);
	const soltar = () => {
		if (pulsado.current) {
			pulsado.current = false;
			mantener?.(false);
		}
	};
	return (
		<button
			type="button"
			className={css.pad}
			aria-pressed={activo}
			data-mantener={mantener ? true : undefined}
			disabled={desactivado}
			style={{ ["--color" as string]: color }}
			onClick={onClick}
			onPointerDown={
				mantener
					? (e) => {
							e.currentTarget.setPointerCapture(e.pointerId);
							pulsado.current = true;
							mantener(true);
						}
					: undefined
			}
			onPointerUp={mantener ? soltar : undefined}
			onPointerCancel={mantener ? soltar : undefined}
			onLostPointerCapture={mantener ? soltar : undefined}
		>
			<span className="tecla">{tecla}</span>
			<span className={css.nombrePad}>{children}</span>
		</button>
	);
}
