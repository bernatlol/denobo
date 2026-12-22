// Lo primero que se ve con Denobo recién instalado. Abajo, las cuatro pistas del instalador: se colorean con la
// descarga. Arriba, un paso cada vez: elegir la descarga, esperar (y meter canciones) y soltar las primeras.
import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { Motor, Partes } from "../api/tipos";
import { Logo } from "../componentes/Logo";
import { porBajar } from "../componentes/Motor";
import { useBiblioteca } from "../estado/biblioteca";
import { useBienvenida } from "../estado/bienvenida";
import { usePartes } from "../estado/partes";
import { subirCanciones, useSoltar } from "../estado/subir";
import { corto } from "../proyecto/modelo";
import { faltaTexto, tamanoTexto } from "../textos";
import css from "./Bienvenida.module.css";

type Paso = "elegir" | "bajar" | "canciones";

const PASO_DESCARGA = {
	bajando: "Descargando",
	comprobando: "Comprobando que ha llegado bien",
	instalando: "Colocando las piezas",
} as const;

export function Bienvenida() {
	const p = usePartes((s) => s.partes);
	const saltar = useBienvenida((s) => s.saltar);
	const archivo = useRef<HTMLInputElement>(null);
	const [subiendo, setSubiendo] = useState(false);
	const subir = (lista: FileList) => {
		setSubiendo(true);
		subirCanciones(lista).finally(() => setSubiendo(false));
	};
	const { encima, zona } = useSoltar(subir);
	if (!p) return null;

	const d = p.descarga;
	const paso: Paso = p.lista ? "canciones" : d && d.paso !== "error" ? "bajar" : "elegir";
	const f = paso === "canciones" ? 1 : d?.total ? d.hecho / d.total : 0;
	const pedirArchivos = () => archivo.current?.click();

	return (
		<div className={css.bienvenida} data-paso={paso} data-encima={encima} {...zona}>
			<div className={css.asa} />
			<main className={css.main}>
				<div className={css.lado}>
					<div className={`${css.marca} logo-ola`} role="img" aria-label="Denobo Studio">
						<Logo tam={92} muestra={paso === "bajar" ? "ondas" : undefined} />
						<span className={css.nombre} aria-hidden="true">
							Denobo
						</span>
					</div>
					<div className={css.dicho} key={paso}>
						<h1 role="status">
							{encima
								? "Suéltalas aquí"
								: paso === "elegir"
									? "Tu estudio está casi listo"
									: paso === "canciones"
										? "Ya está. Ahora, tus canciones"
										: PASO_DESCARGA[d!.paso as keyof typeof PASO_DESCARGA]}
						</h1>
						<p>
							{paso === "elegir"
								? "Denobo separa cada canción en voz, batería, bajo y melodía, para que las mezcles como quieras. Para eso necesita una descarga, solo esta vez."
								: paso === "bajar"
									? "Mientras tanto, ve metiendo canciones. Se preparan solas en cuanto acabe."
									: `Con dos ya puedes hacer tu primer mashup. Cada una tarda ${p.motor === "nvidia" ? "un par de minutos" : "varios minutos"} en prepararse, solo la primera vez.`}
						</p>
						<button type="button" className={css.enlace} onClick={saltar}>
							{paso === "elegir"
								? "Ahora no, solo quiero mirar"
								: paso === "bajar"
									? "Entrar mientras baja"
									: "Entrar sin canciones"}
						</button>
					</div>
				</div>
				<div className={css.panel} key={`panel-${paso}`}>
					{paso === "elegir" && <Elegir p={p} />}
					{paso === "bajar" && <Bajar p={p} f={f} subiendo={subiendo} alAnadir={pedirArchivos} />}
					{paso === "canciones" && <Soltar subiendo={subiendo} alElegir={pedirArchivos} />}
				</div>
			</main>
			<Pistas f={f} />
			<input
				ref={archivo}
				type="file"
				accept="audio/*,.flac,.m4a"
				multiple
				hidden
				onChange={(e) => {
					if (e.target.files?.length) subir(e.target.files);
					e.target.value = "";
				}}
			/>
		</div>
	);
}

const DICE: Record<Motor, { nombre: string; dice: string }> = {
	nvidia: { nombre: "Completa", dice: "Usa tu tarjeta gráfica. Cada canción está lista en un par de minutos." },
	procesador: { nombre: "Ligera", dice: "Usa el procesador. Cada canción tarda varios minutos." },
};

function Elegir({ p }: { p: Partes }) {
	const { elegir, tirar } = usePartes.getState();
	const pidiendo = usePartes((s) => s.pidiendo);
	const mejor: Motor = p.tarjeta.sirve ? "nvidia" : "procesador";
	const intentada = p.descarga?.partes.find((x): x is Motor => x !== "modelos");
	const opciones: Motor[] = p.tarjeta.sirve ? ["nvidia", "procesador"] : ["procesador"];
	const [marcado, setMotor] = useState<Motor>(intentada ?? mejor);
	const motor = opciones.includes(marcado) ? marcado : mejor;
	const error = p.descarga?.paso === "error" ? p.descarga.error : null;
	return (
		<>
			{error && (
				<p className={css.error} role="alert">
					{error}
				</p>
			)}
			<div
				className={css.opciones}
				role={opciones.length > 1 ? "radiogroup" : undefined}
				{...(opciones.length > 1 && { "aria-label": "Qué descargar" })}
			>
				{opciones.map((m) => {
					const cuerpo = (
						<>
							<span className={css.opcionNombre}>
								{opciones.length > 1 ? DICE[m].nombre : "Para tu PC"}
								{opciones.length > 1 && m === mejor && <span className={css.chapa}>La mejor para tu PC</span>}
								<span className={css.peso}>Ocupa {tamanoTexto(p.partes[m].ocupa + p.partes.modelos.ocupa)}</span>
							</span>
							<span className={css.opcionDice}>{DICE[m].dice}</span>
						</>
					);
					return opciones.length > 1 ? (
						<label key={m} className={css.opcion}>
							<input
								type="radio"
								name="version"
								className="oculto"
								checked={motor === m}
								disabled={pidiendo}
								onChange={() => setMotor(m)}
							/>
							{cuerpo}
						</label>
					) : (
						<div key={m} className={css.opcion}>
							{cuerpo}
						</div>
					);
				})}
			</div>
			<button type="button" className={`primario ${css.grande}`} disabled={pidiendo} onClick={() => elegir(motor)}>
				{pidiendo ? "Un momento…" : `${error ? "Volver a intentar" : "Descargar"} (${tamanoTexto(porBajar(p, motor))})`}
			</button>
			<p className={css.nota}>
				{p.a_medias > 0 ? (
					<>
						Ya hay {tamanoTexto(p.a_medias)} de antes: sigue por ahí.{" "}
						<button type="button" className={css.enlace} onClick={tirar}>
							Borrarlos
						</button>
					</>
				) : opciones.length > 1 ? (
					"Las dos hacen lo mismo. Puedes cambiar cuando quieras en Ajustes."
				) : (
					"Después ya no hace falta internet."
				)}
			</p>
		</>
	);
}

function Bajar({ p, f, subiendo, alAnadir }: { p: Partes; f: number; subiendo: boolean; alAnadir: () => void }) {
	const canciones = useBiblioteca((s) => s.canciones);
	const parar = usePartes((s) => s.parar);
	const d = p.descarga!;
	const falta = d.por_segundo ? faltaTexto((d.total - d.hecho) / d.por_segundo) : null;
	return (
		<>
			<div
				className={css.tanto}
				role="progressbar"
				aria-label="Descarga"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={Math.floor(f * 100)}
			>
				{Math.floor(f * 100)}
				<span>%</span>
			</div>
			<p className={css.detalle}>
				{d.paso === "bajando"
					? `${tamanoTexto(d.hecho)} de ${tamanoTexto(d.total)}${falta ? ` · ${falta}` : ""}`
					: d.paso === "comprobando"
						? "Que esté entero y sea el de sus autores"
						: "Ya casi está"}
			</p>
			<div className={css.botones}>
				<button type="button" className={`primario ${css.grande}`} disabled={subiendo} onClick={alAnadir}>
					{subiendo ? "Añadiendo…" : canciones.length ? "Añadir más canciones" : "Añadir canciones"}
				</button>
				<button type="button" className="boton" onClick={parar} title="Lo que ya ha bajado se guarda">
					Parar
				</button>
			</div>
			<p className={css.nota}>
				{canciones.length === 0
					? "También puedes soltarlas en cualquier sitio de la ventana."
					: `${canciones.length === 1 ? "Esperando" : `${canciones.length} esperando`}: ${canciones
							.slice(0, 3)
							.map((c) => corto(c.nombre))
							.join(", ")}${canciones.length > 3 ? "…" : ""}`}
			</p>
		</>
	);
}

function Soltar({ subiendo, alElegir }: { subiendo: boolean; alElegir: () => void }) {
	return (
		<div className={css.soltar}>
			<svg viewBox="0 0 40 40" aria-hidden="true">
				<path d="M20 26V8M13 15l7-7 7 7M8 26v6h24v-6" />
			</svg>
			<strong>{subiendo ? "Añadiendo…" : "Suelta aquí tus canciones"}</strong>
			<button type="button" className={`primario ${css.grande}`} disabled={subiendo} onClick={alElegir}>
				Elegir archivos
			</button>
			<span className={css.nota}>MP3, WAV, FLAC o M4A</span>
		</div>
	);
}

/** Las pistas: [empieza, mide] en compases de 32, como en el instalador. */
const COMPASES = 32;
const PISTAS: { nombre: string; color: string; trozos: [number, number][] }[] = [
	{
		nombre: "Voz",
		color: "var(--pieza-voz)",
		trozos: [
			[4, 8],
			[16, 6],
			[24, 6],
		],
	},
	{
		nombre: "Batería",
		color: "var(--pieza-bateria)",
		trozos: [
			[0, 12],
			[12, 10],
			[24, 8],
		],
	},
	{
		nombre: "Bajo",
		color: "var(--pieza-bajo)",
		trozos: [
			[2, 10],
			[14, 8],
			[24, 7],
		],
	},
	{
		nombre: "Melodía",
		color: "var(--pieza-melodia)",
		trozos: [
			[0, 8],
			[8, 4],
			[14, 10],
			[26, 6],
		],
	},
];

/** Las rayitas de la onda de un trozo: siempre las mismas para la misma pista y el mismo sitio. */
function onda(pista: number, empieza: number, mide: number): string {
	let s = "";
	for (let i = 0; i < mide * 4; i++) {
		const x = empieza * 4 + i;
		const golpe = pista === 1 ? (x % 4 === 0 ? 0.42 : 0.1) : 0.2;
		const h = golpe + 0.24 * Math.abs(Math.sin(x * (0.7 + pista * 0.31)) * Math.cos(x * 0.23 + pista));
		s += `M${i + 0.5} ${(0.5 - h).toFixed(3)}V${(0.5 + h).toFixed(3)}`;
	}
	return s;
}

function Pistas({ f }: { f: number }) {
	const [puestas, setPuestas] = useState(false);
	useEffect(() => {
		const t = setTimeout(() => setPuestas(true), 1100);
		return () => clearTimeout(t);
	}, []);
	const capa = () =>
		PISTAS.map((p, i) => (
			<div key={p.nombre} className={css.via} style={{ "--c": p.color } as CSSProperties}>
				{p.trozos.map(([empieza, mide], j) => (
					<div
						key={empieza}
						className={css.trozo}
						style={
							{
								left: `${(empieza / COMPASES) * 100}%`,
								width: `${(mide / COMPASES) * 100}%`,
								"--orden": i + j * 2,
								"--de": (i + j) % 2 ? 1 : -1,
							} as CSSProperties
						}
					>
						<svg viewBox={`0 0 ${mide * 4} 1`} preserveAspectRatio="none" aria-hidden="true">
							<path d={onda(i, empieza, mide)} />
						</svg>
					</div>
				))}
			</div>
		));
	return (
		<div className={css.pistas} data-puestas={puestas} aria-hidden="true" style={{ "--f": f } as CSSProperties}>
			<div className={css.nombres}>
				{PISTAS.map((p) => (
					<span key={p.nombre} style={{ "--c": p.color } as CSSProperties}>
						{p.nombre}
					</span>
				))}
			</div>
			<div className={css.vias}>
				<div className={css.capa}>{capa()}</div>
				<div className={`${css.capa} ${css.aColor}`}>{capa()}</div>
				<div className={css.raya}>
					<i />
				</div>
			</div>
		</div>
	);
}
