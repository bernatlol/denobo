// Tipos de signalsmith-stretch (Web Audio + WASM). Ver scripts/parchear-stretch.mjs.
export interface CambioStretch {
	/** Hora del AudioContext en la que ocurre el cambio. */
	outputTime?: number;
	active?: boolean;
	/** Segundos dentro del audio cargado. */
	input?: number;
	rate?: number;
	semitones?: number;
	tonalityHz?: number;
	formantSemitones?: number;
	formantCompensation?: boolean;
	formantBaseHz?: number;
	loopStart?: number;
	loopEnd?: number;
}

export interface NodoStretch extends AudioWorkletNode {
	inputTime: number;
	schedule(cambio: CambioStretch, ajustarAnterior?: boolean): Promise<CambioStretch>;
	addBuffers(canales: Float32Array[], transferir?: Transferable[]): Promise<number>;
	dropBuffers(hasta?: number): Promise<{ start: number; end: number }>;
	latency(): Promise<number>;
	configure(config: {
		blockMs?: number;
		intervalMs?: number;
		splitComputation?: boolean;
		preset?: string;
	}): Promise<void>;
	setUpdateInterval(segundos: number, aviso?: (tiempo: number) => void): Promise<void>;
}

declare function SignalsmithStretch(ctx: BaseAudioContext, opciones?: AudioWorkletNodeOptions): Promise<NodoStretch>;
export default SignalsmithStretch;
