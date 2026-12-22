// El proyecto de un mashup: pistas (una por canción y pieza) con trozos colocados en la línea de tiempo.
// Todo se mide en pulsos del proyecto (4 pulsos = 1 compás). Cada trozo recuerda de qué compás de su
// canción sale; el motor lo estira y lo cuadra con la rejilla compás a compás.
import { z } from "zod";
import { PIEZAS, type Pieza } from "../api/tipos";

export const ENTRADAS = ["limpia", "filtro", "graves", "golpe"] as const;
export type Entrada = (typeof ENTRADAS)[number];

export const SALIDAS = ["suave", "largo", "filtro", "eco", "golpe", "frenazo", "subida"] as const;
export type Salida = (typeof SALIDAS)[number];

/** Lo más alto que sube un punto de la línea de volumen (150 %). */
export const VOL_PUNTO_MAX = 1.5;

export const esquemaTrozo = z.object({
	id: z.string(),
	inicio: z.number(),
	duracion: z.number().positive(),
	desdeCompas: z.number(),
	tono: z.number().int().min(-12).max(12).default(0),
	volumen: z.number().min(0).max(2).default(1),
	entrada: z.enum(ENTRADAS).default("limpia"),
	/** Sin poner es «golpe»: se corta en el último pulso. */
	salida: z.enum(SALIDAS).optional(),
	/** Pulsos que dura la entrada; sin poner, lo normal para ese tipo de entrada. */
	largoEntrada: z.number().min(0).optional(),
	/** Pulsos que dura la salida; sin poner, lo normal para ese tipo de salida. */
	largoSalida: z.number().min(0).optional(),
	nombre: z.string().optional(),
	/** Efectos del trozo, cada uno con cuánto (0 a 1). Sin poner, sin efecto. */
	efectos: z
		.object({
			eco: z.number().min(0).max(1).optional(),
			sala: z.number().min(0).max(1).optional(),
			radio: z.number().min(0).max(1).optional(),
		})
		.optional(),
	/**
	 * Línea de volumen: puntos (pulsos desde el inicio del trozo, y cuánto: 1 es lo normal) unidos con rectas.
	 * Se multiplica por el volumen del trozo. Sin puntos, todo el trozo al 100 %.
	 */
	puntos: z.array(z.object({ en: z.number().min(0), vol: z.number().min(0).max(VOL_PUNTO_MAX) })).optional(),
});

export const EFECTOS = ["eco", "sala", "radio"] as const;
export type Efecto = (typeof EFECTOS)[number];

/** Cuánto lleva un trozo de un efecto (0 si no lo lleva). */
export function efectoDe(t: Pick<Trozo, "efectos">, e: Efecto): number {
	return t.efectos?.[e] ?? 0;
}

/** El trozo de la izquierda de un corte: acaba en seco, porque sigue el de la derecha. */
function izquierdaDeCorte(t: Trozo, duracion: number): Trozo {
	const { salida: _s, largoSalida: _l, puntos, ...resto } = t;
	return conPuntos({ ...resto, duracion }, recortarPuntos(puntos, 0, duracion));
}

function conPuntos(t: Trozo, puntos: Trozo["puntos"]): Trozo {
	if (puntos) t.puntos = puntos;
	else delete t.puntos;
	return t;
}

type Puntos = NonNullable<Trozo["puntos"]>;

/** Cuánto suena la línea de volumen a `rel` pulsos del inicio del trozo (1 sin puntos). */
export function volumenEn(puntos: Trozo["puntos"], rel: number): number {
	if (!puntos?.length) return 1;
	const primero = puntos[0]!;
	if (rel <= primero.en) return primero.vol;
	for (let i = 1; i < puntos.length; i++) {
		const b = puntos[i]!;
		if (rel <= b.en) {
			const a = puntos[i - 1]!;
			return b.en - a.en < 1e-9 ? b.vol : a.vol + ((b.vol - a.vol) * (rel - a.en)) / (b.en - a.en);
		}
	}
	return puntos.at(-1)!.vol;
}

/** Los puntos que caen en [desde, hasta], contados desde `desde`, con un punto en cada borde cortado. */
export function recortarPuntos(puntos: Trozo["puntos"], desde: number, hasta: number): Trozo["puntos"] {
	if (!puntos?.length) return undefined;
	const r: Puntos = [];
	if (puntos[0]!.en < desde - 1e-9) r.push({ en: 0, vol: volumenEn(puntos, desde) });
	for (const p of puntos)
		if (p.en >= desde - 1e-9 && p.en <= hasta + 1e-9) r.push({ en: Math.max(0, p.en - desde), vol: p.vol });
	if (puntos.at(-1)!.en > hasta + 1e-9) r.push({ en: hasta - desde, vol: volumenEn(puntos, hasta) });
	return limpiarPuntos(r);
}

/** Ordena y quita los puntos que sobran; sin nada que hacer (todo al 100 %), sin puntos. */
export function limpiarPuntos(puntos: Puntos): Trozo["puntos"] {
	const r = [...puntos].sort((a, b) => a.en - b.en);
	if (r.every((p) => Math.abs(p.vol - 1) < 0.005)) return undefined;
	return r;
}

/** El trozo de la derecha de un corte: empieza en seco y se queda con la salida del original. */
function derechaDeCorte(t: Trozo, corte: number, paso: number): Trozo {
	const { largoEntrada: _l, puntos, ...resto } = t;
	return conPuntos(
		{
			...resto,
			id: nuevoId("t"),
			inicio: t.inicio + corte,
			duracion: t.duracion - corte,
			desdeCompas: t.desdeCompas + (corte / 4) * paso,
			entrada: "golpe",
		},
		recortarPuntos(puntos, corte, t.duracion),
	);
}

export const esquemaPista = z.object({
	id: z.string(),
	cancion: z.string(),
	pieza: z.enum(PIEZAS),
	volumen: z.number().min(0).max(2).default(1),
	silenciada: z.boolean().default(false),
	trozos: z.array(esquemaTrozo),
});

/** Cómo pensó Denobo un mashup hecho en el modo Simple, para poder pedirle otra versión o cambiar un bloque. */
export const esquemaPlanSimple = z.object({
	semilla: z.number().int().min(0),
	deseos: z.object({
		/** De quién es más la voz: de la primera canción, de la segunda o repartida */
		voz: z.enum(["primera", "repartida", "segunda"]),
		largo: z.enum(["corto", "normal", "largo"]),
		fuerza: z.enum(["tranquila", "normal", "fuerte"]),
	}),
	tempo: z.number(),
	tonos: z.record(z.string(), z.number().int()),
	/** La canción que abre el mashup */
	abre: z.string(),
	bloques: z.array(
		z.object({
			titulo: z.string(),
			/** Compás del mashup donde empieza, y cuántos dura */
			inicio: z.number(),
			compases: z.number(),
			musica: z.string(),
			desdeMusica: z.number(),
			piezas: z.array(z.enum(PIEZAS)),
			voz: z.string().nullable(),
			desdeVoz: z.number().nullable(),
			transicion: z.enum(["graves", "cruce", "paron", "subida", "voz", "redoble"]).nullable(),
			fuerza: z.number(),
			quiere: z.enum(["verso", "estribillo"]),
		}),
	),
	/** Marca del montaje tal como salió: si ya no coincide, se ha cambiado a mano */
	huella: z.number().optional(),
	/** Las dos canciones, en el orden en que se eligieron */
	pareja: z.tuple([z.string(), z.string()]).optional(),
	/** Se ha corregido el ritmo de una de las canciones después: los compases del plan ya no son los suyos */
	ritmoCambiado: z.boolean().optional(),
});
export type PlanSimple = z.infer<typeof esquemaPlanSimple>;

export const esquemaProyecto = z.object({
	version: z.literal(1),
	nombre: z.string().min(1),
	tempo: z.number().min(40).max(250),
	base: z.string(),
	canciones: z.array(z.string()).min(1),
	pistas: z.array(esquemaPista),
	ignoradas: z.array(z.string()).default([]),
	origen: z.enum(["montaje", "directo", "simple"]).default("montaje"),
	/** Semitonos que se mueve cada canción entera (por su id). Sin poner, 0: su tono de siempre. */
	tonos: z.record(z.string(), z.number().int().min(-12).max(12)).optional(),
	/** Con qué medida del ritmo de cada canción se hizo (sin poner, la primera). La pone al día el servidor. */
	rejillas: z.record(z.string(), z.number().int().min(0)).optional(),
	/** Solo en los hechos con el modo Simple */
	simple: esquemaPlanSimple.optional(),
});

export type Trozo = z.infer<typeof esquemaTrozo>;
export type Pista = z.infer<typeof esquemaPista>;
export type Proyecto = z.infer<typeof esquemaProyecto>;

let contador = 0;
export function nuevoId(prefijo: string): string {
	contador = (contador + 1) % 1e6;
	return `${prefijo}${Date.now().toString(36)}${contador.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

/** Cuántos semitonos se mueve la canción entera (0 si no se ha tocado). */
export function tonoDeCancion(p: Pick<Proyecto, "tonos">, cancion: string): number {
	return p.tonos?.[cancion] ?? 0;
}

export function finDe(t: Trozo): number {
	return t.inicio + t.duracion;
}

/** Final del mashup: donde acaba el último trozo. */
export function duracionProyecto(p: Proyecto): number {
	let fin = 0;
	for (const pista of p.pistas) for (const t of pista.trozos) fin = Math.max(fin, finDe(t));
	return fin;
}

export function buscarTrozo(p: Proyecto, id: string): { pista: Pista; trozo: Trozo } | null {
	for (const pista of p.pistas) {
		const trozo = pista.trozos.find((t) => t.id === id);
		if (trozo) return { pista, trozo };
	}
	return null;
}

/**
 * Deja libre el hueco [desde, hasta) de una pista: recorta o parte los trozos que lo pisen.
 * Así una pista nunca tiene dos trozos sonando a la vez (como al grabar encima en un estudio).
 * `paso` es cuántos compases de la canción hay en cada compás del proyecto.
 */
export function vaciarHueco(pista: Pista, desde: number, hasta: number, paso = 1): void {
	const quedan: Trozo[] = [];
	for (const t of pista.trozos) {
		const fin = finDe(t);
		if (fin <= desde || t.inicio >= hasta) {
			quedan.push(t);
			continue;
		}
		if (t.inicio < desde) quedan.push(izquierdaDeCorte(t, desde - t.inicio));
		if (fin > hasta) quedan.push(derechaDeCorte(t, hasta - t.inicio, paso));
	}
	pista.trozos = quedan.sort((a, b) => a.inicio - b.inicio);
}

/** Parte un trozo en dos en el pulso indicado. Devuelve el id del trozo de la derecha. */
export function partirTrozo(pista: Pista, id: string, pulso: number, paso = 1): string | null {
	const i = pista.trozos.findIndex((t) => t.id === id);
	const t = pista.trozos[i];
	if (!t || pulso <= t.inicio || pulso >= finDe(t)) return null;
	const corte = pulso - t.inicio;
	const derecha = derechaDeCorte(t, corte, paso);
	pista.trozos.splice(i, 1, izquierdaDeCorte(t, corte), derecha);
	return derecha.id;
}

export function pistaDe(p: Proyecto, cancion: string, pieza: Pieza): Pista | undefined {
	return p.pistas.find((x) => x.cancion === cancion && x.pieza === pieza);
}

/** Crea (si no existe) la pista de una canción y pieza, colocada junto a las de su canción. */
export function asegurarPista(p: Proyecto, cancion: string, pieza: Pieza): Pista {
	const ya = pistaDe(p, cancion, pieza);
	if (ya) return ya;
	const nueva: Pista = { id: nuevoId("p"), cancion, pieza, volumen: 1, silenciada: false, trozos: [] };
	const orden = PIEZAS.indexOf(pieza);
	let pos = p.pistas.length;
	const mismas = p.pistas.map((x, i) => ({ x, i })).filter(({ x }) => x.cancion === cancion);
	if (mismas.length) {
		const despues = mismas.find(({ x }) => PIEZAS.indexOf(x.pieza) > orden);
		pos = despues ? despues.i : mismas.at(-1)!.i + 1;
	}
	p.pistas.splice(pos, 0, nueva);
	if (!p.canciones.includes(cancion)) p.canciones.push(cancion);
	return nueva;
}

/** Proyecto nuevo: la canción base entera en sus 4 pistas y una pista de voz vacía para la otra. */
export function proyectoNuevo(
	base: { id: string; nombre: string; tempo: number; compases: number },
	otra?: { id: string; nombre: string },
): Proyecto {
	const pistas: Pista[] = PIEZAS.map((pieza) => ({
		id: nuevoId("p"),
		cancion: base.id,
		pieza,
		volumen: 1,
		silenciada: false,
		trozos: [
			{
				id: nuevoId("t"),
				inicio: 0,
				duracion: base.compases * 4,
				desdeCompas: 0,
				tono: 0,
				volumen: 1,
				entrada: "golpe" as Entrada,
			},
		],
	}));
	if (otra)
		pistas.push({ id: nuevoId("p"), cancion: otra.id, pieza: "voz", volumen: 1, silenciada: false, trozos: [] });
	return {
		version: 1,
		nombre: otra ? `${corto(otra.nombre)} × ${corto(base.nombre)}` : corto(base.nombre),
		tempo: Math.round(base.tempo * 100) / 100,
		base: base.id,
		canciones: otra ? [base.id, otra.id] : [base.id],
		pistas,
		ignoradas: [],
		origen: "montaje",
	};
}

/**
 * Quita los códigos de vídeo que traen algunos archivos al final del nombre:
 * «LA MAREA [Kq7r6x3mZat]» → «LA MAREA». Solo códigos de 11 letras y números, no «[Remix]».
 */
export function limpiarNombre(nombre: string): string {
	return nombre
		.replace(/\s*\[([A-Za-z0-9_×-]{11})\]/g, (todo, codigo: string) =>
			/\d/.test(codigo) || (/[a-z]/.test(codigo) && /[A-Z]/.test(codigo)) ? "" : todo,
		)
		.trim();
}

/** «Los Faros – LUNA DE PaPEL» → «LUNA DE PaPEL» */
export function corto(nombre: string): string {
	const limpio = limpiarNombre(nombre);
	const i = limpio.indexOf(" – ");
	return i >= 0 ? limpio.slice(i + 3) : limpio;
}

/** Coloca un trozo de canción (de `desdeCompas` a `hastaCompas`, en compases de la canción) en las pistas de esas piezas. */
export function colocarParte(
	p: Proyecto,
	o: {
		cancion: string;
		piezas: readonly Pieza[];
		desdeCompas: number;
		hastaCompas: number;
		inicio: number;
		paso: number;
		nombre?: string;
		/** Pista donde se soltó: si es de esta canción y de una de estas piezas, esa pieza va a esa capa. */
		pista?: string;
		/** Cómo entra; sin poner, suave. */
		entrada?: Entrada;
	},
): string[] {
	const duracion = ((o.hastaCompas - o.desdeCompas) / o.paso) * 4;
	const ids: string[] = [];
	if (duracion <= 0) return ids;
	for (const pieza of o.piezas) {
		const soltada = p.pistas.find((x) => x.id === o.pista && x.cancion === o.cancion && x.pieza === pieza);
		const pista = soltada ?? asegurarPista(p, o.cancion, pieza);
		vaciarHueco(pista, o.inicio, o.inicio + duracion, o.paso);
		const id = nuevoId("t");
		pista.trozos.push({
			id,
			inicio: o.inicio,
			duracion,
			desdeCompas: o.desdeCompas,
			tono: 0,
			volumen: 1,
			entrada: o.entrada ?? "limpia",
			nombre: o.nombre,
		});
		pista.trozos.sort((a, b) => a.inicio - b.inicio);
		ids.push(id);
	}
	return ids;
}

/** Cambia de sitio o de tamaño un trozo, haciendo hueco en su pista. */
export function recolocarTrozo(
	p: Proyecto,
	id: string,
	cambio: { inicio: number; duracion: number; desdeCompas: number },
	paso: number,
): void {
	const r = buscarTrozo(p, id);
	if (!r) return;
	const { pista, trozo } = r;
	pista.trozos = pista.trozos.filter((t) => t.id !== id);
	vaciarHueco(pista, cambio.inicio, cambio.inicio + cambio.duracion, paso);
	// Si se ha estirado o recortado por la izquierda, la línea de volumen sigue pegada a la música
	const corrido = Math.abs(cambio.desdeCompas - trozo.desdeCompas) > 1e-9 ? cambio.inicio - trozo.inicio : 0;
	const puntos = trozo.puntos?.map((p) => ({ ...p, en: p.en - corrido }));
	pista.trozos.push(conPuntos({ ...trozo, ...cambio }, recortarPuntos(puntos, 0, cambio.duracion)));
	pista.trozos.sort((a, b) => a.inicio - b.inicio);
}

export function quitarTrozo(p: Proyecto, id: string): void {
	for (const pista of p.pistas) pista.trozos = pista.trozos.filter((t) => t.id !== id);
}

/** Trozos que se colocaron juntos: misma canción, mismo sitio y mismo largo (p. ej. voz y melodía del estribillo). */
export function grupoDe(p: Proyecto, id: string): { pista: Pista; trozo: Trozo }[] {
	const r = buscarTrozo(p, id);
	if (!r) return [];
	const salida: { pista: Pista; trozo: Trozo }[] = [];
	for (const pista of p.pistas) {
		if (pista.cancion !== r.pista.cancion) continue;
		for (const trozo of pista.trozos)
			if (
				Math.abs(trozo.inicio - r.trozo.inicio) < 1e-6 &&
				Math.abs(trozo.duracion - r.trozo.duracion) < 1e-6 &&
				Math.abs(trozo.desdeCompas - r.trozo.desdeCompas) < 1e-6
			)
				salida.push({ pista, trozo });
	}
	return salida;
}

/** Lo copiado: los trozos de un grupo, cada uno con la pista de donde salió. */
export interface Copia {
	trozos: { pista: string; trozo: Trozo }[];
	nombre: string;
}

/** Copia el grupo del trozo (las piezas que se pusieron juntas). */
export function copiarGrupo(p: Proyecto, id: string): Copia | null {
	const grupo = grupoDe(p, id);
	if (!grupo.length) return null;
	return {
		trozos: grupo.map((g) => ({ pista: g.pista.id, trozo: structuredClone(g.trozo) })),
		nombre: grupo[0]!.trozo.nombre ?? "trozo",
	};
}

/**
 * Pega lo copiado empezando en el pulso `inicio`, cada trozo en su pista, y deja libre su sitio
 * (lo que hubiera debajo se recorta). `pasoDe` da los compases de la canción por compás del proyecto.
 * Devuelve los ids nuevos.
 */
export function pegarCopia(
	p: Proyecto,
	copia: Copia,
	inicio: number,
	pasoDe: (cancion: string) => number,
	/** La fila donde se ha pedido pegar: un trozo suelto va a ella si es de la misma canción y pieza (otra capa) */
	enPista?: string,
): string[] {
	const desde = Math.min(...copia.trozos.map((c) => c.trozo.inicio));
	const ids: string[] = [];
	const origen = p.pistas.find((x) => x.id === copia.trozos[0]?.pista);
	const destino = p.pistas.find((x) => x.id === enPista);
	const aDestino =
		copia.trozos.length === 1 &&
		origen &&
		destino &&
		origen.cancion === destino.cancion &&
		origen.pieza === destino.pieza;
	for (const c of copia.trozos) {
		const pista = aDestino ? destino : p.pistas.find((x) => x.id === c.pista);
		if (!pista) continue;
		const nuevo: Trozo = { ...structuredClone(c.trozo), id: nuevoId("t"), inicio: inicio + (c.trozo.inicio - desde) };
		vaciarHueco(pista, nuevo.inicio, finDe(nuevo), pasoDe(pista.cancion));
		pista.trozos.push(nuevo);
		pista.trozos.sort((x, y) => x.inicio - y.inicio);
		ids.push(nuevo.id);
	}
	return ids;
}

/** Capas de una misma pieza de una canción (p. ej. dos voces de la misma canción sonando a la vez). */
export function capasDe(p: Proyecto, pista: Pista): Pista[] {
	return p.pistas.filter((x) => x.cancion === pista.cancion && x.pieza === pista.pieza);
}

/** Añade otra capa vacía de la misma pieza, justo debajo de la última. Devuelve su id. */
export function nuevaCapa(p: Proyecto, pistaId: string): string | null {
	const pista = p.pistas.find((x) => x.id === pistaId);
	if (!pista) return null;
	const ultima = capasDe(p, pista).at(-1)!;
	const nueva: Pista = {
		id: nuevoId("p"),
		cancion: pista.cancion,
		pieza: pista.pieza,
		volumen: 1,
		silenciada: false,
		trozos: [],
	};
	p.pistas.splice(p.pistas.indexOf(ultima) + 1, 0, nueva);
	return nueva.id;
}

/** Quita una capa vacía, si queda otra de la misma pieza. */
export function quitarCapa(p: Proyecto, pistaId: string): boolean {
	const pista = p.pistas.find((x) => x.id === pistaId);
	if (!pista || pista.trozos.length > 0 || capasDe(p, pista).length < 2) return false;
	p.pistas.splice(p.pistas.indexOf(pista), 1);
	return true;
}

/** Corta un trozo en `pulso` y quita lo que queda a un lado. El resto conserva su entrada y su salida. */
export function quitarLado(p: Proyecto, id: string, pulso: number, lado: "izquierda" | "derecha", paso: number): void {
	const r = buscarTrozo(p, id);
	if (!r) return;
	const t = r.trozo;
	if (pulso <= t.inicio || pulso >= finDe(t)) return;
	if (lado === "derecha") {
		t.duracion = pulso - t.inicio;
		conPuntos(t, recortarPuntos(t.puntos, 0, t.duracion));
	} else {
		conPuntos(t, recortarPuntos(t.puntos, pulso - t.inicio, t.duracion));
		t.desdeCompas += ((pulso - t.inicio) / 4) * paso;
		t.duracion = finDe(t) - pulso;
		t.inicio = pulso;
	}
}
