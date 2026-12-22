// Saca de dibujo.html las imágenes del instalador, en los tamaños de pantalla de Windows más comunes.
//   node windows/instalador/dibujar.mjs     (abre Edge sin ventana, con un perfil temporal, y lo cierra)
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = fileURLToPath(new URL(".", import.meta.url));
const PUERTO = 9388;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const edge = spawn(
	`${process.env["ProgramFiles(x86)"]}\\Microsoft\\Edge\\Application\\msedge.exe`,
	[
		"--headless=new",
		`--remote-debugging-port=${PUERTO}`,
		`--user-data-dir=${mkdtempSync(join(tmpdir(), "denobo-dibujo-"))}`,
		"--allow-file-access-from-files",
		"--no-first-run",
		new URL("dibujo.html", import.meta.url).href,
	],
	{ stdio: "ignore" },
);
try {
	let pagina;
	for (let i = 0; i < 80 && !pagina; i++) {
		await espera(250);
		const lista = await fetch(`http://127.0.0.1:${PUERTO}/json`).then((r) => r.json(), () => []);
		pagina = lista.find((p) => p.url.endsWith("dibujo.html"));
	}
	if (!pagina) throw new Error("Edge no ha abierto el dibujo");
	const ws = new WebSocket(pagina.webSocketDebuggerUrl);
	await new Promise((r) => ws.addEventListener("open", r, { once: true }));
	let n = 0;
	const cdp = (method, params = {}) =>
		new Promise((listo, mal) => {
			const id = ++n;
			const oir = (e) => {
				const m = JSON.parse(e.data);
				if (m.id !== id) return;
				ws.removeEventListener("message", oir);
				m.error ? mal(new Error(m.error.message)) : listo(m.result);
			};
			ws.addEventListener("message", oir);
			ws.send(JSON.stringify({ id, method, params }));
		});
	const { result } = await cdp("Runtime.evaluate", {
		expression: `new Promise((r) => (document.readyState === "complete" ? r() : addEventListener("load", r))).then(() => document.fonts.ready).then(() => JSON.stringify([...document.querySelectorAll("[id]")].map(e => { const r = e.getBoundingClientRect(); return [e.id, r.x + scrollX, r.y + scrollY, r.width, r.height]; })))`,
		awaitPromise: true,
	});
	const piezas = JSON.parse(result.value);
	if (!piezas.length) throw new Error("No hay nada dibujado");
	for (const escala of [100, 125, 150, 175, 200]) {
		await cdp("Emulation.setDeviceMetricsOverride", { width: 700, height: 900, deviceScaleFactor: escala / 100, mobile: false });
		await espera(300);
		for (const [id, x, y, width, height] of piezas) {
			const { data } = await cdp("Page.captureScreenshot", { format: "png", clip: { x, y, width, height, scale: 1 }, captureBeyondViewport: true });
			writeFileSync(join(aqui, "img", `${id}-${escala}.png`), Buffer.from(data, "base64"));
		}
	}
	cdp("Browser.close").catch(() => {});
	await espera(500);
	ws.close();
} finally {
	edge.kill();
}
