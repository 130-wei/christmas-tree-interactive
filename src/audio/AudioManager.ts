export class AudioManager {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled = false;
  private nextNoteAt = 0;
  private noteIndex = 0;
  private notes = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880, 783.99];

  async toggle() {
    if (!this.context) {
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = 0.12;
      this.master.connect(this.context.destination);
    }
    if (this.context.state === "suspended") await this.context.resume();
    this.enabled = !this.enabled;
    this.nextNoteAt = this.context.currentTime + 0.05;
    if (this.master)
      this.master.gain.setTargetAtTime(
        this.enabled ? 0.12 : 0,
        this.context.currentTime,
        0.15,
      );
    return this.enabled;
  }

  update() {
    if (!this.enabled || !this.context || !this.master) return;
    while (this.nextNoteAt < this.context.currentTime + 0.15) {
      const frequency = this.notes[this.noteIndex % this.notes.length];
      this.playNote(
        frequency,
        this.nextNoteAt,
        this.noteIndex % 4 === 0 ? 1.8 : 1.2,
      );
      if (this.noteIndex % 4 === 0)
        this.playNote(frequency / 2, this.nextNoteAt, 2.4, 0.25);
      this.noteIndex += 1;
      this.nextNoteAt += 0.58;
    }
  }

  private playNote(
    frequency: number,
    start: number,
    duration: number,
    volume = 0.45,
  ) {
    if (!this.context || !this.master) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.05);
  }

  get isEnabled() {
    return this.enabled;
  }

  async dispose() {
    this.enabled = false;
    await this.context?.close();
    this.context = null;
  }
}
