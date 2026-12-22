// Los dos dibujos del vídeo, fotograma a fotograma, en un lienzo 2D:
// - «mezcla»: la pantalla del Montaje (línea de tiempo con la raya moviéndose, medidores y luces);
// - «redes»: los nombres de las canciones, barras que se mueven con la música, cuál suena y el enlace.
// Se dibuja siempre en un tamaño de diseño (1920 de ancho o de alto) y se escala al tamaño del vídeo.
import type { Pieza } from "../api/tipos";
import { NOMBRE_PIEZA } from "../componentes/comunes";
import {
	type CancionEnVideo,
	type Escena,
	fuerzaCancion,
	fuerzaPista,
	fuerzaTrozo,
	parteEn,
	partesQueSuenan,
	piezasQueSuenan,
	reloj,
} from "./escena";
import type { Lectura } from "./senal";

export type Lienzo2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface Paleta {
	bg: string;
	p0: string;
	p1: string;
	p2: string;
	ln: string;
	tx: string;
	mu: string;
	acento: string;
	acentoClaro: string;
	led: string;
	ledApagado: string;
	lcdFondo: string;
	lcdTx: string;
	lcdSuave: string;
	pieza: Record<Pieza, string>;
}

/** Colores del tema que se está usando (o los del tema grafito si no hay pantalla). */
export function leerPaleta(): Paleta {
	const css = typeof document !== "undefined" ? getComputedStyle(document.documentElement) : null;
	const v = (nombre: string, otro: string) => css?.getPropertyValue(nombre).trim() || otro;
	return {
		bg: v("--bg", "#2b353b"),
		p0: v("--p0", "#34424a"),
		p1: v("--p1", "#3d4b52"),
		p2: v("--p2", "#4e5d64"),
		ln: v("--ln", "#1f282d"),
		tx: v("--tx", "#e3eaed"),
		mu: v("--mu", "#a5b4bb"),
		acento: v("--acento", "#ff9a2e"),
		acentoClaro: v("--acento-claro", "#ffc277"),
		led: v("--led", "#a8f052"),
		ledApagado: v("--led-apagado", "#2b3a1c"),
		lcdFondo: v("--lcd-fondo", "#172024"),
		lcdTx: v("--lcd-tx", "#d6eef6"),
		lcdSuave: v("--lcd-suave", "#7f99a3"),
		pieza: {
			voz: v("--pieza-voz", "#e491bd"),
			bateria: v("--pieza-bateria", "#eba55a"),
			bajo: v("--pieza-bajo", "#9a99ee"),
			melodia: v("--pieza-melodia", "#6fcba3"),
		},
	};
}

/** Un color «var(--x)» pasado a su valor de verdad (los lienzos no entienden variables CSS). */
export function resolverColor(color: string): string {
	const m = /^var\((--[\w-]+)\)$/.exec(color.trim());
	if (!m || typeof document === "undefined") return color;
	return getComputedStyle(document.documentElement).getPropertyValue(m[1]!).trim() || "#5db6f5";
}

const LETRA = '"Inter Variable", system-ui, sans-serif';
/** Halo más grande que se permite (en píxeles del diseño): lo encendido se nota por el color, no por el brillo. */
const HALO = 3;
const MONO = '"JetBrains Mono Variable", ui-monospace, monospace';

/** Espera a que estén las letras del estudio (si no, el primer fotograma saldría con otra letra). */
export async function cargarLetras(): Promise<void> {
	if (typeof document === "undefined") return;
	await Promise.all([
		document.fonts.load(`400 20px ${LETRA}`),
		document.fonts.load(`800 20px ${LETRA}`),
		document.fonts.load(`700 20px ${MONO}`),
	]).catch(() => {});
}

/** Lo que cambia de un fotograma a otro. */
export interface Momento {
	/** Segundo desde el principio del vídeo. */
	t: number;
	/** Pulso del proyecto que suena. */
	pulso: number;
	lectura: Lectura;
}

// ------------------------------------------------------------------ ayudas

function caja(g: Lienzo2D, x: number, y: number, w: number, h: number, r: number): void {
	g.beginPath();
	g.roundRect(x, y, w, h, r);
}

function degradado(g: Lienzo2D, y0: number, y1: number, arriba: string, abajo: string): CanvasGradient {
	const d = g.createLinearGradient(0, y0, 0, y1);
	d.addColorStop(0, arriba);
	d.addColorStop(1, abajo);
	return d;
}

/** Mezcla dos colores #rrggbb (f = cuánto del segundo). */
export function mezclar(a: string, b: string, f: number): string {
	const ca = rgb(a);
	const cb = rgb(b);
	const c = ca.map((x, i) => Math.round(x + (cb[i]! - x) * f));
	return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

function rgb(c: string): [number, number, number] {
	const m = /^#?([\da-f]{6})/i.exec(c.trim());
	if (m) {
		const n = Number.parseInt(m[1]!, 16);
		return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
	}
	const r = /rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(c);
	return r ? [Number(r[1]), Number(r[2]), Number(r[3])] : [128, 128, 128];
}

/** Pone la letra más grande que quepa en `ancho` (entre `max` y `min`) y devuelve el texto, recortado si hace falta. */
function encajar(g: Lienzo2D, texto: string, ancho: number, max: number, min: number, peso = 800, letra = LETRA) {
	let tam = max;
	g.font = `${peso} ${tam}px ${letra}`;
	while (tam > min && g.measureText(texto).width > ancho) {
		tam = Math.max(min, tam - 2);
		g.font = `${peso} ${tam}px ${letra}`;
	}
	let t = texto;
	while (t.length > 1 && g.measureText(t).width > ancho) t = t.slice(0, -1);
	return { texto: t === texto ? t : `${t.slice(0, -1)}…`, tam };
}

function luz(g: Lienzo2D, x: number, y: number, r: number, fuerza: number, p: Paleta): void {
	g.save();
	if (fuerza > 0.05) {
		g.shadowColor = p.led;
		g.shadowBlur = HALO * fuerza;
	}
	const d = g.createRadialGradient(x - r * 0.3, y - r * 0.4, 0, x, y, r);
	d.addColorStop(0, fuerza > 0.05 ? "#f4ffd8" : "#5d6b4a");
	d.addColorStop(0.45, fuerza > 0.05 ? mezclar(p.ledApagado, p.led, fuerza) : p.ledApagado);
	d.addColorStop(1, fuerza > 0.05 ? "#5da21c" : p.ledApagado);
	g.fillStyle = d;
	g.beginPath();
	g.arc(x, y, r, 0, Math.PI * 2);
	g.fill();
	g.restore();
}

/** Medidor de dos filas de lucecitas (verde, amarillo y rojo arriba del todo), como el de la pantalla. */
function medidor(g: Lienzo2D, x: number, y: number, w: number, h: number, l: Lectura): void {
	const SEG = 22;
	const alto = h / 2 - 2;
	const ancho = w / SEG;
	for (const i of [0, 1] as const) {
		const fy = y + i * (alto + 4);
		const lit = Math.round(l.nivel[i] * SEG);
		const pk = Math.min(SEG - 1, Math.round(l.tope[i] * SEG) - 1);
		for (let s = 0; s < SEG; s++) {
			const f = s / SEG;
			g.globalAlpha = s < lit || s === pk ? 1 : 0.13;
			g.fillStyle = f >= 0.93 ? "#ff5f4f" : f >= 0.74 ? "#f2d24a" : "#8fe04a";
			g.fillRect(x + s * ancho + 1, fy, ancho - 3, alto);
		}
	}
	g.globalAlpha = 1;
}

function osciloscopio(g: Lienzo2D, x: number, y: number, w: number, h: number, l: Lectura, color: string): void {
	g.save();
	g.beginPath();
	g.rect(x, y, w, h);
	g.clip();
	g.strokeStyle = color;
	g.lineWidth = 2.2;
	g.beginPath();
	const mitad = y + h / 2;
	const n = l.onda.length;
	for (let i = 0; i < n; i++) {
		const px = x + (i / (n - 1)) * w;
		const py = mitad - l.onda[i]! * (h / 2) * 0.9;
		if (i === 0) g.moveTo(px, py);
		else g.lineTo(px, py);
	}
	g.stroke();
	g.restore();
}

function lcd(g: Lienzo2D, x: number, y: number, w: number, h: number, p: Paleta): void {
	caja(g, x, y, w, h, 5);
	g.fillStyle = degradado(g, y, y + h, "#121a1d", p.lcdFondo);
	g.fill();
	g.strokeStyle = "#0008";
	g.lineWidth = 2;
	g.stroke();
}

// ------------------------------------------------------------------ la mezcla en pantalla

export const MEZCLA = { ancho: 1920, alto: 1080 } as const;
const ETIQUETAS = 250;
/** Ancho de la columna de canciones de la izquierda. */
const COLUMNA = 372;
const COMPASES_A_LA_VISTA = 16;

export function dibujarMezcla(g: Lienzo2D, e: Escena, m: Momento, p: Paleta): void {
	const W = MEZCLA.ancho;
	const H = MEZCLA.alto;
	g.fillStyle = p.bg;
	g.fillRect(0, 0, W, H);

	// Cabecera: nombre del mashup y el enlace
	g.fillStyle = degradado(g, 0, 72, mezclar(p.p1, "#ffffff", 0.06), mezclar(p.p1, "#000000", 0.12));
	g.fillRect(0, 0, W, 72);
	g.fillStyle = p.ln;
	g.fillRect(0, 71, W, 2);
	g.textBaseline = "middle";
	g.fillStyle = p.tx;
	const titulo = encajar(g, e.nombre, W - 640, 32, 20);
	g.fillText(titulo.texto, 36, 37);
	if (e.enlace) {
		g.font = `700 26px ${LETRA}`;
		g.textAlign = "right";
		g.fillStyle = p.acentoClaro;
		g.fillText(e.enlace, W - 36, 37);
		g.textAlign = "left";
	}

	// Barra de controles: compás y minuto, luces de los pulsos, onda, medidor y la parte en la que está
	const yb = 73;
	const hb = 92;
	g.fillStyle = degradado(g, yb, yb + hb, p.p0, mezclar(p.p0, "#000000", 0.18));
	g.fillRect(0, yb, W, hb);
	g.fillStyle = p.ln;
	g.fillRect(0, yb + hb - 2, W, 2);
	const cy = yb + hb / 2;
	lcd(g, 36, cy - 32, 340, 64, p);
	g.fillStyle = p.lcdSuave;
	g.font = `700 15px ${LETRA}`;
	g.fillText("COMPÁS", 52, cy - 1);
	g.fillStyle = p.lcdTx;
	g.font = `700 40px ${MONO}`;
	const compas = String(Math.floor(m.pulso / 4) + 1);
	g.fillText(compas, 128, cy + 2);
	const anchoCompas = g.measureText(compas).width;
	g.font = `400 17px ${MONO}`;
	g.fillStyle = p.lcdSuave;
	g.fillText(`de ${Math.max(1, Math.ceil(e.total / 4))}`, 136 + anchoCompas, cy + 6);
	g.fillStyle = p.lcdTx;
	g.font = `700 24px ${MONO}`;
	g.textAlign = "right";
	g.fillText(reloj((m.pulso * 60) / e.tempo), 360, cy + 4);
	g.textAlign = "left";
	const pulsoEnCompas = ((Math.floor(m.pulso) % 4) + 4) % 4;
	for (let i = 0; i < 4; i++) luz(g, 420 + i * 34, cy, 11, i === pulsoEnCompas ? 1 : 0, p);
	lcd(g, 580, cy - 32, 300, 64, p);
	osciloscopio(g, 586, cy - 28, 288, 56, m.lectura, "#cfeaf3");
	lcd(g, 900, cy - 32, 400, 64, p);
	medidor(g, 914, cy - 22, 372, 44, m.lectura);
	const parte = parteEn(e.partes, m.pulso);
	if (parte) {
		const estribillo = parte.parte.tipo === "estribillo";
		g.font = `700 22px ${LETRA}`;
		const tx = parte.parte.nombre;
		const w = g.measureText(tx).width + 40;
		caja(g, 1340, cy - 22, w, 44, 6);
		g.fillStyle = estribillo
			? degradado(g, cy - 22, cy + 22, "#ffb062", "#ee8420")
			: degradado(g, cy - 22, cy + 22, "#46555c", "#39464c");
		g.fill();
		g.fillStyle = estribillo ? "#2b1500" : "#dfe8ec";
		g.fillText(tx, 1360, cy + 1);
	}

	// Línea de tiempo
	const y0 = yb + hb + 8;
	// A la izquierda, la columna de canciones con sus partes; el resto, la línea de tiempo
	columnaCanciones(g, e, m, p, 12, y0, COLUMNA - 12, H - y0 - 12);
	g.save();
	g.translate(COLUMNA + 12, 0);
	const Wt = W - COLUMNA - 12;
	const xl = ETIQUETAS;
	const anchoLinea = Wt - xl;
	const ppp = anchoLinea / (COMPASES_A_LA_VISTA * 4); // píxeles por pulso
	const visibles = COMPASES_A_LA_VISTA * 4;
	// La raya avanza hasta un tercio de la pantalla y desde ahí la línea se desliza con ella
	const vista = Math.max(0, Math.min(m.pulso - visibles / 3, Math.max(0, e.total + 8 - visibles)));
	const xDe = (pulso: number) => xl + (pulso - vista) * ppp;

	// Filas: regla, partes de la base y, por canción, su cabecera y sus piezas
	const alRegla = 38;
	const alPartes = 46;
	const alGrupo = 42;
	const filas = e.canciones.reduce((n, c) => n + c.pistas.length, 0);
	const libre = H - y0 - alRegla - alPartes - e.canciones.length * alGrupo - 8;
	const alPista = Math.max(44, Math.min(150, Math.floor(libre / Math.max(1, filas))));

	g.save();
	g.beginPath();
	g.rect(0, y0, Wt, H - y0);
	g.clip();

	// Regla de compases
	g.fillStyle = "#1b2327";
	g.fillRect(xl, y0, anchoLinea, alRegla);
	const cada = ppp * 4 >= 56 ? 1 : ppp * 4 >= 28 ? 2 : 4;
	for (let c = Math.floor(vista / 4); c * 4 <= vista + visibles + 4; c++) {
		const x = xDe(c * 4);
		if (x < xl - 1) continue;
		g.fillStyle = "#ffffff40";
		g.fillRect(x, y0 + alRegla - 12, 1.5, 12);
		for (let k = 1; k < 4; k++) {
			g.fillStyle = "#ffffff1c";
			g.fillRect(x + k * ppp, y0 + alRegla - 6, 1, 6);
		}
		if (c % cada === 0) {
			g.fillStyle = "#c9d6db";
			g.font = `700 17px ${LETRA}`;
			g.fillText(String(c + 1), x + 6, y0 + 15);
		}
	}
	etiquetaFija(g, 0, y0, xl, alRegla, "Compás", p);

	// Partes de la base
	const yp = y0 + alRegla;
	g.fillStyle = mezclar(p.p0, "#000000", 0.25);
	g.fillRect(xl, yp, anchoLinea, alPartes);
	for (const pt of e.partes) {
		const x = xDe(pt.inicio);
		const w = (pt.fin - pt.inicio) * ppp - 3;
		if (x > Wt || x + w < xl) continue;
		const estribillo = pt.parte.tipo === "estribillo";
		const dentro = m.pulso >= pt.inicio && m.pulso < pt.fin;
		g.save();
		caja(g, x, yp + 6, Math.max(3, w), alPartes - 12, 4);
		g.fillStyle = estribillo
			? degradado(g, yp, yp + alPartes, "#ffb062", "#ee8420")
			: degradado(g, yp, yp + alPartes, "#46555c", "#39464c");
		g.fill();
		// La parte en la que se está lleva un borde claro, sin halo
		if (dentro) {
			g.strokeStyle = estribillo ? "#ffd7a8" : "#c9d6db";
			g.lineWidth = 2;
			g.stroke();
		}
		g.restore();
		g.fillStyle = estribillo ? "#fff1dc" : "#c9d6db";
		g.fillRect(x, yp + 6, 3, alPartes - 12);
		if (w > 50) {
			g.save();
			g.beginPath();
			g.rect(Math.max(x, xl), yp, w, alPartes);
			g.clip();
			g.fillStyle = estribillo ? "#2b1500" : "#dfe8ec";
			g.font = `700 18px ${LETRA}`;
			g.fillText(pt.parte.nombre, Math.max(x, xl) + 12, yp + alPartes / 2 + 1);
			g.restore();
		}
	}
	etiquetaFija(g, 0, yp, xl, alPartes, "Partes", p);

	// Canciones y piezas
	let y = yp + alPartes;
	for (const c of e.canciones) {
		g.fillStyle = degradado(g, y, y + alGrupo, mezclar(p.p1, "#000000", 0.1), mezclar(p.p1, "#000000", 0.22));
		g.fillRect(0, y, Wt, alGrupo);
		g.fillStyle = p.ln;
		g.fillRect(0, y, Wt, 1.5);
		const fc = fuerzaCancion(c, m.pulso);
		g.fillStyle = fc > 0.05 ? c.color : mezclar(c.color, p.p1, 0.55);
		g.beginPath();
		g.arc(30, y + alGrupo / 2, 8, 0, Math.PI * 2);
		g.fill();
		g.fillStyle = p.tx;
		const n = encajar(g, c.nombre, 900, 22, 16, 700);
		g.fillText(n.texto, 50, y + alGrupo / 2 + 1);
		if (c.base) {
			const xb = 50 + g.measureText(n.texto).width + 14;
			caja(g, xb, y + 10, 62, alGrupo - 20, 4);
			g.fillStyle = "#0000003a";
			g.fill();
			g.fillStyle = p.mu;
			g.font = `700 15px ${LETRA}`;
			g.fillText("BASE", xb + 11, y + alGrupo / 2 + 1);
		}
		y += alGrupo;
		for (const pista of c.pistas) {
			filaPista(g, e, c, pista, y, alPista, xl, anchoLinea, vista, ppp, m, p);
			y += alPista;
		}
	}

	// La raya
	const xr = xDe(m.pulso);
	g.save();
	g.fillStyle = p.led;
	g.fillRect(xr - 1.5, y0, 3, H - y0);
	g.beginPath();
	g.moveTo(xr - 11, y0);
	g.lineTo(xr + 11, y0);
	g.lineTo(xr, y0 + 15);
	g.closePath();
	g.fill();
	g.restore();
	g.restore();
	g.restore();
}

/** Un color #rrggbb con transparencia. */
function conAlfa(c: string, a: number): string {
	const [r, g, b] = rgb(c);
	return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** La columna de la izquierda, como en el Montaje: cada canción con sus partes, y encendidas las que suenan. */
function columnaCanciones(
	g: Lienzo2D,
	e: Escena,
	m: Momento,
	p: Paleta,
	x: number,
	y: number,
	w: number,
	h: number,
): void {
	const fondo = mezclar(p.p1, "#000000", 0.14);
	caja(g, x, y, w, h, 10);
	g.fillStyle = fondo;
	g.fill();
	g.strokeStyle = p.ln;
	g.lineWidth = 1.5;
	g.stroke();
	g.save();
	caja(g, x, y, w, h, 10);
	g.clip();
	g.textBaseline = "middle";
	g.textAlign = "left";
	g.fillStyle = p.mu;
	g.font = `700 15px ${LETRA}`;
	g.fillText("CANCIONES", x + 18, y + 24);

	const CABECERA = 64;
	const HUECO = 12;
	const filas = e.canciones.reduce((n, c) => n + (c.partes?.length ?? 0), 0);
	const libre = h - 46 - e.canciones.length * (CABECERA + HUECO);
	const alFila = Math.max(22, Math.min(36, Math.floor(libre / Math.max(1, filas))));
	let cy = y + 46;
	for (const c of e.canciones) {
		const fc = fuerzaCancion(c, m.pulso);
		const suena = fc > 0.05;
		// Cabecera: punto de color, nombre, «BASE» y su velocidad y tono
		g.fillStyle = suena ? c.color : mezclar(c.color, fondo, 0.55);
		g.beginPath();
		g.arc(x + 26, cy + 18, 8, 0, Math.PI * 2);
		g.fill();
		const anchoNombre = w - 60 - (c.base ? 72 : 0);
		const n = encajar(g, c.nombre, anchoNombre, 22, 15, 700);
		g.fillStyle = suena ? p.tx : p.mu;
		g.fillText(n.texto, x + 44, cy + 19);
		if (c.base) {
			const xb = x + 44 + g.measureText(n.texto).width + 12;
			caja(g, xb, cy + 7, 58, 24, 4);
			g.fillStyle = "#0000003a";
			g.fill();
			g.fillStyle = p.mu;
			g.font = `700 13px ${LETRA}`;
			g.fillText("BASE", xb + 11, cy + 19);
		}
		if (c.detalle) {
			g.fillStyle = p.mu;
			g.font = `500 15px ${LETRA}`;
			g.fillText(c.detalle, x + 44, cy + 45);
		}
		cy += CABECERA;

		// Sus partes: la que suena, con su color de fondo y la luz encendida
		const suenan = partesQueSuenan(c, m.pulso, e.compasDe);
		for (const [i, pt] of (c.partes ?? []).entries()) {
			if (cy + alFila > y + h - 4) break;
			const activa = suenan.has(i);
			const estribillo = pt.tipo === "estribillo";
			if (activa) {
				const d = g.createLinearGradient(x, 0, x + w, 0);
				d.addColorStop(0, conAlfa(c.color, 0.32));
				d.addColorStop(0.85, conAlfa(c.color, 0));
				g.fillStyle = d;
				g.fillRect(x + 1, cy, w - 2, alFila);
			}
			g.fillStyle = activa ? c.color : conAlfa(c.color, 0.45);
			g.fillRect(x + 1, cy, 4, alFila);
			g.fillStyle = "#00000033";
			g.fillRect(x + 1, cy + alFila - 1, w - 2, 1);
			const tam = Math.round(Math.min(19, alFila * 0.56));
			g.font = `${estribillo ? 700 : 500} ${tam}px ${LETRA}`;
			g.fillStyle = estribillo ? p.acentoClaro : p.tx;
			g.globalAlpha = activa ? 1 : 0.72;
			g.fillText(pt.nombre, x + 20, cy + alFila / 2 + 1);
			g.globalAlpha = 1;
			if (activa) luz(g, x + w - 24, cy + alFila / 2, Math.min(7, alFila * 0.22), 1, p);
			cy += alFila;
		}
		cy += HUECO;
	}
	g.restore();
}

function etiquetaFija(g: Lienzo2D, x: number, y: number, w: number, h: number, texto: string, p: Paleta): void {
	g.fillStyle = degradado(g, y, y + h, mezclar(p.p1, "#000000", 0.18), mezclar(p.p1, "#000000", 0.3));
	g.fillRect(x, y, w, h);
	g.fillStyle = p.mu;
	g.font = `700 15px ${LETRA}`;
	g.fillText(texto.toUpperCase(), x + 18, y + h / 2 + 1);
	g.fillStyle = "#00000055";
	g.fillRect(x + w - 2, y, 2, h);
}

function filaPista(
	g: Lienzo2D,
	e: Escena,
	c: CancionEnVideo,
	pista: CancionEnVideo["pistas"][number],
	y: number,
	h: number,
	xl: number,
	anchoLinea: number,
	vista: number,
	ppp: number,
	m: Momento,
	p: Paleta,
): void {
	const color = p.pieza[pista.pieza];
	const W = xl + anchoLinea;
	// Fondo con las líneas de los compases
	g.fillStyle = mezclar(p.p0, "#000000", pista.silenciada ? 0.35 : 0.22);
	g.fillRect(xl, y, anchoLinea, h);
	for (let pulso = Math.floor(vista); pulso <= vista + anchoLinea / ppp + 1; pulso++) {
		const x = xl + (pulso - vista) * ppp;
		g.fillStyle = pulso % 4 === 0 ? "#ffffff1a" : "#ffffff08";
		g.fillRect(x, y, 1, h);
	}
	g.fillStyle = "#0000004a";
	g.fillRect(xl, y + h - 1, anchoLinea, 1);

	// Trozos
	const picos = e.picos[c.id];
	const onda = picos?.piezas[pista.pieza];
	for (const t of pista.trozos) {
		const x = xl + (t.inicio - vista) * ppp;
		const w = t.duracion * ppp - 1.5;
		if (x > W || x + w < xl) continue;
		const sonando = !pista.silenciada && fuerzaTrozo(t, m.pulso) > 0;
		const ty = y + 3;
		const th = h - 6;
		const franja = Math.min(24, Math.max(16, th * 0.2));
		g.save();
		g.globalAlpha = pista.silenciada ? 0.4 : 1;
		caja(g, x, ty, w, th, 4);
		g.fillStyle = degradado(g, ty, ty + th, mezclar("#182024", color, 0.3), mezclar("#12181b", color, 0.18));
		g.fill();
		g.clip();
		// Franja de título
		g.fillStyle = degradado(g, ty, ty + franja, mezclar(color, "#ffffff", sonando ? 0.35 : 0.22), color);
		g.fillRect(x, ty, w, franja);
		g.fillStyle = "#00000066";
		g.fillRect(x, ty + franja, w, 1);
		// Onda
		if (onda && picos) {
			const mitad = ty + franja + (th - franja) / 2;
			const alto = (th - franja) / 2 - 4;
			g.fillStyle = sonando ? mezclar(color, "#ffffff", 0.15) : color;
			g.globalAlpha = (pista.silenciada ? 0.4 : 1) * 0.9;
			const desde = Math.max(x, xl);
			const hasta = Math.min(x + w, W);
			// Todas las rayitas en un solo trazo: rellenar una vez dentro del recorte cuesta mucho menos que una a una
			g.beginPath();
			let s1 = e.segundoDe(pista, t, vista + (desde - xl) / ppp);
			for (let px = desde; px < hasta; px += 2) {
				const s2 = e.segundoDe(pista, t, vista + (px + 2 - xl) / ppp);
				const a = Math.floor(s1 * picos.porSegundo);
				const b = Math.max(a + 1, Math.floor(s2 * picos.porSegundo));
				let mx = 0;
				for (let i = Math.max(0, a); i < Math.min(onda.length, b); i++) mx = Math.max(mx, onda[i]!);
				const hh = Math.max(0.6, (mx / 255) * alto);
				g.rect(px, mitad - hh, 1.6, hh * 2);
				s1 = s2;
			}
			g.fill();
			g.globalAlpha = pista.silenciada ? 0.4 : 1;
		}
		// Nombre del trozo
		if (w > 50) {
			g.fillStyle = "#1a1206";
			g.font = `700 ${Math.round(franja * 0.68)}px ${LETRA}`;
			g.fillText(t.nombre ?? "", Math.max(x, xl) + 8, ty + franja / 2 + 1);
		}
		g.restore();
		g.strokeStyle = mezclar(color, "#000000", 0.55);
		g.lineWidth = 1.5;
		caja(g, x, ty, w, th, 4);
		g.stroke();
	}

	// Etiqueta con la luz que se enciende cuando suena la pieza
	g.fillStyle = degradado(g, y, y + h, mezclar(p.p1, "#ffffff", 0.04), mezclar(p.p1, "#000000", 0.1));
	g.fillRect(0, y, xl, h);
	g.fillStyle = color;
	g.fillRect(0, y, 5, h);
	g.fillStyle = "#00000055";
	g.fillRect(xl - 2, y, 2, h);
	g.fillRect(0, y + h - 1, xl, 1);
	g.fillStyle = pista.silenciada ? p.mu : p.tx;
	g.font = `700 22px ${LETRA}`;
	g.fillText(NOMBRE_PIEZA[pista.pieza], 26, y + h / 2 + 1);
	luz(g, xl - 34, y + h / 2, 10, fuerzaPista(pista, m.pulso), p);
}

// ------------------------------------------------------------------ la versión para redes

/** Un tamaño de diseño pasado a la calidad elegida (720 líneas en la ligera; lados pares, como pide H.264). */
export function aCalidad(
	d: { ancho: number; alto: number },
	calidad?: "alta" | "ligera",
): { ancho: number; alto: number } {
	if (calidad !== "ligera") return { ...d };
	const par = (x: number) => Math.round((x * 720) / 1080 / 2) * 2;
	return { ancho: par(d.ancho), alto: par(d.alto) };
}

export function tamanoRedes(forma: "vertical" | "horizontal"): { ancho: number; alto: number } {
	return forma === "vertical" ? { ancho: 1080, alto: 1920 } : { ancho: 1920, alto: 1080 };
}

export function dibujarRedes(g: Lienzo2D, e: Escena, m: Momento, p: Paleta, forma: "vertical" | "horizontal"): void {
	const { ancho: W, alto: H } = tamanoRedes(forma);
	const vertical = forma === "vertical";
	const graves = (m.lectura.bandas[2]! + m.lectura.bandas[3]! + m.lectura.bandas[4]! + m.lectura.bandas[5]!) / 4;

	// Fondo: oscuro de estudio, con una luz cálida muy suave que apenas se mueve con los graves
	g.fillStyle = degradado(g, 0, H, mezclar(p.bg, "#000000", 0.15), mezclar(p.bg, "#000000", 0.6));
	g.fillRect(0, 0, W, H);
	const cx = vertical ? W / 2 : W * 0.7;
	const cy = vertical ? H * 0.52 : H * 0.46;
	const brillo = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.55);
	brillo.addColorStop(0, `rgba(255, 154, 46, ${0.04 + graves * 0.04})`);
	brillo.addColorStop(1, "rgba(255, 154, 46, 0)");
	g.fillStyle = brillo;
	g.fillRect(0, 0, W, H);

	// Nombres de las canciones: la que suena, encendida; la que no, apagada
	const margen = vertical ? 90 : 120;
	const anchoNombres = vertical ? W - margen * 2 : W * 0.42;
	g.textBaseline = "alphabetic";
	g.textAlign = vertical ? "center" : "left";
	const xn = vertical ? W / 2 : margen;
	g.fillStyle = p.mu;
	g.font = `700 ${vertical ? 30 : 26}px ${LETRA}`;
	g.letterSpacing = "8px";
	let y = vertical ? 230 : 200;
	g.fillText("MASHUP", xn + (vertical ? 4 : 0), y);
	g.letterSpacing = "0px";
	y += vertical ? 110 : 96;
	const canciones = e.canciones.slice(0, 4);
	canciones.forEach((c, i) => {
		const fuerza = fuerzaCancion(c, m.pulso);
		const encendida = fuerza > 0.05;
		const n = encajar(g, c.nombre.toUpperCase(), anchoNombres, vertical ? 104 : 88, 44, 800);
		g.save();
		g.globalAlpha = 0.38 + 0.62 * Math.min(1, fuerza * 1.5);
		g.fillStyle = encendida ? p.tx : p.mu;
		g.fillText(n.texto, xn, y);
		g.restore();
		// Las piezas que suenan, en su color; o «en silencio»
		const piezas = piezasQueSuenan(c, m.pulso);
		g.font = `600 ${vertical ? 34 : 30}px ${LETRA}`;
		const yp = y + (vertical ? 60 : 52);
		dibujarPiezas(g, piezas, xn, yp, vertical ? "center" : "left", c.color, p);
		y = yp + (vertical ? 70 : 60);
		if (i < canciones.length - 1) {
			g.fillStyle = p.acento;
			g.font = `300 ${vertical ? 76 : 60}px ${LETRA}`;
			g.fillText("×", xn, y + (vertical ? 30 : 20));
			y += vertical ? 130 : 108;
		}
	});

	// Barras que se mueven con la música
	const bandas = m.lectura.bandas;
	const bx0 = vertical ? margen : W * 0.53;
	const bx1 = vertical ? W - margen : W - margen;
	const by = vertical ? Math.max(y + 330, H * 0.6) : H * 0.5;
	const altoMax = vertical ? 300 : 280;
	const paso = (bx1 - bx0) / bandas.length;
	const anchoBarra = paso * 0.62;
	const d = g.createLinearGradient(0, by - altoMax, 0, by);
	d.addColorStop(0, p.acentoClaro);
	d.addColorStop(1, p.acento);
	for (let b = 0; b < bandas.length; b++) {
		const v = bandas[b]!;
		const h = Math.max(6, v * altoMax);
		const x = bx0 + b * paso + (paso - anchoBarra) / 2;
		g.fillStyle = d;
		caja(g, x, by - h, anchoBarra, h, anchoBarra / 2);
		g.fill();
		// Reflejo
		g.globalAlpha = 0.08;
		g.fillStyle = p.acento;
		caja(g, x, by + 10, anchoBarra, h * 0.45, anchoBarra / 2);
		g.fill();
		g.globalAlpha = 1;
	}

	// Luces de los pulsos, a tempo
	const pulsoEnCompas = ((Math.floor(m.pulso) % 4) + 4) % 4;
	const ly = by + (vertical ? 210 : 190);
	const lx = vertical ? W / 2 - 3 * 26 : bx0 + 13;
	for (let i = 0; i < 4; i++) luz(g, lx + i * 52, ly, 13, i === pulsoEnCompas ? 1 : 0, p);

	// Barra del mashup: sus partes y por dónde va
	const px0 = margen;
	const px1 = W - margen;
	const py = vertical ? H - 330 : H - 170;
	const parte = parteEn(e.partes, m.pulso);
	g.textAlign = "left";
	g.font = `700 ${vertical ? 30 : 26}px ${LETRA}`;
	g.fillStyle = parte?.parte.tipo === "estribillo" ? p.acentoClaro : p.tx;
	g.fillText(parte?.parte.nombre ?? "", px0, py - 24);
	g.textAlign = "right";
	g.fillStyle = p.mu;
	g.font = `500 ${vertical ? 28 : 24}px ${MONO}`;
	g.fillText(`${reloj((m.pulso * 60) / e.tempo)} / ${reloj((e.total * 60) / e.tempo)}`, px1, py - 24);
	g.textAlign = "left";
	const xDe = (pulso: number) => px0 + (pulso / Math.max(1, e.total)) * (px1 - px0);
	caja(g, px0, py, px1 - px0, 12, 6);
	g.fillStyle = "#ffffff18";
	g.fill();
	for (const pt of e.partes) {
		const x = xDe(pt.inicio);
		const w = Math.max(2, xDe(pt.fin) - x - 3);
		caja(g, x, py, w, 12, 4);
		g.fillStyle = pt.parte.tipo === "estribillo" ? "#ff9a2e88" : "#ffffff22";
		g.fill();
	}
	caja(g, px0, py, Math.max(12, xDe(m.pulso) - px0), 12, 6);
	g.fillStyle = degradado(g, py, py + 12, p.acentoClaro, p.acento);
	g.fill();
	g.fillStyle = "#fff6ea";
	g.beginPath();
	g.arc(xDe(m.pulso), py + 6, 13, 0, Math.PI * 2);
	g.fill();

	// El enlace a la web
	if (e.enlace) {
		const ey = vertical ? H - 150 : H - 72;
		g.font = `800 ${vertical ? 56 : 44}px ${LETRA}`;
		const tw = g.measureText(e.enlace).width;
		const pw = tw + (vertical ? 110 : 90);
		const ph = vertical ? 104 : 82;
		const ex = W / 2 - pw / 2;
		caja(g, ex, ey - ph / 2, pw, ph, ph / 2);
		g.fillStyle = "#00000059";
		g.fill();
		g.lineWidth = 2;
		g.strokeStyle = p.acento;
		g.stroke();
		g.fillStyle = p.tx;
		g.textAlign = "center";
		g.textBaseline = "middle";
		g.fillText(e.enlace, W / 2, ey + 2);
		g.textAlign = "left";
		g.textBaseline = "alphabetic";
	}
}

function dibujarPiezas(
	g: Lienzo2D,
	piezas: Pieza[],
	x: number,
	y: number,
	alinear: "center" | "left",
	color: string,
	p: Paleta,
): void {
	if (piezas.length === 0) {
		g.fillStyle = p.mu;
		g.globalAlpha = 0.6;
		g.textAlign = alinear;
		g.fillText("en silencio", x, y);
		g.globalAlpha = 1;
		return;
	}
	// Cada pieza con su puntito de color, centradas o desde la izquierda
	const textos = piezas.map((pz) => NOMBRE_PIEZA[pz]);
	const hueco = 46;
	const anchos = textos.map((t) => g.measureText(t).width + 30);
	const total = anchos.reduce((a, b) => a + b, 0) + hueco * (textos.length - 1);
	let px = alinear === "center" ? x - total / 2 : x;
	g.textAlign = "left";
	textos.forEach((t, i) => {
		g.fillStyle = p.pieza[piezas[i]!];
		g.beginPath();
		g.arc(px + 9, y - 11, 9, 0, Math.PI * 2);
		g.fill();
		g.fillStyle = mezclar(color, "#ffffff", 0.55);
		g.fillText(t, px + 30, y);
		px += anchos[i]! + hueco;
	});
	g.textAlign = alinear;
}
