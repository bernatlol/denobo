// Exportar el mashup a MP3 o WAV. Se mezcla en el navegador (más rápido que en tiempo real) y lo guarda el servidor.
import { useEffect, useState } from "react";
import { api } from "../../api/cliente";
import type { Analisis } from "../../api/tipos";
import { aWav, renderizar } from "../../audio/exportar";
import { sonarAviso } from "../../audio/motor";
import { Barra, Ventana } from "../../componentes/comunes";
import { useAjustes } from "../../estado/ajustes";
import { avisarError } from "../../estado/avisos";
import { useProyecto } from "../../estado/proyecto";
import { limpiarNombre } from "../../proyecto/modelo";

type Fase =
	| { tipo: "listo" }
	| { tipo: "mezclando"; f: number }
	| { tipo: "guardando" }
	| { tipo: "hecho"; archivo: string; mb: number };

export function VentanaExportar({
	analisis,
	abierta,
	alCerrar,
}: {
	analisis: Record<string, Analisis>;
	abierta: boolean;
	alCerrar: () => void;
}) {
	const proyecto = useProyecto((s) => s.proyecto)!;
	const [nombre, setNombre] = useState(limpiarNombre(proyecto.nombre));
	const formato = useAjustes((s) => s.formatoExportar);
	const cambiarAjustes = useAjustes((s) => s.cambiar);
	const setFormato = (formatoExportar: "mp3" | "wav") => cambiarAjustes({ formatoExportar });
	const [fase, setFase] = useState<Fase>({ tipo: "listo" });
	useEffect(() => {
		if (abierta) {
			setNombre(limpiarNombre(proyecto.nombre));
			setFase({ tipo: "listo" });
		}
	}, [abierta, proyecto.nombre]);
	const ocupado = fase.tipo === "mezclando" || fase.tipo === "guardando";

	async function exportar() {
		const ajustes = useAjustes.getState();
		try {
			setFase({ tipo: "mezclando", f: 0 });
			const buffer = await renderizar(proyecto, analisis, (f) => setFase({ tipo: "mezclando", f }));
			setFase({ tipo: "guardando" });
			const r = await api.exportar(aWav(buffer), nombre.trim() || proyecto.nombre, formato, ajustes.calidadMp3);
			setFase({ tipo: "hecho", archivo: r.archivo, mb: r.mb });
			if (ajustes.avisoSonido) sonarAviso();
			if (ajustes.abrirCarpeta) await api.abrirExportados(r.archivo);
		} catch (e) {
			avisarError(e);
			setFase({ tipo: "listo" });
		}
	}

	return (
		<Ventana abierta={abierta} alCerrar={() => !ocupado && alCerrar()} titulo="Exportar el mashup" ancho={480}>
			{fase.tipo === "hecho" ? (
				<>
					<p style={{ margin: 0 }}>
						Listo: <strong>{fase.archivo}</strong> ({fase.mb.toLocaleString("es-ES")} MB), en la carpeta «exportados».
					</p>
					<div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
						<button type="button" className="boton" onClick={alCerrar}>
							Cerrar
						</button>
						<button
							type="button"
							className="primario"
							onClick={() => api.abrirExportados(fase.archivo).catch(avisarError)}
						>
							Abrir la carpeta
						</button>
					</div>
				</>
			) : (
				<>
					<label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
						<span className="suave" style={{ fontSize: ".9em" }}>
							Nombre del archivo
						</span>
						<input value={nombre} onChange={(e) => setNombre(e.target.value)} disabled={ocupado} className="campo" />
					</label>
					<div style={{ display: "flex", gap: 8 }} role="group" aria-label="Formato">
						<button
							type="button"
							className="chip"
							aria-pressed={formato === "mp3"}
							disabled={ocupado}
							onClick={() => setFormato("mp3")}
						>
							MP3 · para escuchar
						</button>
						<button
							type="button"
							className="chip"
							aria-pressed={formato === "wav"}
							disabled={ocupado}
							onClick={() => setFormato("wav")}
						>
							WAV · sin pérdida
						</button>
					</div>
					{ocupado && (
						<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
							<span className="suave">
								{fase.tipo === "mezclando" ? "Mezclando…" : formato === "mp3" ? "Guardando el MP3…" : "Guardando…"}
							</span>
							<Barra valor={fase.tipo === "mezclando" ? fase.f * 0.9 : 0.95} etiqueta="Progreso de la exportación" />
						</div>
					)}
					<div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
						<button type="button" className="boton" onClick={alCerrar} disabled={ocupado}>
							Cancelar
						</button>
						<button type="button" className="primario" onClick={exportar} disabled={ocupado}>
							{ocupado ? "Exportando…" : "Exportar"}
						</button>
					</div>
				</>
			)}
		</Ventana>
	);
}
