// Transiciones de un clic: lo que hace un DJ cuando pasa de una canción a otra, puesto en la junta de dos trozos.
// Solo usan lo que ya tiene el Montaje (entradas, salidas, línea de volumen y cortes), así que después se puede
// cambiar todo a mano. Cada trozo que ya estaba sigue sonando en su sitio: ninguna mueve la música de golpe.
import type { Analisis, Pieza } from "../api/tipos";
import {
	duracionProyecto,
	finDe,
	nuevoId,
	type Pista,
	type Proyecto,
	partirTrozo,
	quitarLado,
	type Trozo,
	vaciarHueco,
	volumenEn,
} from "../proyecto/modelo";
import { pasoDeCompas } from "./rejilla";

export const TRANSICIONES = [
	{
		id: "graves",
		nombre: "Cambio de graves",
		explica: "La música nueva se va abriendo debajo y, justo en la junta, los graves pasan de una canción a la otra.",
	},
	{ id: "cruce", nombre: "Cruce", explica: "Una canción se va apagando mientras la otra va subiendo." },
	{ id: "paron", nombre: "Parón", explica: "Todo se calla dos golpes y la canción nueva entra con fuerza." },
	{
		id: "subida",
		nombre: "Subida",
		explica: "La música pierde los graves poco a poco, crece la tensión y todo vuelve de golpe.",
	},
	{ id: "voz", nombre: "Solo voz", explica: "Dos compases con la voz sola antes de que entre toda la música." },
	{ id: "redoble", nombre: "Redoble", explica: "La batería se repite cada vez más rápido justo antes del cambio." },
] as const;
export type Transicion = (typeof TRANSICIONES)[number]["id"];

/** Un sitio donde algo cambia: trozos que acaban, trozos que empiezan, o las dos cosas. */
export interface Junta {
	pulso: number;
	entran: string[];
	salen: string[];
}

const CERCA = 4; // pulsos: lo que cambia dentro del mismo compás es la misma junta
const LARGO_GRAVES = 16;
const LARGO_CRUCE = 8;
const LARGO_PARON = 2;
const LARGO_SUBIDA = 8;
const LARGO_VOZ = 8;
/** Trocitos del redoble, en pulsos: suman un compás */
const REDOBLE = [1, 1, 0.5, 0.5, 0.25, 0.25, 0.25, 0.25];
/** Lo que tarda en callarse o en volver un trozo al taparlo, en pulsos: seco, pero sin chasquido */
const FILO = 0.04;

type Mapa = Record<string, Analisis>;

function pasoDe(p: Proyecto, analisis: Mapa, cancion: string): number {
	const a = analisis[cancion];
	return a ? pasoDeCompas(a.tempo, p.tempo) : 1;
}

/** El trozo de al lado sigue la canción sin saltos: ahí no cambia nada aunque haya un corte. */
function sigueIgual(a: Trozo, b: Trozo, paso: number): boolean {
	return (
		Math.abs(finDe(a) - b.inicio) < 1e-6 &&
		Math.abs(a.desdeCompas + (a.duracion / 4) * paso - b.desdeCompas) < 0.01 &&
		(a.salida ?? "golpe") === "golpe"
	);
}

/** Las juntas del mashup, en orden. */
export function juntas(p: Proyecto, analisis: Mapa): Junta[] {
	const total = duracionProyecto(p);
	const bordes: { pulso: number; id: string; entra: boolean }[] = [];
	for (const pista of p.pistas) {
		if (pista.silenciada) continue;
		const paso = pasoDe(p, analisis, pista.cancion);
		const orden = [...pista.trozos].sort((a, b) => a.inicio - b.inicio);
		orden.forEach((t, i) => {
			const antes = orden[i - 1];
			const despues = orden[i + 1];
			if (t.inicio > CERCA && !(antes && sigueIgual(antes, t, paso)))
				bordes.push({ pulso: t.inicio, id: t.id, entra: true });
			if (finDe(t) < total - CERCA && !(despues && sigueIgual(t, despues, paso)))
				bordes.push({ pulso: finDe(t), id: t.id, entra: false });
		});
	}
	bordes.sort((a, b) => a.pulso - b.pulso);
	const lista: Junta[] = [];
	let i = 0;
	while (i < bordes.length) {
		const grupo: typeof bordes = [];
		const primero = bordes[i]!.pulso;
		while (i < bordes.length && bordes[i]!.pulso - primero <= CERCA) grupo.push(bordes[i++]!);
		// La junta está donde más cosas cambian; a igualdad, donde entra algo y en principio de compás
		const peso = (x: number) =>
			grupo.filter((b) => Math.abs(b.pulso - x) < 0.5).reduce((s, b) => s + (b.entra ? 1.5 : 1), 0) +
			(Math.abs(x / 4 - Math.round(x / 4)) < 1e-6 ? 0.5 : 0);
		const pulso = grupo.map((b) => b.pulso).reduce((a, b) => (peso(b) > peso(a) ? b : a));
		lista.push({
			pulso,
			entran: grupo.filter((b) => b.entra).map((b) => b.id),
			salen: grupo.filter((b) => !b.entra).map((b) => b.id),
		});
	}
	return lista;
}

interface Sitio {
	pista: Pista;
	trozo: Trozo;
}

function sitios(p: Proyecto, ids: readonly string[]): Sitio[] {
	return p.pistas.flatMap((pista) =>
		pista.silenciada ? [] : pista.trozos.filter((t) => ids.includes(t.id)).map((trozo) => ({ pista, trozo })),
	);
}

/** Lo que suena en algún momento de [desde, hasta). */
function suenanEntre(p: Proyecto, desde: number, hasta: number): Sitio[] {
	return p.pistas.flatMap((pista) =>
		pista.silenciada
			? []
			: pista.trozos
					.filter((t) => t.inicio < hasta - 1e-6 && finDe(t) > desde + 1e-6)
					.map((trozo) => ({ pista, trozo })),
	);
}

const esMusica = (s: Sitio) => s.pista.pieza !== "voz";
const es = (pieza: Pieza) => (s: Sitio) => s.pista.pieza === pieza;

/** Hace que el trozo empiece antes, sin pisar al anterior ni pasarse del principio de la canción. Devuelve cuánto. */
function alargarAntes(s: Sitio, pulsos: number, paso: number): number {
	const { pista, trozo: t } = s;
	const libre = Math.max(0, ...pista.trozos.filter((x) => x !== t && x.inicio < t.inicio).map(finDe));
	const d = Math.floor(Math.min(pulsos, t.inicio - libre, (t.desdeCompas / paso) * 4) + 1e-6);
	if (d <= 0) return 0;
	t.inicio -= d;
	t.duracion += d;
	t.desdeCompas -= (d / 4) * paso;
	if (t.puntos) for (const x of t.puntos) x.en += d;
	return d;
}

/** Hace que el trozo acabe después, sin pisar al siguiente ni pasarse del final de la canción. */
function alargarDespues(s: Sitio, pulsos: number, paso: number, compases: number): number {
	const { pista, trozo: t } = s;
	const tope = Math.min(...pista.trozos.filter((x) => x !== t && x.inicio >= finDe(t) - 1e-6).map((x) => x.inicio));
	const quedan = ((compases - t.desdeCompas) / paso) * 4 - t.duracion;
	const d = Math.floor(Math.min(pulsos, tope - finDe(t), quedan) + 1e-6);
	if (d <= 0) return 0;
	t.duracion += d;
	return d;
}

function entrar(t: Trozo, entrada: Trozo["entrada"], largo?: number): void {
	t.entrada = entrada;
	if (largo === undefined) delete t.largoEntrada;
	else t.largoEntrada = largo;
}
function salir(t: Trozo, salida: NonNullable<Trozo["salida"]>, largo?: number): void {
	t.salida = salida;
	if (largo === undefined) delete t.largoSalida;
	else t.largoSalida = largo;
}

/** Tapa el trozo entre dos pulsos del mashup con su línea de volumen; fuera de ahí suena como antes. */
function callar(t: Trozo, desde: number, hasta: number): void {
	const a = Math.max(0, desde - t.inicio);
	const b = Math.min(t.duracion, hasta - t.inicio);
	if (b - a < FILO * 2) return;
	const fuera = (t.puntos ?? []).filter((x) => x.en < a - FILO || x.en > b);
	const nuevos = [
		{ en: a, vol: 0 },
		{ en: b - FILO, vol: 0 },
		{ en: b, vol: volumenEn(t.puntos, b) },
	];
	if (a >= FILO) nuevos.unshift({ en: a - FILO, vol: volumenEn(t.puntos, a - FILO) });
	t.puntos = [...fuera, ...nuevos].sort((x, y) => x.en - y.en);
}

/** Deja en silencio [desde, hasta): lo que acaba ahí se corta antes, lo que empieza espera y lo que sigue se tapa. */
function hueco(p: Proyecto, analisis: Mapa, desde: number, hasta: number, cuales: (s: Sitio) => boolean): void {
	for (const s of suenanEntre(p, desde, hasta).filter(cuales)) {
		const t = s.trozo;
		const paso = pasoDe(p, analisis, s.pista.cancion);
		if (finDe(t) <= hasta + CERCA && t.inicio < desde - 1e-6) {
			quitarLado(p, t.id, desde, "derecha", paso);
			// La voz y la melodía dejan un eco en el hueco; los golpes se cortan en seco
			salir(t, s.pista.pieza === "voz" || s.pista.pieza === "melodia" ? "eco" : "golpe");
		} else if (t.inicio >= desde - 1e-6 && finDe(t) > hasta + 1e-6) {
			quitarLado(p, t.id, hasta, "izquierda", paso);
			entrar(t, "golpe");
		} else callar(t, desde, hasta);
	}
}

/** ¿Canta alguien en la mayor parte de [desde, hasta)? */
function hayVoz(p: Proyecto, analisis: Mapa, desde: number, hasta: number): boolean {
	let con = 0;
	const pasos = Math.max(1, Math.round((hasta - desde) / 4));
	for (let k = 0; k < pasos; k++) {
		const pulso = desde + k * 4 + 2;
		if (
			suenanEntre(p, pulso, pulso + 0.5)
				.filter(es("voz"))
				.some(({ pista, trozo }) => {
					const compas = trozo.desdeCompas + ((pulso - trozo.inicio) / 4) * pasoDe(p, analisis, pista.cancion);
					return (analisis[pista.cancion]?.voz_por_compas[Math.floor(compas)] ?? 0) > 0.25;
				})
		)
			con++;
	}
	return con >= pasos / 2;
}

/** Por qué no se puede poner una transición en esa junta (null si se puede). */
export function porQueNo(p: Proyecto, analisis: Mapa, j: Junta, cual: Transicion): string | null {
	const entran = sitios(p, j.entran);
	const salen = sitios(p, j.salen);
	const canciones = new Set([...entran, ...salen].map((s) => s.pista.cancion));
	switch (cual) {
		case "graves":
			if (!entran.some(esMusica)) return "Aquí no entra música nueva, solo voz.";
			if (canciones.size < 2 && !suenanEntre(p, j.pulso - 4, j.pulso).some((s) => !canciones.has(s.pista.cancion)))
				return "Aquí no se juntan dos canciones.";
			return null;
		case "voz":
			return hayVoz(p, analisis, j.pulso - LARGO_VOZ, j.pulso) ? null : "Justo antes no canta nadie.";
		case "subida":
			return suenanEntre(p, j.pulso - LARGO_SUBIDA, j.pulso).some(esMusica) ? null : "Justo antes no suena música.";
		case "redoble":
			return suenanEntre(p, j.pulso - 4, j.pulso).some(es("bateria")) ? null : "Justo antes no suena ninguna batería.";
		case "paron":
			return suenanEntre(p, j.pulso - 4, j.pulso).length ? null : "Justo antes no suena nada.";
		default:
			return null;
	}
}

/** Pone la transición en la junta (cambia el proyecto). Con `soloMusica`, las voces siguen como estaban. */
export function ponerTransicion(p: Proyecto, analisis: Mapa, j: Junta, cual: Transicion, soloMusica = false): void {
	const entran = sitios(p, j.entran);
	const salen = sitios(p, j.salen);
	const paso = (s: Sitio) => pasoDe(p, analisis, s.pista.cancion);
	const compases = (s: Sitio) => (analisis[s.pista.cancion]?.compases.length ?? 1) - 1;
	const antes = (s: Sitio, n: number) => alargarAntes(s, n, paso(s));
	const despues = (s: Sitio, n: number) => alargarDespues(s, n, paso(s), compases(s));
	/** Pulsos que un fundido puede durar sin comerse más de medio trozo */
	const cabe = (t: Trozo, n: number) => Math.min(n, t.duracion / 2);

	switch (cual) {
		case "graves": {
			for (const s of entran.filter(esMusica)) {
				if (s.pista.pieza === "bajo") {
					antes(s, 2);
					entrar(s.trozo, "limpia", cabe(s.trozo, 4));
				} else {
					const d = antes(s, LARGO_GRAVES);
					entrar(s.trozo, "filtro", cabe(s.trozo, Math.max(d, 4)));
				}
			}
			for (const s of salen) {
				if (s.pista.pieza === "bajo") {
					despues(s, 2);
					salir(s.trozo, "suave", cabe(s.trozo, 4));
				} else if (s.pista.pieza === "voz") salir(s.trozo, "eco", 1);
				else {
					const d = despues(s, 8);
					salir(s.trozo, "suave", cabe(s.trozo, Math.max(d, 4)));
				}
			}
			return;
		}
		case "cruce": {
			for (const s of entran) {
				if (esMusica(s)) antes(s, LARGO_CRUCE / 2);
				entrar(s.trozo, "limpia", cabe(s.trozo, esMusica(s) ? LARGO_CRUCE : 4));
			}
			for (const s of salen) {
				if (esMusica(s)) despues(s, LARGO_CRUCE / 2);
				salir(s.trozo, "suave", cabe(s.trozo, esMusica(s) ? LARGO_CRUCE : 4));
			}
			return;
		}
		case "paron":
			hueco(p, analisis, j.pulso - LARGO_PARON, j.pulso, soloMusica ? esMusica : () => true);
			for (const s of sitios(p, j.entran)) if (s.trozo.inicio >= j.pulso - 1e-6) entrar(s.trozo, "golpe");
			return;
		case "subida": {
			for (const s of suenanEntre(p, j.pulso - LARGO_SUBIDA, j.pulso).filter(esMusica)) {
				const t = s.trozo;
				if (t.inicio >= j.pulso - CERCA - 1e-6 && finDe(t) > j.pulso + 1e-6) {
					// Lo que entraba un poco antes espera a que caiga la subida
					quitarLado(p, t.id, j.pulso, "izquierda", paso(s));
					entrar(t, "golpe");
					continue;
				}
				if (finDe(t) > j.pulso + CERCA) partirTrozo(s.pista, t.id, j.pulso, paso(s));
				else if (finDe(t) > j.pulso + 1e-6) quitarLado(p, t.id, j.pulso, "derecha", paso(s));
				else despues(s, j.pulso - finDe(t));
				// Partir un trozo cambia el de la lista: se busca otra vez
				const izquierda = s.pista.trozos.find((x) => x.id === t.id);
				if (izquierda) salir(izquierda, "subida", cabe(izquierda, LARGO_SUBIDA));
			}
			for (const s of sitios(p, j.entran))
				if (esMusica(s) && s.trozo.inicio >= j.pulso - 1e-6) entrar(s.trozo, "golpe");
			return;
		}
		case "voz":
			hueco(p, analisis, j.pulso - LARGO_VOZ, j.pulso, esMusica);
			return;
		case "redoble": {
			const suenan = suenanEntre(p, j.pulso - 4, j.pulso).filter(es("bateria"));
			const s = suenan.find((x) => j.salen.includes(x.trozo.id)) ?? suenan[0];
			if (!s) return;
			const { pista, trozo } = s;
			const desde = Math.max(trozo.inicio, j.pulso - 4);
			const compas = trozo.desdeCompas + ((desde - trozo.inicio) / 4) * paso(s);
			vaciarHueco(pista, desde, j.pulso, paso(s));
			let inicio = j.pulso - 4;
			REDOBLE.forEach((duracion, k) => {
				if (inicio >= desde - 1e-6)
					pista.trozos.push({
						id: nuevoId("t"),
						inicio,
						duracion,
						desdeCompas: compas,
						tono: trozo.tono,
						volumen: Math.min(2, trozo.volumen * (0.75 + (0.35 * k) / (REDOBLE.length - 1))),
						entrada: "golpe",
						nombre: "Redoble",
					});
				inicio += duracion;
			});
			pista.trozos.sort((a, b) => a.inicio - b.inicio);
		}
	}
}
