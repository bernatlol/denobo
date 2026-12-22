import { type ReactNode, useEffect, useState } from "react";
import { ponerEscucha, ponerVolumen } from "./audio/motor";
import { BarraLateral } from "./componentes/BarraLateral";
import { BotonesVentana } from "./componentes/BotonesVentana";
import { Avisos } from "./componentes/comunes";
import { Globitos } from "./componentes/Globito";
import { Rescate } from "./componentes/Rescate";
import { VentanaAjustes } from "./componentes/VentanaAjustes";
import { useAjustes } from "./estado/ajustes";
import { avisarError } from "./estado/avisos";
import { conectarBiblioteca, useBiblioteca } from "./estado/biblioteca";
import { useTocaBienvenida } from "./estado/bienvenida";
import { abrirUltimo } from "./estado/mezclar";
import { type Pantalla, useNavegacion } from "./estado/navegacion";
import { vigilarPartes } from "./estado/partes";
import { releerSiUsa } from "./estado/proyecto";
import { Bienvenida } from "./pantallas/Bienvenida";
import cssBienvenida from "./pantallas/Bienvenida.module.css";
import { Canciones } from "./pantallas/Canciones";
import { Directo } from "./pantallas/Directo";
import { Exportados } from "./pantallas/Exportados";
import { Inicio } from "./pantallas/Inicio";
import { Montaje } from "./pantallas/Montaje";
import { PruebaMotor } from "./pantallas/PruebaMotor";
import { Simple } from "./pantallas/Simple";

const PANTALLAS: Record<Pantalla, ReactNode> = {
	inicio: <Inicio />,
	canciones: <Canciones />,
	directo: <Directo />,
	simple: <Simple />,
	montaje: <Montaje />,
	exportados: <Exportados />,
};

export function App() {
	const pantalla = useNavegacion((s) => s.pantalla);
	const tema = useAjustes((s) => s.tema);
	const tamano = useAjustes((s) => s.tamano);
	const animacion = useAjustes((s) => s.animacion);
	const letra = useAjustes((s) => s.letra);
	const volumen = useAjustes((s) => s.volumen);
	const graves = useAjustes((s) => s.oirGraves);
	const agudos = useAjustes((s) => s.oirAgudos);
	const mono = useAjustes((s) => s.oirMono);
	const bienvenida = useTocaBienvenida();
	const [prueba] = useState(() => location.hash.startsWith("#/prueba-motor"));

	useEffect(() => {
		// Sin nada en la dirección se acaba de abrir el estudio (al recargar se vuelve a donde estabas)
		const reciente = location.hash === "";
		useAjustes
			.getState()
			.cargar()
			.then(() => {
				if (reciente && useAjustes.getState().alAbrir === "ultimo") return abrirUltimo();
			})
			.catch(avisarError);
		useBiblioteca.getState().cargar().catch(avisarError);
		return conectarBiblioteca((id) => releerSiUsa(id).catch(avisarError));
	}, []);
	useEffect(vigilarPartes, []);
	useEffect(() => ponerVolumen(volumen), [volumen]);
	useEffect(() => ponerEscucha(graves, agudos, mono), [graves, agudos, mono]);
	useEffect(() => {
		document.documentElement.className = `t-${tema} tam-${tamano} letra-${letra}${animacion === "menos" ? " menos-animacion" : ""}`;
	}, [tema, tamano, letra, animacion]);

	return (
		<div className="raiz">
			{prueba ? (
				<PruebaMotor />
			) : bienvenida === "si" ? (
				<Rescate>
					<Bienvenida />
				</Rescate>
			) : (
				<div className={`con-menu ${bienvenida === "mirando" ? cssBienvenida.mirando : ""}`}>
					<BarraLateral />
					<div className="pantalla">
						<Rescate key={pantalla}>{PANTALLAS[pantalla]}</Rescate>
					</div>
				</div>
			)}
			<Rescate>
				<VentanaAjustes />
			</Rescate>
			<Avisos />
			<Globitos />
			<BotonesVentana />
		</div>
	);
}
