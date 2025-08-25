"use client"

import { useEffect, useRef, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage: (message: string) => void }
    jsQR?: any
    BarcodeDetector?: any
  }
}

export default function QRInlineAuto() {
  const [text, setText] = useState("")
  const [errMsg, setErrMsg] = useState<string>("")
  const [needTap, setNeedTap] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)
  const detectorRef = useRef<any | null>(null)
  const lastPayloadRef = useRef<string>("")
  const lastTsRef = useRef<number>(0)

  useEffect(() => {
    if ("BarcodeDetector" in window) {
      try {
        detectorRef.current = new window.BarcodeDetector({ formats: ["qr_code"] })
      } catch {}
    }
    if (!detectorRef.current) {
      const s = document.createElement("script")
      s.src = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js"
      s.onerror = () => setErrMsg("Không thể tải thư viện quét QR")
      document.head.appendChild(s)
    }
  }, [])

  const secureOk = () => window.isSecureContext || location.hostname === "localhost"

  const resolveQrContent = async (payload: string): Promise<string> => {
    try {
      const u = new URL(payload)
      if (u.protocol === "http:" || u.protocol === "https:") {
        setIsLoading(true)
        try {
          const res = await fetch(`/api/qr-content?url=${encodeURIComponent(u.toString())}`)
          const data = await res.json()
          if (data?.content) return String(data.content)
        } finally {
          setIsLoading(false)
        }
      }
    } catch {
      // không phải URL -> trả nguyên
    }
    return payload
  }

  const startCamera = async () => {
    setErrMsg("")
    setNeedTap(false)
    if (!secureOk()) {
      setErrMsg("Trang phải chạy HTTPS/localhost để dùng camera.")
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrMsg("Thiết bị không hỗ trợ getUserMedia.")
      return
    }

    try {
      const stream = await navigator.mediaDevices
        .getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280, min: 640 },
            height: { ideal: 720, min: 480 },
            aspectRatio: { ideal: 1 },
          },
          audio: false,
        })
        .catch(() => navigator.mediaDevices.getUserMedia({ video: true, audio: false }))

      if (!stream) throw new Error("No stream")
      streamRef.current = stream

      const video = videoRef.current!
      video.srcObject = stream
      video.muted = true
      ;(video as any).playsInline = true
      video.setAttribute("playsinline", "true")
      video.setAttribute("webkit-playsinline", "true")
      video.setAttribute("muted", "true")
      video.setAttribute("autoplay", "true")

      await video.play().catch((e) => {
        setNeedTap(true)
        throw e
      })
      scanLoop()
    } catch (e: any) {
      const name = e?.name || ""
      if (name === "NotAllowedError" || name === "SecurityError") {
        setErrMsg("Quyền camera bị từ chối. Hãy cấp quyền cho trang.")
        setNeedTap(true)
      } else if (name === "NotReadableError") {
        setErrMsg("Camera đang bận bởi app khác.")
      } else {
        setErrMsg("Không thể truy cập camera. Kiểm tra HTTPS/iframe allow/quyền.")
      }
      console.error(e)
    }
  }

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }

  useEffect(() => {
    startCamera()
    return stopCamera
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const scanLoop = () => {
    const video = videoRef.current!,
      canvas = canvasRef.current!,
      ctx = canvas.getContext("2d")!

    const tick = async () => {
      if (!video.videoWidth) {
        rafRef.current = requestAnimationFrame(tick)
        return
      }
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

      try {
        let payload: string | null = null
        if (detectorRef.current) {
          const bmp = await createImageBitmap(canvas)
          const codes = await detectorRef.current.detect(bmp)
          if (codes?.[0]?.rawValue) payload = codes[0].rawValue as string
        } else if (window.jsQR) {
          const id = ctx.getImageData(0, 0, canvas.width, canvas.height)
          const code = window.jsQR(id.data, id.width, id.height, { inversionAttempts: "dontInvert" })
          if (code?.data) payload = code.data as string
        }

        const now = Date.now()
        if (payload && (payload !== lastPayloadRef.current || now - lastTsRef.current > 1500)) {
          lastPayloadRef.current = payload
          lastTsRef.current = now

          const content = await resolveQrContent(payload)
          setText(content)

          window.ReactNativeWebView?.postMessage(JSON.stringify({ type: "QR_SCANNED", data: content }))
        }
      } catch {}
      rafRef.current = requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)
  }

  const requestOnTap = async () => {
    setNeedTap(false)
    await startCamera()
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-pink-50 to-rose-50 p-4">
      <div className="max-w-md mx-auto">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-rose-800 mb-2">Tư vấn hôn nhân Cpp</h1>
          <p className="text-rose-600 text-sm">Quét mã QR để mời đối tác vào ứng dụng</p>
        </div>

        <Card className="border-rose-200 shadow-lg bg-white/80 backdrop-blur-sm">
          <CardHeader className="text-center bg-gradient-to-r from-rose-100 to-pink-100 rounded-t-lg">
            <CardTitle className="text-rose-800">Quét mã mời đối tác</CardTitle>
            <CardDescription className="text-rose-600">
              Hướng camera về phía mã QR để mời đối tác tham gia
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 p-6">
            <div className="relative aspect-square bg-rose-50 rounded-lg overflow-hidden border-2 border-rose-200">
              <video
                ref={videoRef}
                className="w-full h-full object-cover"
                autoPlay
                muted
                playsInline
                controls={false}
              />
              <div className="pointer-events-none absolute inset-0 border-2 border-rose-400 rounded-lg">
                <div className="absolute top-4 left-4 w-6 h-6 border-t-2 border-l-2 border-rose-500"></div>
                <div className="absolute top-4 right-4 w-6 h-6 border-t-2 border-r-2 border-rose-500"></div>
                <div className="absolute bottom-4 left-4 w-6 h-6 border-b-2 border-l-2 border-rose-500"></div>
                <div className="absolute bottom-4 right-4 w-6 h-6 border-b-2 border-r-2 border-rose-500"></div>
              </div>

              {needTap && (
                <button
                  onClick={requestOnTap}
                  className="absolute inset-0 flex items-center justify-center bg-rose-900/40 text-white text-sm font-medium hover:bg-rose-900/50 transition-colors"
                >
                  Chạm để cấp quyền camera
                </button>
              )}

              {isLoading && (
                <div className="absolute inset-0 flex items-center justify-center bg-rose-900/40 text-white text-sm font-medium">
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    Đang tải thông tin mời...
                  </div>
                </div>
              )}
            </div>

            <canvas ref={canvasRef} className="hidden" />

            <div className="text-sm">
              <div className="font-medium mb-2 text-rose-800">Thông tin mời đối tác:</div>
              <div className="p-3 rounded-lg border border-rose-200 bg-rose-50/50 break-all min-h-12 text-rose-900">
                {text || "Chưa có thông tin - hãy quét mã QR mời đối tác"}
              </div>
            </div>

            {errMsg && (
              <div className="text-rose-700 text-sm break-all bg-rose-100 p-3 rounded-lg border border-rose-300">
                {errMsg}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
