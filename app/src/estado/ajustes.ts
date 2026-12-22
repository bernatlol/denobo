// Ajustes del estudio. Valores por defecto razonables; todo se puede cambiar en pantalla.
import { create } from "zustand";
import { api } from "../api/cliente";
import type { Entrada } from "../proyecto/modelo";

export type Entra = "momento" | "pulso" | "compas";
export type Letra = "inter" | "windows" | "figtree" | "nunito" | "rubik" | "outfit" | "lexend" | "pixel";

export interface Ajustes {
	tema: "grafito" | "medianoche" | "ebano" | "denobo";
	tamano: "pequena" | "normal" | "grande" | "enorme";
	/** Letra de la interfaz (el nombre «Denobo» lleva siempre la suya). */
	letra: Letra;
	/** Qué se ve al abrir el estudio. */
	alAbrir: "inicio" | "ultimo";
	/** Un sonido corto cuando acaba algo largo: exportar o preparar una canción. */
	avisoSonido: boolean;
	/** «menos»: la interfaz casi no se mueve (lo que va con la música, como la raya y las luces, sigue). */
	animacion: "normal" | "menos";
	/** Cómo se mueve el logo con la música: ondas en cada pulso o luz que gira. */
	logoAnimacion: "disco" | "ondas";
	/** Imán: los trozos se pegan al principio de frase más cercano. */
	iman: boolean;
	/** A qué se pegan con el imán: a las frases de la base (y si no hay cerca, al compás) o solo al compás. */
	imanA: "frase" | "compas";
	/** Al darle a Pausa en el Montaje: la raya se queda donde está o vuelve a donde empezó a sonar. */
	alPausar: "quedarse" | "volver";
	/** Cómo sigue la vista a la raya mientras suena: pasando página, con la raya siempre en medio o nada. */
	seguir: "pagina" | "centro" | "no";
	/** De qué color son los trozos: el de su pieza (voz, batería…) o el de su canción. */
	colorTrozos: "pieza" | "cancion";
	altoFilas: "bajas" | "normales" | "altas";
	/** Cómo entra un trozo recién puesto. */
	entradaNueva: Entrada;
	/** Marcas rojas donde chocan dos voces o dos bajos. */
	verChoques: boolean;
	/** Un clic en cada golpe mientras suena el Montaje (no sale al exportar), y cuánto suena. */
	clic: boolean;
	clicVolumen: number;
	/** Cuánto acerca el Montaje (píxeles por pulso): se recuerda lo último. */
	zoomMontaje: number;
	/** Directo: cuándo entra cada acción. */
	entra: Entra;
	/** Directo: al grabar, corregir el retraso entre la tecla y el sonido. */
	compensar: boolean;
	/** Directo: platos lado a lado o uno encima del otro. */
	platos: "lado" | "encima";
	/** Retraso medido (ms), o null si no se ha medido. */
	latenciaMs: number | null;
	/** Volumen general (0–1). */
	volumen: number;
	/** Graves y agudos de lo que oyes tú, en decibelios (−6 a 6). No cambia lo que se exporta. */
	oirGraves: number;
	oirAgudos: number;
	/** Oírlo por un solo canal, como en el altavoz de un móvil. */
	oirMono: boolean;
	formatoExportar: "mp3" | "wav";
	/** Calidad del MP3, en kbps. */
	calidadMp3: 320 | 192;
	/** Abrir la carpeta al acabar de exportar. */
	abrirCarpeta: boolean;
	/** Enlace que sale en los vídeos (la web del estudio). */
	enlaceVideo: string;
	/** Vídeos: «alta» (1080 líneas) o «ligera» (720: pesa un tercio menos). */
	calidadVideo: "alta" | "ligera";
}

export const AJUSTES_POR_DEFECTO: Ajustes = {
	tema: "denobo",
	tamano: "normal",
	letra: "inter",
	alAbrir: "inicio",
	avisoSonido: true,
	animacion: "normal",
	logoAnimacion: "ondas",
	iman: true,
	imanA: "frase",
	alPausar: "quedarse",
	seguir: "pagina",
	colorTrozos: "pieza",
	altoFilas: "normales",
	entradaNueva: "limpia",
	verChoques: true,
	clic: false,
	clicVolumen: 0.5,
	zoomMontaje: 6,
	entra: "pulso",
	compensar: true,
	platos: "lado",
	latenciaMs: null,
	volumen: 0.9,
	oirGraves: 0,
	oirAgudos: 0,
	oirMono: false,
	formatoExportar: "mp3",
	calidadMp3: 320,
	abrirCarpeta: false,
	enlaceVideo: "denobo.bernat.lol",
	calidadVideo: "alta",
};

/** Ajustes guardados con valores de antes, pasados a los de ahora (y quitado lo que ya no existe). */
export function ponerAlDia(guardados: Record<string, unknown>): Partial<Ajustes> {
	const validos = Object.fromEntries(
		Object.entries(guardados).filter(([k]) => k in AJUSTES_POR_DEFECTO),
	) as Partial<Ajustes>;
	// Los enlaces que venían puestos antes pasan a ser la web del estudio
	if (["bernat.lol", "mashups.bernat.lol"].includes(String(validos.enlaceVideo).trim()))
		validos.enlaceVideo = AJUSTES_POR_DEFECTO.enlaceVideo;
	// La biblioteca se ha repartido entre Inicio y Canciones
	if ((guardados.alAbrir as string) === "biblioteca") validos.alAbrir = "inicio";
	// La animación «pantallita» del logo ya no existe
	if ((guardados.logoAnimacion as string) === "pantalla") validos.logoAnimacion = AJUSTES_POR_DEFECTO.logoAnimacion;
	return validos;
}

interface EstadoAjustes extends Ajustes {
	cargados: boolean;
	cargar(): Promise<void>;
	cambiar(cambios: Partial<Ajustes>): void;
}

let espera: ReturnType<typeof setTimeout> | undefined;

/** Guarda ya lo que se acabe de cambiar (al cerrar la ventana). */
export async function guardarAjustesYa(): Promise<void> {
	if (espera === undefined) return;
	clearTimeout(espera);
	espera = undefined;
	const s = useAjustes.getState();
	const datos = Object.fromEntries(Object.keys(AJUSTES_POR_DEFECTO).map((k) => [k, s[k as keyof Ajustes]]));
	await api.guardarAjustes(datos).catch(() => {});
}

export const useAjustes = create<EstadoAjustes>((set) => ({
	...AJUSTES_POR_DEFECTO,
	cargados: false,
	async cargar() {
		try {
			set({ ...ponerAlDia(await api.ajustes()), cargados: true });
		} catch {
			set({ cargados: true });
		}
	},
	cambiar(cambios) {
		set(cambios);
		clearTimeout(espera);
		espera = setTimeout(guardarAjustesYa, 400);
	},
}));
