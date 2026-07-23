import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import { useEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { defaultMemeConfig, IMemeConfig, IMemeReaction, MemeReactionId } from "./memeConfig";
import "./styles.css";

interface ILandmark {
    x: number;
    y: number;
}

interface IExpressionMeasurements {
    eyeOpening: number;
    mouthOpening: number;
    mouthAsymmetry: number;
}

type CameraState = "idle" | "loading" | "ready" | "error";

const VISION_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm";
const FACE_LANDMARKER_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

export default function App(): JSX.Element {
    const videoRef = useRef<HTMLVideoElement>(null);
    const overlayRef = useRef<HTMLCanvasElement>(null);
    const faceLandmarkerRef = useRef<FaceLandmarker | null>(null);
    const animationFrameRef = useRef<number | null>(null);
    const lastVideoTimeRef = useRef(-1);
    const [cameraState, setCameraState] = useState<CameraState>("idle");
    const [cameraError, setCameraError] = useState("");
    const [thresholds, setThresholds] = useState(defaultMemeConfig.thresholds);
    const [activeReactionId, setActiveReactionId] = useState<MemeReactionId>("neutral");
    const [isFaceDetected, setIsFaceDetected] = useState(false);
    const [measurements, setMeasurements] = useState<IExpressionMeasurements | null>(null);

    const activeReaction: IMemeReaction = defaultMemeConfig.reactions.find(
        (reaction) => reaction.id === activeReactionId,
    ) ?? defaultMemeConfig.reactions.find((reaction) => reaction.id === "neutral")!;

    useEffect(() => {
        const abortController = new AbortController();

        fetch("/api/meme/config", { signal: abortController.signal })
            .then(async (response) => response.ok
                ? response.json() as Promise<Pick<IMemeConfig, "thresholds">>
                : Promise.reject())
            .then((configuration) => setThresholds(configuration.thresholds))
            .catch(() => undefined);

        return () => abortController.abort();
    }, []);

    useEffect(() => () => stopCamera(), []);

    async function startCamera(): Promise<void> {
        if (!navigator.mediaDevices?.getUserMedia) {
            setCameraError("Este navegador no permite usar la camara.");
            setCameraState("error");
            return;
        }

        setCameraState("loading");
        setCameraError("");

        try {
            const [vision, cameraStream] = await Promise.all([
                FilesetResolver.forVisionTasks(VISION_WASM_URL),
                navigator.mediaDevices.getUserMedia({
                    audio: false,
                    video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
                }),
            ]);

            faceLandmarkerRef.current = await FaceLandmarker.createFromOptions(vision, {
                baseOptions: {
                    modelAssetPath: FACE_LANDMARKER_MODEL_URL,
                    delegate: "GPU",
                },
                runningMode: "VIDEO",
                numFaces: 1,
            });

            const videoElement = videoRef.current;
            if (!videoElement) {
                cameraStream.getTracks().forEach((track) => track.stop());
                return;
            }

            videoElement.srcObject = cameraStream;
            await videoElement.play();
            setCameraState("ready");
            renderCameraFrame();
        } catch (error) {
            console.error("Unable to initialize MeowCV camera", error);
            setCameraError("No pudimos abrir la camara. Revisa los permisos y vuelve a intentarlo.");
            setCameraState("error");
        }
    }

    function stopCamera(): void {
        if (animationFrameRef.current !== null) {
            cancelAnimationFrame(animationFrameRef.current);
            animationFrameRef.current = null;
        }

        const videoElement = videoRef.current;
        const cameraStream = videoElement?.srcObject as MediaStream | null;
        cameraStream?.getTracks().forEach((track) => track.stop());
        if (videoElement) videoElement.srcObject = null;

        faceLandmarkerRef.current?.close();
        faceLandmarkerRef.current = null;
        lastVideoTimeRef.current = -1;
        setCameraState("idle");
        setIsFaceDetected(false);
        setMeasurements(null);
    }

    function renderCameraFrame(): void {
        const videoElement = videoRef.current;
        const overlayCanvas = overlayRef.current;
        const faceLandmarker = faceLandmarkerRef.current;

        if (!videoElement || !overlayCanvas || !faceLandmarker || cameraState === "error") return;

        if (videoElement.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && lastVideoTimeRef.current !== videoElement.currentTime) {
            lastVideoTimeRef.current = videoElement.currentTime;
            const detectionResult = faceLandmarker.detectForVideo(videoElement, performance.now());
            const faceLandmarks = detectionResult.faceLandmarks[0] as ILandmark[] | undefined;
            drawLandmarks({ overlayCanvas, faceLandmarks });

            if (faceLandmarks) {
                const expressionMeasurements = getExpressionMeasurements(faceLandmarks);
                const reactionId = getReactionId({ faceLandmarks, thresholds });
                setMeasurements(expressionMeasurements);
                setActiveReactionId(reactionId);
                setIsFaceDetected(true);
            } else {
                setMeasurements(null);
                setIsFaceDetected(false);
            }
        }

        animationFrameRef.current = requestAnimationFrame(renderCameraFrame);
    }

    return (
        <main className="app-shell">
            <section className="studio" aria-label="Estudio de deteccion facial">
                <div className="camera-panel panel">
                    <div className="panel-header">
                        <span>CAMARA EN VIVO</span>
                        <span className={`signal ${cameraState === "ready" ? "is-live" : ""}`}>
                            <i /> {cameraState === "ready" ? "LIVE" : "OFFLINE"}
                        </span>
                    </div>
                    <div className="camera-stage">
                        <video ref={videoRef} muted playsInline className="camera-feed" />
                        <canvas ref={overlayRef} className="landmark-overlay" />
                        {cameraState !== "ready" && (
                            <div className="camera-empty">
                                <span className="crosshair">+</span>
                                <p>{cameraState === "loading" ? "PREPARANDO EL BIGOTE..." : "ESPERANDO A TU CARA"}</p>
                            </div>
                        )}
                    </div>
                    <div className="camera-footer">
                        <span className={isFaceDetected ? "detected" : ""}>{isFaceDetected ? "ROSTRO DETECTADO" : "SIN ROSTRO"}</span>
                        <span>468 PUNTOS</span>
                    </div>
                </div>

                <aside className="reaction-panel panel">
                    <div className="panel-header"><span>REACCION ACTUAL</span><span>01 / {defaultMemeConfig.reactions.length.toString().padStart(2, "0")}</span></div>
                    <div className="cat-frame">
                        <img src={activeReaction.imageUrl} alt={`Meme: ${activeReaction.label}`} />
                        <span className="frame-corner top-left" />
                        <span className="frame-corner top-right" />
                        <span className="frame-corner bottom-left" />
                        <span className="frame-corner bottom-right" />
                    </div>
                    <div className="reaction-copy">
                        <p className="reaction-name">{activeReaction.label}</p>
                        <p>{isFaceDetected ? activeReaction.description : "Inicia la camara para activar una reaccion."}</p>
                    </div>
                    <div className="expression-meter">
                        <div><span>OJOS</span><b>{measurements ? measurements.eyeOpening.toFixed(3) : "---"}</b></div>
                        <div><span>BOCA</span><b>{measurements ? measurements.mouthOpening.toFixed(3) : "---"}</b></div>
                        <div><span>GESTO</span><b>{measurements ? measurements.mouthAsymmetry.toFixed(3) : "---"}</b></div>
                    </div>
                </aside>
            </section>

            <section className="controls" aria-label="Controles de camara">
                {cameraState === "ready" ? (
                    <button className="camera-button stop" type="button" onClick={stopCamera}>Detener camara</button>
                ) : (
                    <button className="camera-button" type="button" onClick={startCamera} disabled={cameraState === "loading"}>
                        {cameraState === "loading" ? "Conectando..." : "Activar mi camara"}
                    </button>
                )}
                {cameraError && <p className="camera-error" role="alert">{cameraError}</p>}
            </section>

            <section className="reaction-guide" aria-label="Guia de expresiones">
                {defaultMemeConfig.reactions.map((reaction, index) => (
                    <article className={reaction.id === activeReactionId && isFaceDetected ? "guide-card active" : "guide-card"} key={reaction.id}>
                        <span>0{index + 1}</span>
                        <h2>{reaction.label}</h2>
                        <p>{reaction.description}</p>
                    </article>
                ))}
            </section>

            <footer>Inspirado en MeowCV: Face Mesh + gatos con criterio.</footer>
        </main>
    );
}

function getReactionId({ faceLandmarks, thresholds }: { faceLandmarks: ILandmark[]; thresholds: IMemeConfig["thresholds"] }): MemeReactionId {
    const measurements = getExpressionMeasurements(faceLandmarks);

    if (measurements.mouthOpening > thresholds.mouthOpening) return "tongue";
    if (measurements.eyeOpening > thresholds.eyeOpening) return "shock";
    if (measurements.eyeOpening < thresholds.squinting) return "glare";
    if (measurements.mouthOpening > thresholds.mouthPeek || measurements.mouthAsymmetry > thresholds.mouthAsymmetry) return "disgust";
    return "neutral";
}

function getExpressionMeasurements(faceLandmarks: ILandmark[]): IExpressionMeasurements {
    const leftEyeOpening = Math.abs(faceLandmarks[159].y - faceLandmarks[145].y);
    const rightEyeOpening = Math.abs(faceLandmarks[386].y - faceLandmarks[374].y);

    return {
        eyeOpening: (leftEyeOpening + rightEyeOpening) / 2,
        mouthOpening: Math.abs(faceLandmarks[13].y - faceLandmarks[14].y),
        mouthAsymmetry: Math.abs(faceLandmarks[61].y - faceLandmarks[291].y),
    };
}

function drawLandmarks({ overlayCanvas, faceLandmarks }: { overlayCanvas: HTMLCanvasElement; faceLandmarks?: ILandmark[] }): void {
    const videoElement = videoRefForCanvas(overlayCanvas);
    if (!videoElement) return;

    const width = videoElement.videoWidth;
    const height = videoElement.videoHeight;
    if (!width || !height) return;

    if (overlayCanvas.width !== width || overlayCanvas.height !== height) {
        overlayCanvas.width = width;
        overlayCanvas.height = height;
    }

    const context = overlayCanvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, width, height);
    if (!faceLandmarks) return;

    context.fillStyle = "#c7ff49";
    for (const landmark of faceLandmarks) {
        context.beginPath();
        context.arc(landmark.x * width, landmark.y * height, 1.25, 0, Math.PI * 2);
        context.fill();
    }
}

function videoRefForCanvas(overlayCanvas: HTMLCanvasElement): HTMLVideoElement | undefined {
    return overlayCanvas.parentElement?.querySelector("video") ?? undefined;
}
