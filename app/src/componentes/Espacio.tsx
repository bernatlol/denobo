// Qué ocupa cada cosa de Denobo en el disco, de un vistazo.
import { useEffect, useState } from "react";
import { api } from "../api/cliente";
import type { Espacio as Ocupado } from "../api/tipos";
import { avisarError } from "../estado/avisos";
import { type Pantalla, useNavegacion } from "../estado/navegacion";
import { usePartes } from "../estado/partes";
import { useVentanaAjustes } from "../estado/ventanaAjustes";
import { tamanoTexto } from "../textos";
import css from "./Espacio.module.css";

type Clave = "programa" | "motor" | "modelos" | "canciones" | "mashups" | "exportados" | "a_medias";
const COSAS: { id: Clave; nombre: string; dice: string; color: string; ir?: Pantalla }[] = [
	{ id: "programa", nombre: "Programa", dice: "Denobo y sus herramientas", color: "var(--mu)" },
	{ id: "motor", nombre: "Motor de IA", dice: "PyTorch, lo que hace funcionar los modelos", color: "var(--acento)" },
	{
		id: "modelos",
		nombre: "Modelos de IA",
		dice: "Los que separan las canciones y encuentran el ritmo",
		color: "#8c8cff",
	},
	{
		id: "canciones",
		nombre: "Tus canciones",
		dice: "Cada una con sus cuatro piezas",
		color: "#ff82ba",
		ir: "canciones",
	},
	{ id: "exportados", nombre: "Exportados", dice: "Lo que ya has terminado", color: "#ffad3b", ir: "exportados" },
	{
		id: "mashups",
		nombre: "Mashups",
		dice: "Solo son las instrucciones: casi no ocupan",
		color: "#39cfdb",
		ir: "inicio",
	},
	{ id: "a_medias", nombre: "Descarga sin terminar", dice: "Se aprovecha al seguir", color: "var(--nivel-fuerte)" },
];

export function Espacio() {
	const [e, setE] = useState<Ocupado | null>(null);
	const bajando = usePartes((s) => !!s.partes?.descarga);
	const motor = usePartes((s) => s.partes?.motor);
	// biome-ignore lint/correctness/useExhaustiveDependencies: al acabar una descarga o cambiar de motor, se mide otra vez
	useEffect(() => {
		api.espacio().then(setE, avisarError);
	}, [bajando, motor]);
	if (!e) return <p className={css.midiendo}>Midiendo…</p>;
	const cosas = COSAS.filter((c) => e[c.id] > 0);
	const total = cosas.reduce((s, c) => s + e[c.id], 0);
	return (
		<div className={css.espacio}>
			<div className={css.total}>
				<strong>Denobo ocupa {tamanoTexto(total)}</strong>
				<span>
					Quedan {tamanoTexto(e.libre)} libres de {tamanoTexto(e.disco)}
				</span>
			</div>
			<div className={css.barra} aria-hidden="true">
				{cosas.map((c) => (
					<span key={c.id} style={{ flexGrow: e[c.id], background: c.color }} />
				))}
			</div>
			<ul className={css.lista}>
				{cosas.map((c) => (
					<li key={c.id}>
						<span className={css.color} style={{ background: c.color }} aria-hidden="true" />
						<span className={css.nombre}>
							<strong>{c.nombre}</strong>
							<span>{c.dice}</span>
						</span>
						{c.ir && (
							<button
								type="button"
								className="mini"
								onClick={() => {
									useVentanaAjustes.getState().cerrar();
									useNavegacion.getState().ir(c.ir!);
								}}
							>
								Ver
							</button>
						)}
						<span className={css.peso}>{tamanoTexto(e[c.id])}</span>
					</li>
				))}
			</ul>
		</div>
	);
}
