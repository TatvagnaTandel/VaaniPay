class WisprAudio extends AudioWorkletProcessor {
  packet = new Float32Array(sampleRate / 10)
  offset = 0
  finished = false

  constructor() {
    super()
    this.port.onmessage = ({ data }) => {
      if (data !== 'flush') return
      this.finished = true
      if (this.offset) this.sendPacket()
      this.port.postMessage('flushed')
    }
  }

  sendPacket() {
    this.port.postMessage(this.packet, [this.packet.buffer])
    this.packet = new Float32Array(sampleRate / 10)
    this.offset = 0
  }

  process([input]) {
    if (this.finished) return false
    for (const sample of input?.[0] ?? []) {
      this.packet[this.offset++] = sample
      if (this.offset === this.packet.length) this.sendPacket()
    }
    return true
  }
}

registerProcessor('wispr-audio', WisprAudio)
