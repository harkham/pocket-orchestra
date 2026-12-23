import { declareAudio } from './engine'

/** Records the microphone, dated on the audio clock, for tuning. */
export async function openMicrophone(ctx: AudioContext) {
  declareAudio('play-and-record')
  const stream = await navigator.mediaDevices.getUserMedia({
    // Any “smart” processing would erase exactly what we want to hear.
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
  })
  const code = `registerProcessor('tap', class extends AudioWorkletProcessor {
    process([input]) {
      if (input[0]) this.port.postMessage([currentTime, input[0].slice()])
      return true
    }
  })`
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
  await ctx.audioWorklet.addModule(url)
  URL.revokeObjectURL(url)
  const mic = ctx.createMediaStreamSource(stream)
  const tap = new AudioWorkletNode(ctx, 'tap', { numberOfOutputs: 0 })
  const blocks: [number, Float32Array][] = []
  tap.port.onmessage = (e) => blocks.push(e.data)
  mic.connect(tap)

  return {
    /** Closes the microphone; returns the recording and the audio time of its first sample. */
    stop(): { recording: Float32Array; startedAt: number } {
      mic.disconnect()
      for (const track of stream.getTracks()) track.stop()
      declareAudio('playback')
      const startedAt = blocks[0]?.[0] ?? 0
      const last = blocks.at(-1)
      const length = last ? Math.round((last[0] - startedAt) * ctx.sampleRate) + last[1].length : 0
      const recording = new Float32Array(length)
      for (const [t, data] of blocks) recording.set(data, Math.round((t - startedAt) * ctx.sampleRate))
      return { recording, startedAt }
    },
  }
}
