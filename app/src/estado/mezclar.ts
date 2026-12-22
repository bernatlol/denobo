// Empezar un mashup desde cualquier pantalla: a mano (Montaje), solo (Simple) o en los platos (Directo).
import { create } from "zustand";
import { api } from "../api/cliente";
import {
	type CancionAuto,
	DESEOS_NORMALES,
	type Deseos,
	huella,
	montarPlan,
	notaDelPlan,
	planear,
} from "../musica/automatico";
import { asegurarPista, corto, type PlanSimple, type Proyecto, pistaDe, proyectoNuevo } from "../proyecto/modelo";
import { avisar, avisarError } from "./avisos";
import { cancionPorId, useBiblioteca } from "./biblioteca";
import { useDirecto } from "./directo";
import { useNavegacion } from "./navegacion";
import { guardarNuevo, useProyecto } from "./proyecto";

const ir = (p: Parameters<ReturnType<typeof useNavegacion.getState>["ir"]>[0]) => useNavegacion.getState().ir(p);

/** El mashup que se está montando ahora: uno cada vez, aunque se cambie de pantalla mientras tanto. */
export const useHaciendo = create<{ pareja: string | null }>(() => ({ pareja: null }));
export const clavePareja = (a: string, b: string) => `${a}+${b}`;

/** Mashup nuevo a mano: la primera canción es la base y las demás van encima. */
export async function montarYo(ids: readonly string[]): Promise<void> {
	const canciones = ids.map((id) => cancionPorId(id)!).filter(Boolean);
	const [base, ...otras] = canciones;
	if (!base) return;
	const a = await useBiblioteca.getState().pedirAnalisis(base.id);
	const p = proyectoNuevo({ id: base.id, nombre: base.nombre, tempo: a.tempo, compases: a.compases.length }, otras[0]);
	for (const extra of otras.slice(1)) asegurarPista(p, extra.id, "voz");
	if (otras.length > 1) p.nombre = canciones.map((c) => corto(c.nombre)).join(" × ");
	await useProyecto.getState().crear(p);
	ir("montaje");
}

export function tocarEnDirecto(a?: string, b?: string): void {
	useDirecto.getState().cargarPlatos(a ?? null, b ?? null);
	ir("directo");
}

/** Abre un mashup guardado en el modo en el que se hizo. Si se ha retocado a mano, en el Montaje, donde se retocó. */
export async function abrirMashup(id: string): Promise<void> {
	const { id: abierto, proyecto } = useProyecto.getState();
	// El que ya está abierto sigue como está, con su Ctrl Z
	if (abierto !== id || !proyecto) await useProyecto.getState().abrir(id);
	const p = useProyecto.getState().proyecto;
	ir(p?.origen === "simple" && !cambiadoAMano(p) ? "simple" : "montaje");
}

/** Abre el mashup en el que se trabajó por última vez (si hay alguno). */
export async function abrirUltimo(): Promise<void> {
	const [ultimo] = await api.proyectos();
	if (ultimo) await abrirMashup(ultimo.id);
}

// ------------------------------------------------------------------ modo Simple

export type Pareja = readonly [CancionAuto, CancionAuto];

/** Todo lo que hace falta saber de dos canciones para montar solo el mashup. */
export async function oirPareja(ids: readonly [string, string]): Promise<Pareja> {
	const b = useBiblioteca.getState();
	const una = async (id: string): Promise<CancionAuto> => {
		const [analisis, oido] = await Promise.all([b.pedirAnalisis(id), b.pedirOido(id)]);
		return { id, nombre: cancionPorId(id)?.nombre ?? "Canción", analisis, oido };
	};
	return await Promise.all([una(ids[0]), una(ids[1])]);
}

const VERSIONES = 24;

/** Las versiones que propone Denobo, de la que mejor pega a la que menos, sin repetir guion dos veces seguidas. */
export function versiones([a, b]: Pareja, deseos: Deseos): number[] {
	const quedan = Array.from({ length: VERSIONES }, (_, s) => ({
		s,
		nota: notaDelPlan(a, b, planear(a, b, s, deseos)),
	}));
	quedan.sort((x, y) => y.nota - x.nota);
	const lista: number[] = [];
	while (quedan.length) {
		const ultimos = lista.slice(-2).map((s) => s % 4);
		const i = quedan.findIndex((x) => !ultimos.includes(x.s % 4));
		lista.push(quedan.splice(Math.max(0, i), 1)[0]!.s);
	}
	return lista;
}

function construir([a, b]: Pareja, plan: PlanSimple): Proyecto {
	const p = montarPlan(a, b, plan);
	p.simple = { ...plan, pareja: [a.id, b.id], huella: huella(p) };
	return p;
}

/** Mashup nuevo que monta Denobo. */
export async function queLoHagaDenobo(ids: readonly [string, string], deseos: Deseos = DESEOS_NORMALES): Promise<void> {
	if (useHaciendo.getState().pareja) throw new Error("Denobo ya está montando otro mashup. Espera a que acabe.");
	useHaciendo.setState({ pareja: clavePareja(...ids) });
	const desde = useNavegacion.getState().pantalla;
	try {
		const pareja = await oirPareja(ids);
		const hecho = construir(pareja, planear(...pareja, versiones(pareja, deseos)[0]!, deseos));
		const { id } = await guardarNuevo(hecho);
		if (useNavegacion.getState().pantalla === desde) return await abrirMashup(id);
		// Si mientras tanto se ha ido a otra cosa (quizá está grabando), no se le saca de ahí
		avisar(`«${hecho.nombre}» ya está montado`, {
			ms: 15000,
			accion: { texto: "Ábrelo", hacer: () => void abrirMashup(id).catch(avisarError) },
		});
	} finally {
		useHaciendo.setState({ pareja: null });
	}
}

/** Cambia el mashup abierto por este plan, en un solo paso del historial. */
export function ponerPlan(pareja: Pareja, plan: PlanSimple, paso: string): void {
	const viejo = useProyecto.getState().proyecto;
	if (!viejo) return;
	const nuevo = construir(pareja, plan);
	// Las pistas que ya estaban conservan su nombre interno: así el sonido no tiene que volver a cargarse
	for (const x of nuevo.pistas) x.id = pistaDe(viejo, x.cancion, x.pieza)?.id ?? x.id;
	useProyecto.getState().cambiar(paso, (d) => {
		Object.assign(d, {
			tempo: nuevo.tempo,
			tonos: nuevo.tonos,
			base: nuevo.base,
			canciones: nuevo.canciones,
			pistas: nuevo.pistas,
			simple: nuevo.simple,
			origen: "simple",
		});
		if (!nuevo.tonos) delete d.tonos;
	});
}

/** Si el mashup se ha cambiado a mano desde que lo montó Denobo. */
export const cambiadoAMano = (p: Proyecto): boolean =>
	!!p.simple && !p.simple.ritmoCambiado && p.simple.huella !== huella(p);
