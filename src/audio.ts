export class AudioBus {
  private ctx: AudioContext | null = null;
  private drone: OscillatorNode | null = null;
  private gain: GainNode | null = null;

  private context(): AudioContext {
    if (!this.ctx) this.ctx = new AudioContext();
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  blip(kind: "ok" | "bad" | "clear", enabled: boolean): void {
    if (!enabled) return;
    const ctx = this.context();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === "bad" ? "square" : "triangle";
    osc.frequency.value = kind === "clear" ? 520 : kind === "ok" ? 340 : 140;
    gain.gain.value = kind === "bad" ? 0.02 : 0.04;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (kind === "clear" ? 0.28 : 0.12));
    osc.stop(ctx.currentTime + 0.3);
  }

  setMusic(on: boolean): void {
    if (!on) {
      this.drone?.stop();
      this.drone = null;
      return;
    }
    if (this.drone) return;
    const ctx = this.context();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 98;
    gain.gain.value = 0.012;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    this.drone = osc;
    this.gain = gain;
  }
}
