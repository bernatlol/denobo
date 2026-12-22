// Pasar lo grabado en Directo a un proyecto de Montaje. Sin audio: se puede probar.
// Cada «foto» dice cómo estaba un plato desde ese pulso: si sonaba, en qué compás de su canción,
// qué piezas y con cuánto volumen. Entre dos fotos seguidas, el plato iba recto.
import { PIEZAS, type Pieza } from "../api/tipos";
import { asegurarPista, nuevoId, type Proyecto } from "../proyecto/modelo";

export interface Foto {
	pulso: number;
	plato: 0 | 1;
	cancion: string;
	sonando: boolean;
	/** Compás de la canción en ese pulso */
	compas: number;
	/** Compases de la canción por compás de la rejilla */
	paso: number;
	piezas: Record<Pieza, boolean>;
	ganancia: number;
}

export function aProyecto(
	fotos: Foto[],
	desde: number,
	hasta: number,
	tempo: number,
	nombres: Record<string, string>,
): Proyecto | null {
	const canciones = [...new Set(fotos.filter((f) => f.sonando).map((f) => f.cancion))];
	if (canciones.length === 0 || hasta <= desde) return null;
	const p: Proyecto = {
		version: 1,
		nombre: `Directo · ${canciones.map((c) => nombres[c] ?? c).join(" × ")}`,
		tempo: Math.round(tempo * 100) / 100,
		base: canciones[0]!,
		canciones: [],
		pistas: [],
		ignoradas: [],
		origen: "directo",
	};
	for (const plato of [0, 1] as const) {
		const propias = fotos.filter((f) => f.plato === plato).sort((a, b) => a.pulso - b.pulso);
		propias.forEach((f, i) => {
			const fin = Math.min(hasta, propias[i + 1]?.pulso ?? hasta);
			const ini = Math.max(desde, f.pulso);
			if (!f.sonando || f.ganancia < 0.05 || fin - ini < 0.25) return;
			// Si la foto es anterior a la grabación, el compás avanza hasta el principio
			const compas = f.compas + ((ini - f.pulso) / 4) * f.paso;
			for (const pieza of PIEZAS) {
				if (!f.piezas[pieza]) continue;
				const pista = asegurarPista(p, f.cancion, pieza);
				const inicio = ini - desde;
				const anterior = pista.trozos.at(-1);
				const sigue =
					anterior &&
					Math.abs(anterior.inicio + anterior.duracion - inicio) < 1e-3 &&
					Math.abs(anterior.desdeCompas + (anterior.duracion / 4) * f.paso - compas) < 0.02 &&
					Math.abs(anterior.volumen - f.ganancia) < 0.02;
				if (sigue) anterior.duracion += fin - ini;
				else
					pista.trozos.push({
						id: nuevoId("t"),
						inicio,
						duracion: fin - ini,
						desdeCompas: compas,
						tono: 0,
						volumen: Math.round(f.ganancia * 100) / 100,
						entrada: "golpe",
					});
			}
		});
	}
	return p.pistas.length ? p : null;
}
