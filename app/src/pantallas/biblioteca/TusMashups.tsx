// Tus mashups: todos los proyectos guardados, para abrir cualquiera, y abrir una copia guardada en un archivo.
import { useRef, useState } from "react";
import { api } from "../../api/cliente";
import type { Cancion, ResumenProyecto } from "../../api/tipos";
import { Ventana } from "../../componentes/comunes";
import { avisar, avisarError } from "../../estado/avisos";
import { abrirMashup } from "../../estado/mezclar";
import { useNavegacion } from "../../estado/navegacion";
import { guardarYa, useProyecto } from "../../estado/proyecto";
import { cuando, ErrorArchivo, EXTENSION, leerArchivo, nombreLibre } from "../../proyecto/archivo";
import { corto, limpiarNombre } from "../../proyecto/modelo";
import css from "../Canciones.module.css";

export function TusMashups({
	proyectos,
	canciones,
	cargada,
	alCambiar,
}: {
	proyectos: ResumenProyecto[];
	canciones: Cancion[];
	cargada: boolean;
	alCambiar: () => void;
}) {
	const ir = useNavegacion((s) => s.ir);
	const archivo = useRef<HTMLInputElement>(null);
	const [quitar, setQuitar] = useState<ResumenProyecto | null>(null);
	const [abriendo, setAbriendo] = useState(false);
	const nombreCancion = (id: string) => corto(canciones.find((c) => c.id === id)?.nombre ?? "canción que ya no está");

	async function quitarDeVerdad(p: ResumenProyecto) {
		setQuitar(null);
		const abierto = useProyecto.getState().id === p.id;
		try {
			if (abierto) await guardarYa(); // que a la papelera vaya lo último
			await api.quitarProyecto(p.id);
			if (abierto) useProyecto.getState().cerrar();
			avisar(`«${limpiarNombre(p.nombre)}» está en la papelera de proyectos`);
		} catch (e) {
			avisarError(e);
		}
		alCambiar();
	}

	async function abrirCopia(f: File) {
		if (!cargada) {
			avisar("Espera un momento a que carguen las canciones y vuelve a probar.");
			return;
		}
		setAbriendo(true);
		try {
			const { proyecto, canciones: usadas } = leerArchivo(await f.text());
			const faltan = usadas.filter((u) => !canciones.some((c) => c.id === u.id && c.estado === "lista"));
			if (faltan.length > 0) {
				const uno = faltan.length === 1;
				avisar(
					`Para abrir esta copia ${uno ? "hace falta esta canción" : "hacen falta estas canciones"} en la biblioteca: ${faltan
						.map((c) => corto(c.nombre))
						.join(", ")}. ${uno ? "Añádela" : "Añádelas"} y vuelve a probar.`,
					{ tipo: "error", ms: 9000 },
				);
				return;
			}
			const nombre = nombreLibre(
				proyecto.nombre,
				proyectos.map((p) => p.nombre),
			);
			await useProyecto.getState().crear({ ...proyecto, nombre }, true);
			avisar(`Copia abierta como «${limpiarNombre(nombre)}». Es un mashup nuevo: los que ya tenías no cambian.`, {
				ms: 7000,
			});
			ir("montaje");
		} catch (e) {
			avisar(e instanceof ErrorArchivo ? e.message : "No se ha podido abrir ese archivo.", { tipo: "error" });
		} finally {
			setAbriendo(false);
		}
	}

	return (
		<section aria-label="Tus mashups" className={css.seccion}>
			<div className={css.cabeceraSeccion}>
				<h2>Tus mashups</h2>
				<span className="suave">{proyectos.length === 1 ? "1 mashup" : `${proyectos.length} mashups`}</span>
				<input
					ref={archivo}
					type="file"
					accept={`${EXTENSION},.json,application/json`}
					hidden
					onChange={(e) => {
						const f = e.target.files?.[0];
						e.target.value = "";
						if (f) abrirCopia(f);
					}}
				/>
				<button
					type="button"
					className="boton"
					style={{ marginLeft: "auto" }}
					disabled={abriendo}
					onClick={() => archivo.current?.click()}
					title="Abre un archivo que guardaste con «Guardar copia»"
				>
					{abriendo ? "Abriendo…" : "Abrir una copia…"}
				</button>
			</div>
			{proyectos.length === 0 ? (
				<p className="suave" style={{ margin: 0 }}>
					Aquí aparecerán tus mashups.
				</p>
			) : (
				<div className={css.rejillaMashups}>
					{proyectos.map((p) => (
						<div key={p.id} className={css.mashup}>
							<button type="button" className={css.abrirMashup} onClick={() => abrirMashup(p.id).catch(avisarError)}>
								<strong className={css.nombreMashup} title={limpiarNombre(p.nombre)}>
									{limpiarNombre(p.nombre)}
								</strong>
								<span className="suave" style={{ fontSize: ".88em" }}>
									{p.canciones.map(nombreCancion).join(" + ") || "Sin canciones"}
								</span>
								<span className="suave" style={{ fontSize: ".82em" }}>
									Guardado {cuando(p.actualizado)}
								</span>
							</button>
							<button
								type="button"
								className={css.quitarMashup}
								aria-label={`Quitar ${limpiarNombre(p.nombre)}`}
								title="Quitar (va a la papelera de proyectos)"
								onClick={() => setQuitar(p)}
							>
								×
							</button>
						</div>
					))}
				</div>
			)}

			<Ventana abierta={!!quitar} alCerrar={() => setQuitar(null)} titulo="¿Quitar este mashup?">
				<p style={{ margin: 0 }}>
					«{limpiarNombre(quitar?.nombre ?? "")}» saldrá de la lista. No se borra del todo: se guarda en la papelera de
					proyectos, por si acaso.
				</p>
				<div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
					<button type="button" className="boton" onClick={() => setQuitar(null)}>
						Cancelar
					</button>
					<button type="button" className="primario" onClick={() => quitarDeVerdad(quitar!)}>
						Quitar
					</button>
				</div>
			</Ventana>
		</section>
	);
}
