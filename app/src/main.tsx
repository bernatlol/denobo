import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./estilos/global.css";
import "./estilos/tema-denobo.css";
import { App } from "./App";
import { guardarAjustesYa } from "./estado/ajustes";
import { guardarYa } from "./estado/proyecto";
import { conectarVentana } from "./ventana";

// El menú del navegador con el clic derecho no se usa: el estudio pone el suyo donde hace falta.
// En los campos de texto se deja, para copiar y pegar texto.
document.addEventListener("contextmenu", (e) => {
	if (!(e.target as Element | null)?.closest?.("input, textarea, [contenteditable='true']")) e.preventDefault();
});

conectarVentana(async () => {
	await Promise.all([guardarYa(), guardarAjustesYa()]);
});

createRoot(document.getElementById("raiz")!).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
