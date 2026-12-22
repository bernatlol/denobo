// Piezas pequeñas de interfaz que se repiten en todo el estudio.
import type { ReactNode } from "react";
import {
	Button,
	Dialog,
	DialogTrigger,
	Heading,
	Modal,
	ModalOverlay,
	Popover,
	Slider,
	SliderThumb,
	SliderTrack,
} from "react-aria-components";
import { useAvisos } from "../estado/avisos";

export function Tecla({ children }: { children: ReactNode }) {
	return (
		<span className="tecla" aria-hidden="true">
			{children}
		</span>
	);
}

export function Ventana({
	abierta,
	alCerrar,
	titulo,
	children,
	ancho,
}: {
	abierta: boolean;
	alCerrar: () => void;
	titulo: string;
	children: ReactNode;
	ancho?: number;
}) {
	return (
		<ModalOverlay isOpen={abierta} onOpenChange={(o) => !o && alCerrar()} isDismissable className="fondo-modal">
			<Modal className="modal" style={ancho ? { width: `min(${ancho}px, 100%)` } : undefined}>
				<Dialog style={{ outline: "none", display: "flex", flexDirection: "column", gap: 14 }}>
					<Heading slot="title">{titulo}</Heading>
					{children}
				</Dialog>
			</Modal>
		</ModalOverlay>
	);
}

/** Botón que abre una ventanita pegada a él (se cierra con Esc o haciendo clic fuera). */
export function Desplegable({
	boton,
	clase = "boton",
	etiqueta,
	titulo,
	ancho = 360,
	lado = "bottom",
	abierto,
	alCambiar,
	children,
}: {
	boton: ReactNode;
	clase?: string;
	etiqueta?: string;
	titulo?: string;
	ancho?: number;
	lado?: "bottom" | "top";
	abierto?: boolean;
	alCambiar?: (abierto: boolean) => void;
	children: ReactNode | ((cerrar: () => void) => ReactNode);
}) {
	return (
		<DialogTrigger isOpen={abierto} onOpenChange={alCambiar}>
			<Button className={clase} aria-label={etiqueta}>
				{boton}
			</Button>
			<Popover
				className="emergente"
				placement={lado}
				offset={8}
				style={{ width: `min(${ancho}px, calc(100vw - 24px))` }}
			>
				<Dialog className="emergente-dentro" aria-label={titulo ?? etiqueta}>
					{({ close }) => (
						<>
							{titulo && <Heading slot="title">{titulo}</Heading>}
							{typeof children === "function" ? children(close) : children}
						</>
					)}
				</Dialog>
			</Popover>
		</DialogTrigger>
	);
}

export function Deslizador({
	etiqueta,
	valor,
	min = 0,
	max = 1,
	paso = 0.01,
	alCambiar,
	alTerminar,
	formato,
}: {
	etiqueta: string;
	valor: number;
	min?: number;
	max?: number;
	paso?: number;
	alCambiar: (v: number) => void;
	alTerminar?: (v: number) => void;
	formato?: (v: number) => string;
}) {
	const pct = ((valor - min) / (max - min)) * 100;
	return (
		<Slider
			className="deslizador"
			value={valor}
			minValue={min}
			maxValue={max}
			step={paso}
			onChange={(v) => alCambiar(v as number)}
			onChangeEnd={(v) => alTerminar?.(v as number)}
			aria-label={etiqueta}
		>
			<div style={{ display: "flex", justifyContent: "space-between", fontSize: ".9em" }}>
				<span>{etiqueta}</span>
				<span className="suave numeros">{formato ? formato(valor) : valor}</span>
			</div>
			<SliderTrack className="pista-desliz">
				<div className="relleno" style={{ width: `${pct}%` }} />
				<SliderThumb className="pomo" />
			</SliderTrack>
		</Slider>
	);
}

export function Avisos() {
	const { lista, quitar } = useAvisos();
	return (
		<div className="avisos" role="status" aria-live="polite">
			{lista.map((a) => (
				<div key={a.id} className={`aviso ${a.tipo === "error" ? "error" : ""}`}>
					<span>{a.texto}</span>
					{a.accion && (
						<button
							type="button"
							className="mini"
							onClick={() => {
								a.accion!.hacer();
								quitar(a.id);
							}}
						>
							{a.accion.texto}
						</button>
					)}
				</div>
			))}
		</div>
	);
}

export function Barra({ valor, etiqueta }: { valor: number; etiqueta: string }) {
	const pct = Math.round(Math.max(0, Math.min(1, valor)) * 100);
	return (
		<div
			role="progressbar"
			aria-label={etiqueta}
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={pct}
			className="barra-progreso"
		>
			<div style={{ width: `${pct}%` }} />
		</div>
	);
}

/** Icono de reproducir / pausa */
export function IconoPlay({ sonando }: { sonando: boolean }) {
	return sonando ? (
		<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
			<rect x="2" y="1" width="3.5" height="12" rx="1" />
			<rect x="8.5" y="1" width="3.5" height="12" rx="1" />
		</svg>
	) : (
		<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
			<path d="M3 1.5v11l9.5-5.5z" />
		</svg>
	);
}

export const COLORES_CANCION = ["var(--cancion-1)", "var(--cancion-2)", "var(--cancion-3)", "var(--cancion-4)"];
export const NOMBRE_PIEZA = { voz: "Voz", bateria: "Batería", bajo: "Bajo", melodia: "Melodía" } as const;
/** Color de cada pieza en la línea de tiempo */
export const COLOR_PIEZA = {
	voz: "var(--pieza-voz)",
	bateria: "var(--pieza-bateria)",
	bajo: "var(--pieza-bajo)",
	melodia: "var(--pieza-melodia)",
} as const;

export function duracionTexto(s: number | null | undefined): string {
	if (!s) return "";
	const m = Math.floor(s / 60);
	return `${m}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}
