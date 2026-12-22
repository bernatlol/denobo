// Arreglar el ritmo de una canción de oído: suena con un golpecito en cada pulso y se corrige con un botón.
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { api } from "../../api/cliente";
import type { Cancion } from "../../api/tipos";
import { contexto, despertar, salida } from "../../audio/motor";
import { Deslizador, duracionTexto, IconoPlay, Ventana } from "../../componentes/comunes";
import { avisar, avisarError } from "../../estado/avisos";
import { useBiblioteca } from "../../estado/biblioteca";
import { compasDeSegundos, segundosDeCompas } from "../../musica/rejilla";
import { corto } from "../../proyecto/modelo";
import css from "./VentanaRitmo.module.css";

type Cambio = "mitad" | "doble" | "correr" | "medir";

const ARREGLOS: { cambio: Cambio; titulo: string; explica: string }[] = [
	{ cambio: "mitad", titulo: "Van el doble de rápido", explica: "Oyes dos golpecitos donde la canción da uno." },
	{ cambio: "doble", titulo: "Van a la mitad", explica: "La canción da dos golpes por cada golpecito." },
	{
		cambio: "correr",
		titulo: "El agudo no cae en el primero",
		explica: "Mueve el golpecito agudo al golpe siguiente.",
	},
	{ cambio: "medir", titulo: "No caen con la canción", explica: "Denobo la vuelve a escuchar entera y mide otra vez." },
];

/** La canción con sus golpecitos, colocados en el mismo reloj que el audio. */
function useMetronomo(cancion: Cancion | null) {
	const [audio, setAudio] = useState<AudioBuffer | null>(null);
	const [sonando, setSonando] = useState(false);
	const [ahora, setAhora] = useState(0);
	const fuente = useRef<{ nodo: AudioBufferSourceNode; volumen: GainNode; t0: number; desde: number } | null>(null);
	const id = cancion?.id;

	const parar = useRef(() => {
		const f = fuente.current;
		fuente.current = null;
		if (f) {
			f.nodo.onended = null;
			f.nodo.stop();
			f.volumen.disconnect();
		}
		setSonando(false);
	}).current;

	useEffect(() => {
		setAudio(null);
		setAhora(0);
		if (!id) return;
		let vale = true;
		fetch(api.urlOriginal(id))
			.then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("No he podido abrir la canción"))))
			.then((b) => contexto().decodeAudioData(b))
			.then((b) => vale && setAudio(b))
			.catch(avisarError);
		return () => {
			vale = false;
			parar();
		};
	}, [id, parar]);

	async function tocar(desde: number) {
		if (!audio) return;
		await despertar();
		parar();
		const c = contexto();
		const nodo = c.createBufferSource();
		const volumen = c.createGain();
		volumen.gain.value = 0.55;
		nodo.buffer = audio;
		nodo.connect(volumen).connect(salida());
		const t0 = c.currentTime + 0.08;
		nodo.start(t0, desde);
		nodo.onended = parar;
		fuente.current = { nodo, volumen, t0, desde };
		setAhora(desde);
		setSonando(true);
	}

	// Los golpecitos se ponen un poco antes de que toquen, leyendo siempre la última medida
	useEffect(() => {
		if (!sonando || !id) return;
		let hecho = Number.NEGATIVE_INFINITY;
		const paso = setInterval(() => {
			const f = fuente.current;
			const compases = useBiblioteca.getState().analisis[id]?.compases;
			if (!f) return;
			const c = contexto();
			const pos = Math.max(f.desde, f.desde + c.currentTime - f.t0);
			setAhora(pos);
			if (!compases) return;
			const hasta = pos + 0.2;
			for (let p = Math.ceil(compasDeSegundos(compases, pos) * 4 - 1e-6); ; p++) {
				const t = segundosDeCompas(compases, p / 4);
				if (t > hasta) break;
				if (t <= hecho + 0.05) continue;
				hecho = t;
				golpecito(f.volumen, f.t0 + t - f.desde, ((p % 4) + 4) % 4 === 0);
			}
		}, 40);
		return () => clearInterval(paso);
	}, [sonando, id]);

	return { listo: !!audio, sonando, ahora, tocar, parar };
}

function golpecito(destino: AudioNode, t: number, fuerte: boolean) {
	const c = contexto();
	const o = c.createOscillator();
	const g = c.createGain();
	o.type = "square";
	o.frequency.value = fuerte ? 1760 : 1100;
	g.gain.setValueAtTime(fuerte ? 0.5 : 0.3, Math.max(t, c.currentTime));
	g.gain.exponentialRampToValueAtTime(0.001, Math.max(t, c.currentTime) + 0.045);
	o.connect(g).connect(destino);
	o.start(Math.max(t, c.currentTime));
	o.stop(Math.max(t, c.currentTime) + 0.05);
}

export function VentanaRitmo({ cancion, alCerrar }: { cancion: Cancion | null; alCerrar: () => void }) {
	const analisis = useBiblioteca((s) => (cancion ? s.analisis[cancion.id] : undefined));
	const { listo, sonando, ahora, tocar, parar } = useMetronomo(cancion);
	const [haciendo, setHaciendo] = useState<Cambio | null>(null);

	// Al cambiar el ritmo el análisis guardado deja de valer: se vuelve a pedir
	useEffect(() => {
		if (cancion && !analisis) useBiblioteca.getState().pedirAnalisis(cancion.id).catch(avisarError);
	}, [cancion, analisis]);

	async function arreglar(cambio: Cambio) {
		if (!cancion) return;
		setHaciendo(cambio);
		try {
			await api.cambiarRitmo(cancion.id, cambio);
			avisar("Ritmo cambiado. Escúchalo para ver si ahora cae bien.");
		} catch (e) {
			avisarError(e);
		} finally {
			setHaciendo(null);
		}
	}

	const pulso = analisis ? Math.floor(compasDeSegundos(analisis.compases, ahora) * 4 + 0.02) : 0;
	const duracion = cancion?.duracion ?? 1;
	return (
		<Ventana abierta={!!cancion} alCerrar={alCerrar} titulo="Arreglar el ritmo">
			<p className={css.texto}>
				Escucha <strong>{corto(cancion?.nombre ?? "")}</strong> con un golpecito en cada golpe que ha medido Denobo. El
				agudo marca el primero de cada cuatro. Si no caen con la canción, di qué pasa.
			</p>
			<div className={css.escucha}>
				<button
					type="button"
					className="primario"
					disabled={!listo}
					onClick={() => (sonando ? parar() : tocar(ahora >= duracion - 1 ? 0 : ahora))}
				>
					<IconoPlay sonando={sonando} />
					{listo ? (sonando ? "Parar" : "Escuchar con golpecitos") : "Cargando…"}
				</button>
				<div className={css.luces} aria-hidden="true">
					{[0, 1, 2, 3].map((i) => (
						<span key={i} data-encendida={sonando && ((pulso % 4) + 4) % 4 === i} data-primero={i === 0} />
					))}
				</div>
				<span className="suave numeros">Velocidad {analisis ? Math.round(analisis.tempo * 10) / 10 : "…"}</span>
			</div>
			<Deslizador
				etiqueta="Por dónde va"
				valor={Math.min(ahora, duracion)}
				max={duracion}
				paso={1}
				alCambiar={(v) => tocar(v)}
				formato={(v) => duracionTexto(v) || "0:00"}
			/>
			<div className={css.arreglos} style={{ "--n": ARREGLOS.length } as CSSProperties}>
				{ARREGLOS.map((a) => (
					<button
						key={a.cambio}
						type="button"
						className={css.arreglo}
						disabled={!!haciendo || !analisis}
						onClick={() => arreglar(a.cambio)}
					>
						<strong>{haciendo === a.cambio ? "Un momento…" : a.titulo}</strong>
						<span className="suave">{a.explica}</span>
					</button>
				))}
			</div>
			<p className={`${css.texto} suave`}>Los mashups que ya usan esta canción se ponen al día solos.</p>
		</Ventana>
	);
}
