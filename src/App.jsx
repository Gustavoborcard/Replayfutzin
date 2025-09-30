import { useState, useRef, useEffect } from 'react'
import { Video, Circle, Download, AlertCircle, Camera } from 'lucide-react'

export default function App() {
  const [isRecording, setIsRecording] = useState(false)
  const [hasPermission, setHasPermission] = useState(false)
  const [error, setError] = useState('')
  const [videoBuffer, setVideoBuffer] = useState([])
  const [isCapturing, setIsCapturing] = useState(false)

  const [quality, setQuality] = useState('alta')
  const [cameraFacing, setCameraFacing] = useState('front')

  const videoRef = useRef(null)
  const mediaRecorderRef = useRef(null)
  const streamRef = useRef(null)
  const bufferRef = useRef([])
  const tickRef = useRef(null)
  const currentMimeRef = useRef('')

  const BUFFER_DURATION = 15000

  const constraintsByQuality = {
    alta:  { width: { ideal: 1920, max: 1920 }, height: { ideal: 1080, max: 1080 }, frameRate: { ideal: 30, max: 30 } },
    media: { width: { ideal: 1280, max: 1280 }, height: { ideal: 720,  max: 720  }, frameRate: { ideal: 30, max: 30 } },
    baixa: { width: { ideal: 854,  max: 854  },  height: { ideal: 480,  max: 480  }, frameRate: { ideal: 24, max: 24 } },
  }

  function buildConstraints(q = quality, facing = cameraFacing) {
    const base = constraintsByQuality[q] || constraintsByQuality.alta
    const facingMode = (facing === 'front') ? { ideal: 'user' } : { ideal: 'environment' }
    return { ...base, facingMode }
  }

  function pickMime() {
    const candidates = [
      'video/mp4;codecs="h264,aac"',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ]
    for (const type of candidates) {
      try { if (MediaRecorder.isTypeSupported(type)) return type } catch {}
    }
    return ''
  }

  useEffect(() => {
    initializeCamera()
    return () => {
      if (tickRef.current) { clearTimeout(tickRef.current); tickRef.current = null }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop() } catch {}
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop())
        streamRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    ;(async () => {
      try {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach(t => t.stop())
          streamRef.current = null
        }
        await initializeCamera()
      } catch (e) { console.error(e) }
    })()
  }, [quality, cameraFacing])

  useEffect(() => {
    const onVis = () => {
      const mr = mediaRecorderRef.current
      if (!mr) return
      try {
        if (document.hidden && mr.state === 'recording') mr.pause()
        else if (!document.hidden && mr.state === 'paused') mr.resume()
      } catch {}
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const initializeCamera = async () => {
    try {
      setError('')
      const stream = await navigator.mediaDevices.getUserMedia({
        video: buildConstraints(),
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      })
      streamRef.current = stream
      if (videoRef.current) videoRef.current.srcObject = stream
      setHasPermission(true)
      startContinuousRecording()
    } catch (err) {
      console.error('Erro ao acessar a câmera:', err)
      setError('Erro ao acessar a câmera. Verifique permissões e HTTPS.')
      setHasPermission(false)
    }
  }

  const startContinuousRecording = () => {
    if (!streamRef.current) return
    try {
      let options = { mimeType: pickMime() }
      const mediaRecorder = new MediaRecorder(streamRef.current, options)

      mediaRecorderRef.current = mediaRecorder
      currentMimeRef.current = mediaRecorder.mimeType || options.mimeType || ''
      bufferRef.current = []

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          const timestamp = Date.now()
          bufferRef.current.push({ blob: event.data, timestamp })
          const cutoff = timestamp - BUFFER_DURATION
          bufferRef.current = bufferRef.current.filter(c => c.timestamp > cutoff)
          setVideoBuffer([...bufferRef.current])
        }
      }

      mediaRecorder.onstop = () => {
        if (tickRef.current) { clearTimeout(tickRef.current); tickRef.current = null }
      }

      mediaRecorder.onerror = (event) => {
        console.error('Erro no MediaRecorder:', event.error)
        setError('Erro durante a gravação.')
      }

      mediaRecorder.start()
      const tick = () => {
        try { mediaRecorder.requestData() } catch {}
        tickRef.current = setTimeout(tick, 1000)
      }
      tick()
      setIsRecording(true)
    } catch (err) {
      console.error('Erro ao iniciar gravação:', err)
      setError('Erro ao iniciar a gravação')
    }
  }

  const captureLastSeconds = async () => {
    if (bufferRef.current.length === 0) {
      setError('Nenhum vídeo disponível para capturar')
      return
    }
    setIsCapturing(true)
    try {
      const mime = currentMimeRef.current || (mediaRecorderRef.current && mediaRecorderRef.current.mimeType) || 'video/webm'
      const blobs = bufferRef.current.map(c => c.blob)
      const combinedBlob = new Blob(blobs, { type: mime })

      const url = URL.createObjectURL(combinedBlob)
      const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-')
      const ext = mime.includes('mp4') ? 'mp4' : 'webm'
      const filename = `lance-${timestamp}.${ext}`

      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      console.error('Falha ao exportar:', err)
      setError('Falha ao exportar o vídeo')
    } finally {
      setIsCapturing(false)
    }
  }

  return (
    <div className="app">
      <header className="header">
        <div className="title">
          <Video size={22} /> <span>Gravador de Lances</span>
        </div>
        <div className="controls">
          <label>
            Qualidade:&nbsp;
            <select value={quality} onChange={(e) => setQuality(e.target.value)}>
              <option value="alta">Alta (1080p)</option>
              <option value="media">Média (720p)</option>
              <option value="baixa">Baixa (480p)</option>
            </select>
          </label>
          <label>
            Câmera:&nbsp;
            <select value={cameraFacing} onChange={(e) => setCameraFacing(e.target.value)}>
              <option value="front">Frontal</option>
              <option value="back">Traseira</option>
            </select>
          </label>
        </div>
      </header>

      {error && (
        <div className="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <main className="card">
        <div className="video-wrap">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            style={{ transform: cameraFacing === 'front' ? 'scaleX(-1)' : 'none' }}
          />
          {!hasPermission && (
            <div className="overlay">
              <Camera size={28} />
              <p>Conceda acesso à câmera/microfone</p>
            </div>
          )}
        </div>

        <div className="row">
          <div className="status">
            <Circle size={10} color={isRecording ? '#ef4444' : '#9ca3af'} />
            <span>{isRecording ? 'Gravando em buffer…' : 'Aguardando'}</span>
          </div>
          <button className="btn" disabled={!hasPermission || isCapturing} onClick={captureLastSeconds} title="Baixar os últimos 15 segundos">
            <Download size={16} />
            <span>Capturar últimos 15s</span>
          </button>
        </div>

        <details className="details">
          <summary>Detalhes do buffer</summary>
          <div className="grid">
            <div><strong>Chunks:</strong> {videoBuffer.length}</div>
            <div><strong>Formato:</strong> <span className="mono">{currentMimeRef.current || 'auto'}</span></div>
            <div><strong>Câmera:</strong> {cameraFacing}</div>
            <div><strong>Duração:</strong> ~{Math.min(videoBuffer.length, 15)}s</div>
          </div>
        </details>
      </main>

      <footer className="footer">⚽️ GitHub Pages • HTTPS</footer>
    </div>
  )
}
