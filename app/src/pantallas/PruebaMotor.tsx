// Prueba técnica: 8 piezas estiradas a la vez sin cortes. Página oculta: #/prueba-motor
import { useState } from "react";
import { api } from "../api/cliente";
import { PIEZAS } from "../api/tipos";
import { CadenaPista } from "../audio/cadena";
import { cargarPieza, contexto, despertar, latencia, nodoConPieza, salida } from "../audio/motor";

interface Resultado {
	piezas: number;
	segundos: number;
	cargaMedia?: number;
	cargaPico?: number;
	cortes?: number;
	sinDatos?: string;
	latenciaMs: number;
	picoSalida: number;
	rmsSalida: number;
}

declare global {
	interface Window {
		resultadoMotor?: Resultado;
	}
}

export function PruebaMotor() {
	const [estado, setEstado] = useState("Listo para probar");
	const [res, setRes] = useState<Resultado | null>(null);

	async function probar(segundos = 20) {
		await despertar();
		const c = contexto();
		const canciones = (await api.canciones()).filter((x) => x.estado === "lista").slice(0, 2);
		if (canciones.length === 0) {
			setEstado("No hay canciones listas");
			return;
		}
		setEstado("Cargando piezas…");
		const cadenas: CadenaPista[] = [];
		for (const [i, cancion] of canciones.entries()) {
			const a = await api.analisis(cancion.id);
			for (const pieza of PIEZAS) {
				const buffer = await cargarPieza(cancion.id, pieza);
				const nodo = await nodoConPieza(c, buffer);
				const cadena = new CadenaPista(c, nodo, salida(), pieza);
				cadena.vol.gain.value = 0.35;
				const t = c.currentTime + 0.3;
				const desde = a.partes.find((p) => p.tipo === "estribillo")?.desde ?? 30;
				// velocidades distintas a propósito, y una pieza afinada
				nodo.schedule({
					outputTime: t,
					active: true,
					input: desde,
					rate: i === 0 ? 1.0 : 0.93,
					semitones: pieza === "voz" && i === 1 ? 2 : 0,
				});
				cadena.env.gain.setValueAtTime(1, t);
				cadenas.push(cadena);
			}
		}
		setEstado(`Sonando ${cadenas.length} piezas estiradas durante ${segundos} s…`);
		// Carga del hilo de audio (Render Capacity API) y cortes (Playout Stats), si el navegador los tiene
		const medidas: { media: number[]; pico: number[]; cortes: number } = { media: [], pico: [], cortes: 0 };
		// biome-ignore lint/suspicious/noExplicitAny: APIs nuevas sin tipos todavía
		const rc = (c as any).renderCapacity;
		if (rc?.start) {
			rc.addEventListener("update", (e: { averageLoad: number; peakLoad: number; underrunRatio: number }) => {
				medidas.media.push(e.averageLoad);
				medidas.pico.push(e.peakLoad);
				if (e.underrunRatio > 0) medidas.cortes++;
			});
			rc.start({ updateInterval: 1 });
		}
		// biome-ignore lint/suspicious/noExplicitAny: APIs nuevas sin tipos todavía
		const stats = (c as any).playbackStats ?? (c as any).playoutStats;
		const antes = stats ? { ...stats.toJSON?.() } : null;
		// Nivel real de la salida: si el motor no suena, aquí sale 0
		const an = c.createAnalyser();
		an.fftSize = 2048;
		salida().connect(an);
		const muestras = new Float32Array(2048);
		let pico = 0;
		let suma = 0;
		let n = 0;
		const medir = setInterval(() => {
			an.getFloatTimeDomainData(muestras);
			for (const x of muestras) {
				pico = Math.max(pico, Math.abs(x));
				suma += x * x;
				n++;
			}
		}, 200);
		await new Promise((r) => setTimeout(r, segundos * 1000));
		clearInterval(medir);
		salida().disconnect(an);
		const despues = stats ? { ...stats.toJSON?.() } : null;
		rc?.stop?.();
		for (const x of cadenas) x.desconectar();
		const prom = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined);
		const r: Resultado = {
			piezas: cadenas.length,
			segundos,
			cargaMedia: prom(medidas.media),
			cargaPico: medidas.pico.length ? Math.max(...medidas.pico) : undefined,
			cortes: rc ? medidas.cortes : undefined,
			sinDatos: rc ? undefined : `renderCapacity no disponible; stats: ${JSON.stringify({ antes, despues })}`,
			latenciaMs: Math.round(latencia().total * 1000),
			picoSalida: Math.round(pico * 1000) / 1000,
			rmsSalida: Math.round(Math.sqrt(suma / Math.max(1, n)) * 1000) / 1000,
		};
		window.resultadoMotor = r;
		setRes(r);
		setEstado("Terminado");
	}

	return (
		<main style={{ padding: 24, display: "flex", flexDirection: "column", gap: 12, maxWidth: 700 }}>
			<h1 style={{ margin: 0 }}>Prueba del motor</h1>
			<p className="suave">Ocho piezas estiradas y una afinada, a la vez. Mide la carga del hilo de audio.</p>
			<button type="button" className="primario" onClick={() => probar()}>
				Probar 20 segundos
			</button>
			<p>{estado}</p>
			{res && (
				<pre className="panel" style={{ padding: 12 }}>
					{JSON.stringify(res, null, 2)}
				</pre>
			)}
		</main>
	);
}
