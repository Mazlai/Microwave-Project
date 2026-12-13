// Tous les sons sont synthétisés avec Web Audio : aucun fichier à charger.
export function createSound() {
  let context = null;
  let master = null;
  let hum = null;
  let noiseBuffer = null;
  let muted = false;

  // Les navigateurs n'autorisent le son qu'après un premier geste.
  function wake() {
    if (context) {
      if (context.state === 'suspended') context.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(context.destination);

    noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  function envelope(peak, attack, decay, at = context.currentTime) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    gain.connect(master);
    return gain;
  }

  function tone(frequency, peak, decay, { type = 'sine', glide = null, delay = 0 } = {}) {
    if (!context) return;
    const at = context.currentTime + delay;
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, at);
    if (glide) oscillator.frequency.exponentialRampToValueAtTime(glide, at + decay);
    oscillator.connect(envelope(peak, 0.004, decay, at));
    oscillator.start(at);
    oscillator.stop(at + decay + 0.1);
  }

  function burst(frequency, peak, decay, { type = 'bandpass', q = 1 } = {}) {
    if (!context) return;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    source.connect(filter).connect(envelope(peak, 0.002, decay));
    source.start(context.currentTime, Math.random() * 0.5);
    source.stop(context.currentTime + decay + 0.1);
  }

  function startHum() {
    if (!context || hum) return;
    const gain = context.createGain();
    gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(0.16, context.currentTime + 0.5);
    gain.connect(master);

    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    filter.connect(gain);
    const oscillators = [50, 100, 151].map((frequency, i) => {
      const oscillator = context.createOscillator();
      oscillator.type = i === 0 ? 'sawtooth' : 'triangle';
      oscillator.frequency.value = frequency;
      oscillator.connect(filter);
      oscillator.start();
      return oscillator;
    });
    const fan = context.createBufferSource();
    fan.buffer = noiseBuffer;
    fan.loop = true;
    const fanFilter = context.createBiquadFilter();
    fanFilter.type = 'bandpass';
    fanFilter.frequency.value = 520;
    fanFilter.Q.value = 0.6;
    const fanGain = context.createGain();
    fanGain.gain.value = 0.5;
    fan.connect(fanFilter).connect(fanGain).connect(gain);
    fan.start();
    hum = { gain, sources: [...oscillators, fan] };
  }

  function stopHum() {
    if (!hum) return;
    const { gain, sources } = hum;
    hum = null;
    gain.gain.cancelScheduledValues(context.currentTime);
    gain.gain.setTargetAtTime(0, context.currentTime, 0.08);
    sources.forEach((source) => source.stop(context.currentTime + 0.6));
  }

  return {
    wake,
    startHum,
    stopHum,
    click: () => burst(2600, 0.5, 0.03, { q: 2 }),
    tick: () => burst(4200, 0.16, 0.015, { q: 3 }),
    doorOpen() {
      burst(900, 0.6, 0.05);
      tone(170, 0.4, 0.1, { glide: 90 });
    },
    doorShut() {
      burst(420, 0.9, 0.07);
      tone(120, 0.8, 0.16, { glide: 55 });
    },
    place: () => tone(1250, 0.14, 0.25, { glide: 1180 }),
    pop() {
      burst(500 + Math.random() * 900, 0.55, 0.045, { q: 1.4 });
      tone(260 + Math.random() * 160, 0.25, 0.05, { glide: 110 });
    },
    zap: () => burst(1800 + Math.random() * 3200, 0.55, 0.05 + Math.random() * 0.05, { q: 0.7 }),
    trip() {
      tone(90, 0.9, 0.4, { type: 'square', glide: 32 });
      burst(240, 0.9, 0.25, { type: 'lowpass' });
    },
    // Le « ding » : une petite cloche, avec ses harmoniques désaccordées.
    ding() {
      [[2093, 0.5, 1.9], [4216, 0.2, 1.1], [6310, 0.1, 0.6], [2101, 0.22, 1.6]]
        .forEach(([frequency, peak, decay]) => tone(frequency, peak, decay));
    },
    setMuted(value) {
      muted = value;
      if (master) master.gain.setTargetAtTime(muted ? 0 : 0.5, context.currentTime, 0.02);
    },
  };
}
