// El modo Simple: Denobo monta solo un mashup entero con dos canciones.
// Primero hace un plan (qué suena en cada bloque, de qué compás sale) y luego lo convierte en un proyecto normal,
// con sus trozos, entradas, salidas y transiciones, que se puede abrir en el Montaje y cambiar a mano.
import type { Analisis, Oido, Pieza } from "../api/tipos";
import {
	asegurarPista,
	corto,
	finDe,
	nuevoId,
	type PlanSimple,
	type Proyecto,
	type Trozo,
	vaciarHueco,
} from "../proyecto/modelo";
import { pasoDeCompas } from "./rejilla";
import { encaje, transponer } from "./tono";
import { claveDe, limpiarTonos } from "./tonoMashup";
import { ponerTransicion, porQueNo, type Transicion } from "./transiciones";

export interface CancionAuto {
	id: string;
	nombre: string;
	analisis: Analisis;
	oido: Oido;
}
export type Deseos = PlanSimple["deseos"];
export type Bloque = PlanSimple["bloques"][number];
export const DESEOS_NORMALES: Deseos = { voz: "repartida", largo: "normal", fuerza: "normal" };

const MUSICA: readonly Pieza[] = ["bateria", "bajo", "melodia"];

// ------------------------------------------------------------------ azar que se puede repetir

function azarDe(semilla: number): () => number {
	let s = semilla >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = Math.imul(s ^ (s >>> 15), 1 | s);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

// ------------------------------------------------------------------ velocidad y tono

/** La velocidad a medio camino, contando que una canción puede estar medida al doble o a la mitad. */
export function velocidadComun(a: number, b: number): number {
	let x = a;
	while (x > 150) x /= 2;
	while (x < 70) x *= 2;
	let y = b;
	while (y / x > Math.SQRT2) y /= 2;
	while (y / x < Math.SQRT1_2) y *= 2;
	return Math.round(Math.sqrt(x * y) * 2) / 2;
}

/** Cuánto se parecen dos conjuntos de notas (0 a 1); `mover` sube el primero esos semitonos. */
function parecido(voz: readonly number[], musica: readonly number[], mover: number): number | null {
	let uv = 0;
	let u = 0;
	let v = 0;
	for (let k = 0; k < 12; k++) {
		const x = voz[(((k - mover) % 12) + 12) % 12]!;
		const y = musica[k]!;
		uv += Math.sqrt(x * y);
		u += x;
		v += y;
	}
	return u > 0 && v > 0 ? uv / Math.sqrt(u * v) : null;
}

function notasMedias(compases: readonly (readonly number[])[]): number[] {
	const r = new Array<number>(12).fill(0);
	for (const c of compases) for (let k = 0; k < 12; k++) r[k]! += Math.sqrt(c[k]!);
	return r.map((x) => x * x);
}

/** Cuántos semitonos mover cada canción para que la voz de cada una pegue con la música de la otra. */
export function tonosComunes(a: CancionAuto, b: CancionAuto): [number, number] {
	const [va, ma, vb, mb] = [a.oido.notas_voz, a.oido.notas_musica, b.oido.notas_voz, b.oido.notas_musica].map(
		notasMedias,
	) as [number[], number[], number[], number[]];
	const ka = claveDe(a.analisis);
	const kb = claveDe(b.analisis);
	const puntos: { d: number; p: number }[] = [];
	for (let d = -5; d <= 6; d++) {
		const p = (parecido(vb, ma, d) ?? 0) + (parecido(va, mb, -d) ?? 0) + (parecido(mb, ma, d) ?? 0);
		puntos.push({ d, p });
	}
	const max = Math.max(...puntos.map((x) => x.p));
	const min = Math.min(...puntos.map((x) => x.p));
	let mejor = 0;
	let mejorNota = Number.NEGATIVE_INFINITY;
	for (const { d, p } of puntos) {
		const e = ka && kb ? encaje(ka, transponer(kb, d)) : null;
		const nota = (p - min) / Math.max(1e-9, max - min) + (e ? 0.25 : 0) - 0.09 * Math.abs(d);
		if (nota > mejorNota) {
			mejorNota = nota;
			mejor = d;
		}
	}
	// Un semitono lo pone una sola canción; más, a medias: así ninguna voz suena rara
	const deA = Math.abs(mejor) <= 1 ? 0 : -Math.trunc(mejor / 2);
	return [deA, mejor + deA];
}

// ------------------------------------------------------------------ el guion

interface Hueco {
	titulo: string;
	compases: number;
	musica: 0 | 1;
	voz: 0 | 1 | null;
	/** Qué clase de voz se busca */
	quiere: "verso" | "estribillo";
	/** Cuánta batería y bajo (0 a 1) */
	fuerza: number;
	piezas: readonly Pieza[];
	transicion: Transicion | null;
}

const h = (
	titulo: string,
	compases: number,
	musica: 0 | 1,
	voz: 0 | 1 | null,
	quiere: "verso" | "estribillo",
	fuerza: number,
	transicion: Transicion | null = null,
	piezas: readonly Pieza[] = MUSICA,
): Hueco => ({ titulo, compases, musica, voz, quiere, fuerza, piezas, transicion });

// 0 es la canción que abre y 1 la otra. Cada guion es una forma distinta de contar el mashup.
const GUIONES: (() => Hueco[])[] = [
	// La primera se presenta y la voz de la otra aparece por sorpresa en el estribillo
	() => [
		h("Entrada", 4, 0, null, "verso", 0.4),
		h("Verso", 8, 0, 0, "verso", 0.6),
		h("Estribillo", 8, 0, 1, "estribillo", 1, "subida"),
		h("Cambio", 8, 1, 0, "verso", 0.8, "graves"),
		h("Estribillo", 8, 1, 0, "estribillo", 1),
		h("Calma", 4, 0, 1, "verso", 0.1, "cruce", ["melodia"]),
		h("Final", 8, 0, 1, "estribillo", 1, "redoble"),
		h("Final", 8, 0, 0, "estribillo", 1),
		h("Salida", 4, 0, null, "verso", 0.7),
	],
	// Empieza por lo que todo el mundo canta
	() => [
		h("Gancho", 4, 0, 1, "estribillo", 0.1, null, ["melodia"]),
		h("Estribillo", 8, 0, 1, "estribillo", 1, "paron"),
		h("Verso", 8, 0, 0, "verso", 0.7),
		h("Cambio", 8, 1, 0, "estribillo", 1, "graves"),
		h("Verso", 8, 1, 1, "verso", 0.7),
		h("Calma", 4, 1, 0, "verso", 0.1, "cruce", ["melodia"]),
		h("Final", 8, 0, 0, "estribillo", 1, "redoble"),
		h("Final", 8, 0, 1, "estribillo", 1, "voz"),
		h("Salida", 4, 0, null, "verso", 0.6),
	],
	// Las dos voces se contestan
	() => [
		h("Entrada", 4, 0, null, "verso", 0.4),
		h("Verso", 8, 0, 1, "verso", 0.6),
		h("Respuesta", 4, 0, 0, "estribillo", 0.9),
		h("Respuesta", 4, 0, 1, "estribillo", 0.9),
		h("Cambio", 8, 1, 0, "verso", 0.8, "graves"),
		h("Estribillo", 8, 1, 1, "estribillo", 1, "subida"),
		h("Calma", 4, 1, 0, "verso", 0.1, "cruce", ["melodia"]),
		h("Final", 8, 0, 0, "estribillo", 1, "paron"),
		h("Final", 8, 0, 1, "estribillo", 1),
		h("Salida", 4, 0, null, "verso", 0.7),
	],
	// La música cambia dos veces y acaba arriba
	() => [
		h("Entrada", 4, 0, null, "verso", 0.6),
		h("Verso", 8, 0, 0, "verso", 0.7),
		h("Cambio", 8, 1, 0, "estribillo", 1, "graves"),
		h("Verso", 8, 1, 1, "verso", 0.7),
		h("Estribillo", 8, 0, 1, "estribillo", 1, "graves"),
		h("Calma", 4, 0, 0, "verso", 0.1, "cruce", ["melodia"]),
		h("Final", 8, 1, 0, "estribillo", 1, "redoble"),
		h("Final", 8, 1, 1, "estribillo", 1),
		h("Salida", 4, 1, null, "verso", 0.7),
	],
];

function guion(semilla: number, deseos: Deseos, azar: () => number): Hueco[] {
	let lista = GUIONES[semilla % GUIONES.length]!();
	if (deseos.largo === "corto") {
		// Se queda lo principal: entrada, dos cambios y el final
		const sobra = lista.findIndex((x) => x.titulo === "Verso" && x.musica === 1);
		const quitar = new Set([sobra >= 0 ? sobra : 4, lista.findIndex((x) => x.titulo === "Final")]);
		lista = lista.filter((_, i) => !quitar.has(i));
	} else if (deseos.largo === "largo") {
		const calma = lista.findIndex((x) => x.titulo === "Calma");
		const m = lista[calma]!.musica;
		const otra = (1 - m) as 0 | 1;
		lista.splice(
			calma + 1,
			0,
			h("Verso", 8, m, otra, "verso", 0.7, "redoble"),
			h("Estribillo", 8, otra, m, "estribillo", 1, "graves"),
			h("Verso", 8, otra, otra, "verso", 0.7),
		);
	}
	if (deseos.fuerza === "tranquila") {
		for (const x of lista) {
			x.fuerza *= 0.65;
			if (x.transicion === "redoble" || x.transicion === "subida") x.transicion = "cruce";
			if (x.transicion === "paron") x.transicion = "voz";
		}
	} else if (deseos.fuerza === "fuerte") {
		for (const x of lista) {
			if (x.titulo !== "Calma" && x.titulo !== "Gancho") x.fuerza = Math.max(0.85, x.fuerza);
			if (x.transicion === "cruce" && x.titulo !== "Calma") x.transicion = "subida";
			if (x.transicion === null && x.titulo === "Final") x.transicion = azar() < 0.5 ? "redoble" : "paron";
		}
	}
	return lista;
}

/** Reparte las voces según lo que se pida: siempre se oyen las dos canciones. */
function repartirVoces(lista: Hueco[], mas: 0 | 1 | null): void {
	if (mas === null) return;
	const otra = (1 - mas) as 0 | 1;
	const suyos = lista.filter((x) => x.voz === otra);
	// A la otra le quedan un estribillo y, si hay más, uno de cada tres bloques
	const quedan = Math.max(1, Math.floor(suyos.length / 3));
	const orden = [...suyos].sort((a, b) => Number(b.quiere === "estribillo") - Number(a.quiere === "estribillo"));
	for (const x of orden.slice(quedan)) x.voz = mas;
}

// ------------------------------------------------------------------ elegir de dónde sale cada cosa

class Material {
	readonly paso: number;
	readonly n: number;
	private readonly lleno: number[];
	constructor(
		readonly c: CancionAuto,
		tempo: number,
		readonly tono: number,
	) {
		this.paso = pasoDeCompas(c.analisis.tempo, tempo);
		this.n = Math.min(c.analisis.compases.length - 1, c.oido.notas_voz.length);
		// Cuánta batería y bajo hay en cada compás, comparado con lo más fuerte de la canción
		const nivel = (pieza: Pieza) => {
			const f = c.oido.fuerza[pieza];
			const alto = percentil(f, 0.9);
			return f.map((x) => (alto < -45 ? 0.5 : Math.min(1, Math.max(0, (x - alto + 15) / 12))));
		};
		const [bateria, bajo] = [nivel("bateria"), nivel("bajo")];
		this.lleno = bateria.map((x, i) => 0.6 * x + 0.4 * bajo[i]!);
	}
	/** Compases de la canción que ocupan `compases` del mashup */
	largo(compases: number): number {
		return compases * this.paso;
	}
	media(valores: readonly number[], desde: number, largo: number): number {
		let s = 0;
		let k = 0;
		for (let i = Math.floor(desde); i < Math.min(this.n, desde + largo); i++) {
			s += valores[i] ?? 0;
			k++;
		}
		return k ? s / k : 0;
	}
	fuerza(desde: number, largo: number): number {
		return this.media(this.lleno, desde, largo);
	}
	canta(desde: number, largo: number): number {
		return this.media(this.c.analisis.voz_por_compas, desde, largo);
	}
	/** Volumen medio de unas piezas juntas, en decibelios (sin contar los compases callados) */
	volumen(piezas: readonly Pieza[], desde: number, largo: number): number {
		let s = 0;
		let k = 0;
		for (let i = Math.floor(desde); i < Math.min(this.n, desde + largo); i++) {
			const e = piezas.reduce((x, p) => x + 10 ** ((this.c.oido.fuerza[p][i] ?? -90) / 10), 0);
			if (e < 1e-5) continue;
			s += e;
			k++;
		}
		return k ? 10 * Math.log10(s / k) : -90;
	}
	/** Principios de frase: los de cada parte y, dentro, cada cuatro compases del mashup */
	frases(largo: number): number[] {
		const salto = Math.max(1, this.largo(4));
		const r = new Set<number>();
		for (const p of this.c.analisis.partes)
			for (let x = p.desde_compas; x < p.hasta_compas; x += salto) if (x + largo <= this.n) r.add(x);
		return [...r].sort((a, b) => a - b);
	}
	parte(compas: number) {
		return this.c.analisis.partes.find((p) => compas >= p.desde_compas && compas < p.hasta_compas);
	}
}

function percentil(v: readonly number[], q: number): number {
	const o = [...v].sort((a, b) => a - b);
	return o[Math.min(o.length - 1, Math.floor(q * o.length))] ?? 0;
}

/** Lo bien que pega la voz de una canción con la música de otra, compás a compás (0,5 si no hay notas que comparar). */
function pega(voz: Material, desdeVoz: number, musica: Material, desdeMusica: number, compases: number): number {
	let s = 0;
	let k = 0;
	const mover = voz.tono - musica.tono;
	for (let i = 0; i < compases; i++) {
		const x = voz.c.oido.notas_voz[Math.floor(desdeVoz + i * voz.paso)];
		const y = musica.c.oido.notas_musica[Math.floor(desdeMusica + i * musica.paso)];
		const p = x && y ? parecido(x, y, mover) : null;
		if (p !== null) {
			s += p;
			k++;
		}
	}
	return k ? s / k : 0.5;
}

interface Hecho {
	voz: Map<string, number>;
	musica: Map<string, number>;
	/** Donde se quedó la música de cada canción, para seguirla */
	sigue: { cancion: string; compas: number } | null;
}
const anotar = (m: Map<string, number>, clave: string) => m.set(clave, (m.get(clave) ?? 0) + 1);

function elegirVoz(m: Material, x: Hueco, hecho: Hecho, azar: () => number, evitar?: number): number {
	const largo = m.largo(x.compases);
	let mejor = 0;
	let nota = Number.NEGATIVE_INFINITY;
	for (const desde of m.frases(largo)) {
		const parte = m.parte(desde);
		if (!parte) continue;
		const tipo = parte.tipo === "estribillo" ? "estribillo" : "verso";
		let p = 1.6 * m.canta(desde, largo) + (m.canta(desde, m.paso) > 0.3 ? 0.3 : 0);
		if (tipo === x.quiere) p += 0.7;
		if (desde === parte.desde_compas) p += 0.45;
		// Que no se salga a otra parte a media frase
		if (desde + largo > parte.hasta_compas + 1e-6) p -= 0.35;
		p -= 0.5 * (hecho.voz.get(`${m.c.id}|${desde}`) ?? 0);
		if (desde === evitar) p -= 5;
		p += 0.3 * azar();
		if (p > nota) {
			nota = p;
			mejor = desde;
		}
	}
	return mejor;
}

function elegirMusica(
	m: Material,
	x: Hueco,
	voz: { m: Material; desde: number } | null,
	hecho: Hecho,
	azar: () => number,
	evitar?: number,
): number {
	const largo = m.largo(x.compases);
	// La voz con su propia música: tal como es la canción
	if (voz && voz.m === m && voz.desde + largo <= m.n && voz.desde !== evitar) return voz.desde;
	let mejor = 0;
	let nota = Number.NEGATIVE_INFINITY;
	for (const desde of m.frases(largo)) {
		let p = -1.3 * Math.abs(m.fuerza(desde, largo) - x.fuerza);
		if (x.piezas.length === 1) p = Math.min(0, m.volumen(x.piezas, desde, largo) + 30) / 12;
		if (voz) p += 5 * pega(voz.m, voz.desde, m, desde, x.compases);
		if (m.parte(desde)?.desde_compas === desde) p += 0.12;
		if (hecho.sigue?.cancion === m.c.id && Math.abs(hecho.sigue.compas - desde) < 1e-6) p += 0.3;
		p -= 0.15 * (hecho.musica.get(`${m.c.id}|${desde}`) ?? 0);
		// La entrada, si puede ser, desde el principio de la canción; la salida, hacia el final
		if (x.titulo === "Entrada" && desde < 5) p += 0.5;
		if (x.titulo === "Salida") p += 0.4 * (desde / m.n) - 0.4 * m.canta(desde, largo);
		if (desde === evitar) p -= 5;
		p += 0.15 * azar();
		if (p > nota) {
			nota = p;
			mejor = desde;
		}
	}
	return mejor;
}

const cancionesDe = (a: CancionAuto, b: CancionAuto, plan: Pick<PlanSimple, "tempo" | "tonos">) =>
	Object.fromEntries([a, b].map((c) => [c.id, new Material(c, plan.tempo, plan.tonos[c.id] ?? 0)])) as Record<
		string,
		Material
	>;

/** Piensa un mashup entero. Con la misma semilla y los mismos deseos sale siempre el mismo. */
export function planear(a: CancionAuto, b: CancionAuto, semilla: number, deseos: Deseos): PlanSimple {
	const azar = azarDe(semilla * 7919 + 17);
	const tempo = velocidadComun(a.analisis.tempo, b.analisis.tempo);
	const [ta, tb] = tonosComunes(a, b);
	const tonos = { [a.id]: ta, [b.id]: tb };
	const material = cancionesDe(a, b, { tempo, tonos });
	// Los guiones pares los abre una canción y los impares la otra; al dar la vuelta a todos, al revés
	const abre = (semilla + Math.floor(semilla / GUIONES.length)) % 2 === 0 ? a : b;
	const dos = [abre, abre === a ? b : a] as const;
	const lista = guion(semilla, deseos, azar);
	const mas = deseos.voz === "repartida" ? null : (deseos.voz === "primera") === (abre === a) ? 0 : 1;
	repartirVoces(lista, mas);

	const hecho: Hecho = { voz: new Map(), musica: new Map(), sigue: null };
	const bloques: Bloque[] = [];
	let inicio = 0;
	for (const x of lista) {
		const mv = x.voz === null ? null : material[dos[x.voz].id]!;
		const mm = material[dos[x.musica].id]!;
		const desdeVoz = mv ? elegirVoz(mv, x, hecho, azar) : null;
		const desdeMusica = elegirMusica(mm, x, mv ? { m: mv, desde: desdeVoz! } : null, hecho, azar);
		if (mv) anotar(hecho.voz, `${mv.c.id}|${desdeVoz}`);
		anotar(hecho.musica, `${mm.c.id}|${desdeMusica}`);
		hecho.sigue = { cancion: mm.c.id, compas: desdeMusica + mm.largo(x.compases) };
		bloques.push({
			titulo: x.titulo,
			inicio,
			compases: x.compases,
			musica: mm.c.id,
			desdeMusica,
			piezas: [...x.piezas],
			voz: mv?.c.id ?? null,
			desdeVoz,
			transicion: x.transicion,
			fuerza: x.fuerza,
			quiere: x.quiere,
		});
		inicio += x.compases;
	}
	return { semilla, deseos, tempo, tonos, abre: abre.id, bloques };
}

/** Otra idea para un solo bloque: cambia la voz, la música o las dos, y lo demás se queda igual. */
export function cambiarBloque(a: CancionAuto, b: CancionAuto, plan: PlanSimple, i: number, vez: number): PlanSimple {
	const material = cancionesDe(a, b, plan);
	const viejo = plan.bloques[i]!;
	const azar = azarDe(plan.semilla * 131 + i * 17 + vez * 104729);
	const otra = (id: string) => (id === a.id ? b.id : a.id);
	const nuevo: Bloque = { ...viejo };
	// Se turna: otra frase de la misma voz, la voz de la otra canción, otra música
	const turno = vez % 3;
	if (turno === 1 && nuevo.voz) nuevo.voz = otra(nuevo.voz);
	if (turno === 2 && viejo.titulo !== "Salida") nuevo.musica = otra(nuevo.musica);
	const hueco = { ...nuevo, musica: 0, voz: 0 } as unknown as Hueco;
	const hecho: Hecho = { voz: new Map(), musica: new Map(), sigue: null };
	for (const [k, x] of plan.bloques.entries()) {
		if (k === i) continue;
		if (x.voz) anotar(hecho.voz, `${x.voz}|${x.desdeVoz}`);
		anotar(hecho.musica, `${x.musica}|${x.desdeMusica}`);
	}
	const mv = nuevo.voz ? material[nuevo.voz]! : null;
	nuevo.desdeVoz = mv
		? elegirVoz(mv, hueco, hecho, azar, nuevo.voz === viejo.voz ? (viejo.desdeVoz ?? undefined) : undefined)
		: null;
	nuevo.desdeMusica = elegirMusica(
		material[nuevo.musica]!,
		hueco,
		mv ? { m: mv, desde: nuevo.desdeVoz! } : null,
		hecho,
		azar,
		!mv && nuevo.musica === viejo.musica ? viejo.desdeMusica : undefined,
	);
	return { ...plan, bloques: plan.bloques.map((x, k) => (k === i ? nuevo : x)) };
}

/** Lo bien que pega de media la voz con la música de la otra canción en un plan (0 a 1). */
export function notaDelPlan(a: CancionAuto, b: CancionAuto, plan: PlanSimple): number {
	const material = cancionesDe(a, b, plan);
	const cruzados = plan.bloques.filter((x) => x.voz && x.voz !== x.musica);
	if (!cruzados.length) return 0;
	const s = cruzados.map((x) => pega(material[x.voz!]!, x.desdeVoz!, material[x.musica]!, x.desdeMusica, x.compases));
	return s.reduce((p, q) => p + q, 0) / s.length;
}

// ------------------------------------------------------------------ del plan al proyecto

/**
 * El momento más callado de la voz cerca de `compas` (en compases de la canción), entre `antes` y `despues` compases:
 * ahí se corta, para no partir una palabra.
 */
export function respiro(oido: Oido, compas: number, antes: number, despues: number): number {
	const k = oido.por_compas;
	const centro = Math.round(compas * k);
	const desde = Math.max(0, Math.round((compas - antes) * k));
	const hasta = Math.min(oido.voz_fina.length - 1, Math.round((compas + despues) * k));
	let mejor = Math.min(Math.max(centro, 0), Math.max(0, oido.voz_fina.length - 1));
	let nota = Number.POSITIVE_INFINITY;
	for (let i = desde; i <= hasta; i++) {
		// Lo que suena justo a los dos lados del corte, y un poco de cariño por no irse lejos
		const v = Math.max(oido.voz_fina[i - 1] ?? -90, oido.voz_fina[i] ?? -90);
		const p = Math.max(v, -60) + (12 * Math.abs(i - centro)) / k;
		if (p < nota) {
			nota = p;
			mejor = i;
		}
	}
	return mejor / k;
}

const aVeces = (db: number, min: number, max: number) =>
	Math.round(100 * Math.min(max, Math.max(min, 10 ** (db / 20)))) / 100;

/** Convierte el plan en un proyecto de Montaje. */
export function montarPlan(a: CancionAuto, b: CancionAuto, plan: PlanSimple): Proyecto {
	const material = cancionesDe(a, b, plan);
	const analisis = { [a.id]: a.analisis, [b.id]: b.analisis };
	const abre = plan.abre === b.id ? b : a;
	const otra = abre === a ? b : a;
	const p: Proyecto = {
		version: 1,
		nombre: `${corto(a.nombre)} × ${corto(b.nombre)}`,
		tempo: plan.tempo,
		base: abre.id,
		canciones: [abre.id, otra.id],
		pistas: [],
		ignoradas: [],
		origen: "simple",
		tonos: limpiarTonos(plan.tonos),
		simple: plan,
	};
	if (!p.tonos) delete p.tonos;
	for (const c of [abre, otra]) for (const pieza of ["voz", ...MUSICA] as const) asegurarPista(p, c.id, pieza);
	const final = plan.bloques.reduce((x, y) => Math.max(x, y.inicio + y.compases), 0) * 4;

	// Las dos músicas, igual de fuertes; y la voz por encima de la música como en las canciones de verdad
	const tipico = (m: Material, piezas: readonly Pieza[]) => m.volumen(piezas, 0, m.n);
	const nivel = Math.min(...Object.values(material).map((m) => tipico(m, MUSICA)));
	const sobre =
		Object.values(material)
			.map((m) => tipico(m, ["voz"]) - tipico(m, MUSICA))
			.reduce((x, y) => x + y, 0) / 2;

	const entranEn: string[][] = [];
	let vozAntes = null as { trozo: Trozo; cancion: string; hasta: number } | null;
	let musicaAntes = null as { cancion: string; piezas: Map<Pieza, Trozo>; hasta: number } | null;

	for (const [i, x] of plan.bloques.entries()) {
		const desde = x.inicio * 4;
		const duracion = x.compases * 4;
		const mm = material[x.musica]!;
		const ganancia = nivel - tipico(mm, MUSICA) + (x.piezas.length === 1 ? 2.5 : 0);
		entranEn[i] = [];

		// Música: si la canción sigue donde estaba, es el mismo trozo, más largo
		const piezas = new Map<Pieza, Trozo>();
		const sigue: boolean = musicaAntes?.cancion === x.musica && Math.abs(musicaAntes.hasta - x.desdeMusica) < 1e-6;
		for (const pieza of x.piezas) {
			const anterior: Trozo | undefined = sigue ? musicaAntes?.piezas.get(pieza) : undefined;
			const volumen = aVeces(ganancia, 0.4, 1.4);
			if (anterior && Math.abs(anterior.volumen - volumen) < 0.02) {
				anterior.duracion += duracion;
				piezas.set(pieza, anterior);
				continue;
			}
			const t: Trozo = {
				id: nuevoId("t"),
				inicio: desde,
				duracion,
				desdeCompas: x.desdeMusica,
				tono: 0,
				volumen,
				entrada: "golpe",
				nombre: x.titulo,
			};
			asegurarPista(p, x.musica, pieza).trozos.push(t);
			piezas.set(pieza, t);
			entranEn[i]!.push(t.id);
		}
		musicaAntes = { cancion: x.musica, piezas, hasta: x.desdeMusica + mm.largo(x.compases) };

		// Voz: entra y sale donde respira, no a mitad de una palabra
		if (x.voz === null || x.desdeVoz === null) {
			vozAntes = null;
			continue;
		}
		const mv = material[x.voz]!;
		const o = mv.c.oido;
		const finVoz = x.desdeVoz + mv.largo(x.compases);
		if (vozAntes?.cancion === x.voz && Math.abs(vozAntes.hasta - x.desdeVoz) < 1e-6) {
			vozAntes.hasta = finVoz;
			const fin = respiro(o, finVoz, 0.4 * mv.paso, 0.5 * mv.paso);
			vozAntes.trozo.duracion = Math.min(final, desde + ((fin - x.desdeVoz) / mv.paso) * 4) - vozAntes.trozo.inicio;
			continue;
		}
		const entra = respiro(o, x.desdeVoz, i === 0 ? 0 : 0.75 * mv.paso, 0.2 * mv.paso);
		const sale = respiro(o, finVoz, 0.4 * mv.paso, 0.5 * mv.paso);
		const pulso = (compas: number) => desde + ((compas - x.desdeVoz!) / mv.paso) * 4;
		const musica = mm.volumen(x.piezas, x.desdeMusica, mm.largo(x.compases)) + ganancia;
		const falta = musica + sobre + 1 - mv.volumen(["voz"], x.desdeVoz, mv.largo(x.compases));
		const normal = nivel - tipico(mv, MUSICA);
		const inicio = Math.max(0, pulso(entra));
		const t: Trozo = {
			id: nuevoId("t"),
			inicio,
			duracion: Math.min(final, pulso(sale)) - inicio,
			desdeCompas: x.desdeVoz + ((inicio - desde) / 4) * mv.paso,
			tono: 0,
			volumen: aVeces(Math.min(normal + 5, Math.max(normal - 4, falta)), 0.35, 1.6),
			entrada: "limpia",
			largoEntrada: 0.25,
			salida: "eco",
			largoSalida: 1,
			nombre: x.titulo,
		};
		// Dos voces nunca a la vez: la que entra manda
		if (vozAntes && finDe(vozAntes.trozo) > inicio)
			vozAntes.trozo.duracion = Math.max(1, inicio - vozAntes.trozo.inicio);
		const pista = asegurarPista(p, x.voz, "voz");
		vaciarHueco(pista, t.inicio, finDe(t), mv.paso);
		pista.trozos.push(t);
		vozAntes = { trozo: t, cancion: x.voz, hasta: finVoz };
	}
	for (const pista of p.pistas) pista.trozos.sort((x, y) => x.inicio - y.inicio);

	// Transiciones entre bloques: solo mueven la música, la voz ya entra y sale en su sitio
	for (const [i, x] of plan.bloques.entries()) {
		if (!x.transicion || i === 0) continue;
		const pulso = x.inicio * 4;
		const salen = p.pistas
			.filter((q) => q.pieza !== "voz")
			.flatMap((q) => q.trozos.filter((t) => Math.abs(finDe(t) - pulso) < 1e-6).map((t) => t.id));
		const junta = { pulso, entran: entranEn[i]!, salen };
		const cual = porQueNo(p, analisis, junta, x.transicion) ? "cruce" : x.transicion;
		ponerTransicion(p, analisis, junta, cual, true);
	}

	// El principio se abre y el final se apaga
	for (const pista of p.pistas) {
		if (pista.pieza === "voz") continue;
		const primero = pista.trozos[0];
		if (primero?.inicio === 0 && primero.desdeCompas > 0) {
			primero.entrada = "filtro";
			primero.largoEntrada = Math.min(8, primero.duracion / 2);
		}
		const ultimo = pista.trozos.at(-1);
		if (ultimo && Math.abs(finDe(ultimo) - final) < 1e-6) {
			ultimo.salida = "largo";
			ultimo.largoSalida = Math.min(12, ultimo.duracion / 2);
		}
	}
	return p;
}

/** Con las claves en orden: al guardar y volver a abrir un mashup, el orden cambia. */
const enOrden = (_clave: string, v: unknown) =>
	v && typeof v === "object" && !Array.isArray(v)
		? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
		: v;

/** Una marca del montaje, para saber si se ha tocado a mano después. */
export function huella(p: Pick<Proyecto, "pistas" | "tempo" | "tonos">): number {
	const texto = JSON.stringify(
		[
			p.tempo,
			p.tonos ?? {},
			p.pistas.map((x) => [
				x.cancion,
				x.pieza,
				x.volumen,
				x.silenciada,
				x.trozos.map(({ id: _i, nombre: _n, ...t }) => t),
			]),
		],
		enOrden,
	);
	let r = 5381;
	for (let i = 0; i < texto.length; i++) r = (Math.imul(r, 33) ^ texto.charCodeAt(i)) >>> 0;
	return r;
}
