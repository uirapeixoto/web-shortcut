// Text-to-speech via a locally running Kokoro-FastAPI server (OpenAI-compatible
// /v1/audio/speech endpoint). Runs entirely client-side — no backend proxy.

const KOKORO_BASE_URL = 'http://localhost:8880'
const HEALTH_TIMEOUT_MS = 2_000

export const PT_VOICES = [
  { id: 'pf_dora',  label: 'Dora (feminina)' },
  { id: 'pm_alex',  label: 'Alex (masculina)' },
  { id: 'pm_santa', label: 'Santa (masculina)' },
]

export function useKokoroTts() {
  let audio   = null
  let aborter = null

  async function checkAvailable() {
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), HEALTH_TIMEOUT_MS)
      const r = await fetch(`${KOKORO_BASE_URL}/v1/audio/voices`, { signal: ctrl.signal })
      clearTimeout(timer)
      return r.ok
    } catch {
      return false
    }
  }

  async function speak(text, voice, { onEnd, onError } = {}) {
    stop()
    if (!text?.trim()) return

    aborter = new AbortController()
    try {
      const r = await fetch(`${KOKORO_BASE_URL}/v1/audio/speech`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ model: 'kokoro', input: text, voice, response_format: 'mp3' }),
        signal:  aborter.signal,
      })
      if (!r.ok) throw new Error(`Kokoro respondeu ${r.status}`)

      const blob = await r.blob()
      const url  = URL.createObjectURL(blob)

      audio = new Audio(url)
      audio.onended = () => { URL.revokeObjectURL(url); onEnd?.() }
      audio.onerror = () => { URL.revokeObjectURL(url); onError?.(new Error('Falha ao reproduzir áudio')) }
      await audio.play()
    } catch (err) {
      if (err?.name !== 'AbortError') onError?.(err)
    }
  }

  function pause()  { audio?.pause() }
  function resume() { audio?.play().catch(() => {}) }

  function stop() {
    aborter?.abort()
    aborter = null
    if (audio) {
      audio.pause()
      audio.onended = null
      audio.onerror = null
      audio = null
    }
  }

  function isPlaying() {
    return !!audio && !audio.paused
  }

  return { checkAvailable, speak, pause, resume, stop, isPlaying }
}
