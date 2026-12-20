/** A short, original arrangement of the traditional Jingle Bells refrain.
 * One mono buffer lets us stop the whole ensemble when the launch screen leaves. */
export function christmasMusic(rate = 24000) {
  const samples = new Float32Array(Math.ceil(rate * 2.6));
  const beat = 0.146;
  const tau = Math.PI * 2;
  let seed = 738;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  function voice(start: number, duration: number, signal: (t: number) => number) {
    const offset = Math.round(start * rate);
    const count = Math.min(samples.length - offset, Math.floor(duration * rate));
    for (let i = 0; i < count; i++) {
      const t = i / rate;
      samples[offset + i] += signal(t) * Math.min(1, t * 300, (count - i) / (rate * 0.026));
    }
  }
  // Music box melody with a soft wooden attack, doubled an octave below.
  const tune = [659, 659, 659, 0, 659, 659, 659, 0, 659, 784, 523.25, 587.33, 659];
  tune.forEach((hz, i) => {
    if (!hz) return;
    const long = !tune[i + 1];
    voice(i * beat, long ? 0.8 : 0.22, (t) => {
      const a = tau * hz * t;
      return (
        (0.17 * Math.sin(a) + 0.08 * Math.sin(a / 2) + 0.035 * Math.sin(a * 2.002)) * Math.exp(-(long ? 5.6 : 11) * t) +
        0.036 * Math.sin(3.02 * a) * Math.exp(-28 * t)
      );
    });
  });
  // Alternating pizzicato bass and off-beat chords.
  for (let i = 0; i <= 12; i += 2) {
    for (const hz of i % 4 === 0 ? [130.81, 196] : i === 10 ? [196, 246.94, 293.66] : [196, 261.63, 329.63]) {
      voice(i * beat, 0.57, (t) => {
        const a = tau * hz * t;
        return (0.068 * Math.sin(a) + 0.031 * Math.sin(2 * a) + 0.019 * Math.sin(3 * a)) * Math.exp(-10 * t);
      });
    }
    // Paired sleigh-bell shakes with lightly detuned metallic partials.
    for (const delay of [0, 0.038]) {
      const centre = 1 + random() * 0.026;
      voice(i * beat + delay, 0.21, (t) => {
        const a = tau * centre * t;
        return (0.014 * Math.sin(3420 * a) + 0.012 * Math.sin(4740 * a) + 0.009 * Math.sin(6360 * a) + 0.017 * random()) * Math.exp(-25 * t);
      });
    }
  }
  return samples;
}

let song: Float32Array | undefined;

export function playHoliday(ctx: AudioContext, tune: string) {
  const output = ctx.createGain();
  output.connect(ctx.destination);
  const start = ctx.currentTime;
  if (tune === "christmas") {
    song ??= christmasMusic();
    const source = ctx.createBufferSource();
    source.buffer = ctx.createBuffer(1, song.length, 24000);
    source.buffer.getChannelData(0).set(song);
    source.connect(output);
    source.onended = () => output.disconnect();
    source.start();
  } else {
    const notes = tune === "sparkle" ? [1046, 1318, 1568, 2093, 2637] : [784, 988, 1175, 1568];
    notes.forEach((hz, i) => {
      const t = start + i * (tune === "sparkle" ? 0.075 : 0.13);
      const source = ctx.createOscillator();
      source.frequency.value = hz;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.085, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
      source.connect(gain).connect(output);
      if (i === notes.length - 1) source.onended = () => output.disconnect();
      source.start(t);
      source.stop(t + 0.72);
    });
  }
  return () => {
    if (ctx.state !== "running") return output.disconnect();
    output.gain.setValueAtTime(1, ctx.currentTime);
    output.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.07);
    window.setTimeout(() => output.disconnect(), 100);
  };
}
