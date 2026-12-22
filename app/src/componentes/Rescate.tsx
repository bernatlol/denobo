// Si una pantalla falla al dibujarse, se dice y se puede seguir, en vez de quedarse todo en blanco.
import { Component, type ReactNode } from "react";
import { guardarYa } from "../estado/proyecto";

export class Rescate extends Component<{ children: ReactNode }, { fallo: boolean }> {
	override state = { fallo: false };
	static getDerivedStateFromError() {
		return { fallo: true };
	}
	override componentDidCatch(e: unknown) {
		console.error(e);
		guardarYa().catch(() => {});
	}
	override render() {
		if (!this.state.fallo) return this.props.children;
		return (
			<main
				role="alert"
				style={{ padding: 40, display: "flex", flexDirection: "column", gap: 14, alignItems: "flex-start" }}
			>
				<h1 style={{ margin: 0, fontSize: "1.3em" }}>Esta pantalla ha fallado</h1>
				<p className="suave" style={{ margin: 0 }}>
					Tus canciones y tus mashups están guardados.
				</p>
				<button
					type="button"
					className="primario"
					onClick={() => {
						location.hash = "#/";
						location.reload();
					}}
				>
					Volver a Inicio
				</button>
			</main>
		);
	}
}
