// Mixes the input to mono and hands it over in 1024-sample blocks.
registerProcessor('qorovul-tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.block = new Float32Array(1024); this.n = 0; }
  process(inputs) {
    const c = inputs[0];
    if (c.length) for (let k = 0; k < c[0].length; k++) {
      let v = 0;
      for (const h of c) v += h[k] / c.length;
      this.block[this.n++] = v;
      if (this.n === 1024) { this.port.postMessage(this.block); this.block = new Float32Array(1024); this.n = 0; }
    }
    return true;
  }
});
