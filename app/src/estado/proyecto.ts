// El proyecto abierto, con deshacer/rehacer (cada paso con su nombre) y autoguardado.
import { type Draft, produce } from "immer";
import { create } from "zustand";
import { api } from "../api/cliente";
import { esquemaProyecto, type Proyecto } from "../proyecto/modelo";
import { avisarError } from "./avisos";
import { useBiblioteca } from "./biblioteca";
import { ponerProyectoEnHash } from "./navegacion";

export interface Paso {
	nombre: string;
	antes: Proyecto;
	despues: Proyecto;
	grupo?: string;
	cuando: number;
}

interface EstadoProyecto {
	id: string | null;
	proyecto: Proyecto | null;
	historia: Paso[];
	futuro: Paso[];
	seleccion: string | null;
	guardado: "guardado" | "guardando" | "error";
	abrir(id: string): Promise<void>;
	/** Guarda un mashup nuevo y lo abre. `deArchivo`: viene de una copia, quizá hecha con otra medida del ritmo. */
	crear(p: Proyecto, deArchivo?: boolean): Promise<string>;
	/** Deja de tener un mashup abierto, sin guardar lo que esperara (se acaba de quitar). */
	cerrar(): void;
	/** Cambia el proyecto y lo apunta en la historia. `grupo` junta cambios seguidos (p. ej. mover un deslizador). */
	cambiar(nombre: string, receta: (p: Draft<Proyecto>) => void, grupo?: string): void;
	deshacer(): void;
	rehacer(): void;
	irAPaso(indice: number): void;
	seleccionar(id: string | null): void;
}

const MAX_PASOS = 150;

/** Apunta con qué medida del ritmo entra cada canción nueva: si luego se corrige, el mashup se pone al día. */
function apuntarRejillas(p: Proyecto, antes: readonly string[]): Proyecto {
	const analisis = useBiblioteca.getState().analisis;
	const nuevas = p.canciones.filter(
		(c) => !antes.includes(c) && p.rejillas?.[c] === undefined && analisis[c]?.rejilla_n,
	);
	if (!nuevas.length) return p;
	return { ...p, rejillas: { ...p.rejillas, ...Object.fromEntries(nuevas.map((c) => [c, analisis[c]!.rejilla_n!])) } };
}

export const useProyecto = create<EstadoProyecto>((set, get) => ({
	id: null,
	proyecto: null,
	historia: [],
	futuro: [],
	seleccion: null,
	guardado: "guardado",

	async abrir(id) {
		// Lo que espere su segundo se guarda antes de leer: si no, volvería la versión de antes
		if (get().id !== null) await guardarYa();
		const crudo = await api.proyecto(id);
		const proyecto = esquemaProyecto.parse(crudo);
		set({ id, proyecto, historia: [], futuro: [], seleccion: null, guardado: "guardado" });
		ponerProyectoEnHash(id);
	},
	async crear(nuevo, deArchivo) {
		const { id, p } = await guardarNuevo(nuevo, deArchivo);
		// El servidor pone al día lo que venga con una medida vieja: se abre lo que ha guardado él
		if (deArchivo) {
			await get().abrir(id);
			return id;
		}
		set({ id, proyecto: p, historia: [], futuro: [], seleccion: null, guardado: "guardado" });
		ponerProyectoEnHash(id);
		return id;
	},
	cerrar() {
		clearTimeout(espera);
		guardar = undefined;
		ponerProyectoEnHash(null);
		set({ id: null, proyecto: null, historia: [], futuro: [], seleccion: null });
	},
	cambiar(nombre, receta, grupo) {
		const antes = get().proyecto;
		if (!antes) return;
		const cambiado = produce(antes, receta);
		if (cambiado === antes) return;
		const despues = apuntarRejillas(cambiado, antes.canciones);
		const historia = get().historia;
		const ultimo = historia.at(-1);
		const ahora = Date.now();
		if (grupo && ultimo?.grupo === grupo && ahora - ultimo.cuando < 2500) {
			const juntos = { ...ultimo, despues, cuando: ahora };
			set({ proyecto: despues, historia: [...historia.slice(0, -1), juntos], futuro: [] });
		} else {
			set({
				proyecto: despues,
				historia: [...historia.slice(-(MAX_PASOS - 1)), { nombre, antes, despues, grupo, cuando: ahora }],
				futuro: [],
			});
		}
	},
	deshacer() {
		const { historia, futuro } = get();
		const paso = historia.at(-1);
		if (!paso) return;
		set({ proyecto: paso.antes, historia: historia.slice(0, -1), futuro: [paso, ...futuro] });
	},
	rehacer() {
		const { historia, futuro } = get();
		const paso = futuro[0];
		if (!paso) return;
		set({ proyecto: paso.despues, historia: [...historia, paso], futuro: futuro.slice(1) });
	},
	irAPaso(indice) {
		// Vuelve a como estaba justo después del paso `indice` (−1 = antes de todo)
		const { historia, futuro } = get();
		if (indice < -1 || indice >= historia.length - 1) return;
		const quedan = historia.slice(0, indice + 1);
		const deshechos = historia.slice(indice + 1);
		set({ proyecto: deshechos[0]!.antes, historia: quedan, futuro: [...deshechos, ...futuro] });
	},
	seleccionar(id) {
		set({ seleccion: id });
	},
}));

/** Guarda un mashup nuevo sin abrirlo. */
export async function guardarNuevo(nuevo: Proyecto, deArchivo?: boolean): Promise<{ id: string; p: Proyecto }> {
	const p = deArchivo ? nuevo : apuntarRejillas(nuevo, []);
	return { id: (await api.crearProyecto(p)).id, p };
}

/** Vuelve a leer el mashup abierto si usa esa canción (su ritmo se acaba de corregir). */
export async function releerSiUsa(cancion: string): Promise<void> {
	const { id, proyecto, seleccion } = useProyecto.getState();
	if (!id || !proyecto?.canciones.includes(cancion)) return;
	await guardarYa();
	await useProyecto.getState().abrir(id);
	useProyecto.getState().seleccionar(seleccion);
}

// Autoguardado: un segundo después del último cambio.
let espera: ReturnType<typeof setTimeout> | undefined;
let guardar: (() => Promise<void>) | undefined;

/** Guarda ya lo que esté esperando su segundo (al cerrar la ventana o al cambiar de mashup). */
export async function guardarYa(): Promise<void> {
	clearTimeout(espera);
	const pendiente = guardar;
	guardar = undefined;
	await pendiente?.();
}

useProyecto.subscribe((s, antes) => {
	if (s.id !== antes.id) void guardarYa();
	if (!s.id || !s.proyecto || s.proyecto === antes.proyecto || s.id !== antes.id) return;
	clearTimeout(espera);
	useProyecto.setState({ guardado: "guardando" });
	const { id, proyecto } = s;
	const intento = async () => {
		try {
			const { convertido } = await api.guardarProyecto(id, proyecto);
			// El ritmo de una canción se había corregido entre medias: se sigue con el mashup ya puesto al día
			if (convertido && useProyecto.getState().id === id) return await useProyecto.getState().abrir(id);
			if (useProyecto.getState().proyecto === proyecto) useProyecto.setState({ guardado: "guardado" });
		} catch (e) {
			// Sigue pendiente: se vuelve a intentar con el próximo cambio, al salir o al abrir otro
			if (!guardar && useProyecto.getState().id === id) guardar = intento;
			useProyecto.setState({ guardado: "error" });
			avisarError(e);
		}
	};
	guardar = intento;
	espera = setTimeout(guardarYa, 1000);
});
