/* Soft bell tones and paper sounds, made in code. Included by the starter templates; see lib/starter-cards.js. */
  // ================= sound: starts with the first tap or key, as browsers require =================
  let audio = null, awake = false;
  const wake = () => {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!audio && Audio) audio = new Audio();
    if (audio?.state === "suspended") audio.resume().catch(() => {});
    awake = true;
  };
  addEventListener("pointerdown", wake, true); addEventListener("keydown", wake, true);
  const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
  function tone(freq, at = 0, length = .9, level = .13) {
    if (!awake || !audio) return;
    const t = audio.currentTime + at;
    for (const [ratio, part] of [[1, 1], [2.01, .28], [3.9, .08]]) {
      const osc = audio.createOscillator(), gain = audio.createGain();
      osc.frequency.value = freq * ratio;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(level * part, t + .012);
      gain.gain.exponentialRampToValueAtTime(.0001, t + length / sqrt(ratio));
      osc.connect(gain).connect(audio.destination);
      osc.start(t); osc.stop(t + length + .05);
    }
  }
  function puff(length = .28, level = .16) {
    if (!awake || !audio) return;
    const size = Math.floor(audio.sampleRate * length), buffer = audio.createBuffer(1, size, audio.sampleRate), out = buffer.getChannelData(0);
    for (let i = 0; i < size; i += 1) out[i] = (Math.random() * 2 - 1) * sin(PI * i / size) ** 2;
    const src = audio.createBufferSource(), low = audio.createBiquadFilter(), gain = audio.createGain();
    src.buffer = buffer; low.type = "lowpass"; low.frequency.value = 1100; gain.gain.value = level;
    src.connect(low).connect(gain).connect(audio.destination); src.start();
  }
