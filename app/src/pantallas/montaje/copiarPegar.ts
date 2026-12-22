// Copiar, pegar y duplicar trozos del Montaje (lo usan las teclas y el clic derecho).
import type { Analisis } from "../../api/tipos";
import { usePortapapeles } from "../../estado/portapapeles";
import { useProyecto } from "../../estado/proyecto";
import { pasoDeCompas } from "../../musica/rejilla";
import { buscarTrozo, copiarGrupo, finDe, pegarCopia } from "../../proyecto/modelo";

/** Copia el trozo (con las piezas que van con él). */
export function copiarTrozo(id: string): boolean {
	const p = useProyecto.getState().proyecto;
	const copia = p ? copiarGrupo(p, id) : null;
	if (copia) usePortapapeles.getState().poner(copia);
	return !!copia;
}

/** Pega lo copiado en el pulso `inicio` y elige lo pegado. */
export function pegarEn(inicio: number, analisis: Record<string, Analisis>, enPista?: string, nombre?: string): void {
	const copia = usePortapapeles.getState().copia;
	const s = useProyecto.getState();
	if (!copia || !s.proyecto) return;
	const tempo = s.proyecto.tempo;
	const pasoDe = (cancion: string) => {
		const a = analisis[cancion];
		return a ? pasoDeCompas(a.tempo, tempo) : 1;
	};
	let ids: string[] = [];
	s.cambiar(nombre ?? `Pegar ${copia.nombre} en el compás ${Math.floor(inicio / 4) + 1}`, (d) => {
		ids = pegarCopia(d, copia, Math.max(0, inicio), pasoDe, enPista);
	});
	if (ids[0]) s.seleccionar(ids[0]);
}

/** Pone una copia del trozo justo detrás de él. */
export function duplicarTrozo(id: string, analisis: Record<string, Analisis>): void {
	const p = useProyecto.getState().proyecto;
	const t = p ? buscarTrozo(p, id)?.trozo : null;
	if (!t || !copiarTrozo(id)) return;
	pegarEn(finDe(t), analisis, undefined, `Duplicar ${t.nombre ?? "trozo"}`);
}
