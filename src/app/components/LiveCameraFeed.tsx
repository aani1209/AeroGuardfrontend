"use client";

import * as cocoSsd from "@tensorflow-models/coco-ssd";
import "@tensorflow/tfjs";
import { motion } from "motion/react";
import { Video, Maximize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

interface Detection {
  id: number;
  label: string;
  confidence: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export function LiveCameraFeed() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const modelRef = useRef<cocoSsd.ObjectDetection | null>(null);

  const [detections, setDetections] = useState<Detection[]>([]);
  const [scanLine, setScanLine] = useState(0);
  const [alertMessage, setAlertMessage] = useState("");
  const [lastAlertTime, setLastAlertTime] = useState<number>(0);

  /**
   * 🎥 Start webcam
   */
  useEffect(() => {
    async function startCamera() {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    }

    startCamera();
  }, []);

  /**
   * 🧠 Load AI model
   */
  useEffect(() => {
    cocoSsd.load().then((model) => {
      modelRef.current = model;
      console.log("✅ COCO-SSD model loaded");
    });
  }, []);

  /**
   * 🔍 Run detection loop
   */
  useEffect(() => {
    const interval = setInterval(async () => {
      if (
        videoRef.current &&
        modelRef.current &&
        videoRef.current.readyState === 4
      ) {
        const predictions = await modelRef.current.detect(videoRef.current);

        const filtered = predictions
          .filter(
            (p) =>
              p.score > 0.55 &&
              [
                "person",
                "bottle",
                "cell phone",
                "laptop",
                "backpack",
                "knife",
                "sports ball",
                "scissors",
                "bird",
                "airplane",
              ].includes(p.class)
          )
          .map((p, index) => {
            const [x, y, width, height] = p.bbox;

            return {
              id: index,
              label: p.class === "bottle" ? "Drone" : p.class,
              confidence: Math.round(p.score * 100),
              x: (x / videoRef.current!.videoWidth) * 100,
              y: (y / videoRef.current!.videoHeight) * 100,
              width: (width / videoRef.current!.videoWidth) * 100,
              height: (height / videoRef.current!.videoHeight) * 100,
            };
          });

        setDetections(filtered);

        // 🚨 AUTO ALERT if bottle (treated as drone)
        const droneLike = filtered.find((d) => d.label === "Drone");
        if (droneLike) {
          sendThreatAlert(droneLike);
        }
      }
    }, 1200);

    return () => clearInterval(interval);
  }, []);

  /**
   * 🚨 Send alert to backend
   */
  async function sendThreatAlert(detection: Detection) {
    const currentTime = Date.now();
    const timeSinceLastAlert = currentTime - lastAlertTime;
    const cooldownPeriod = 10000; // 10 seconds

    // Check cooldown
    if (timeSinceLastAlert < cooldownPeriod) {
      console.log('Alert suppressed - cooldown active');
      return;
    }

    try {
      await api.trigger({
        threat_detected: true,
        detection: {
          class_name: "drone",
          confidence: detection.confidence / 100,
          bbox: [
            detection.x,
            detection.y,
            detection.x + detection.width,
            detection.y + detection.height,
          ],
          timestamp: new Date().toISOString(),
          threat_level: "HIGH",
        },
      });

      setAlertMessage("🚨 Drone-like object detected & alert sent");
      setLastAlertTime(currentTime); // Update last alert time
      
      // Clear alert message after 3 seconds
      setTimeout(() => setAlertMessage(""), 3000);
    } catch (err) {
      console.error(err);
      setAlertMessage("❌ Alert failed");
      setTimeout(() => setAlertMessage(""), 3000);
    }
  }

  /**
   * 🔵 Scan animation
   */
  useEffect(() => {
    const scan = setInterval(() => {
      setScanLine((prev) => (prev >= 100 ? 0 : prev + 1));
    }, 30);

    return () => clearInterval(scan);
  }, []);

  return (
    <div className="bg-[#1a1f35] rounded-xl border border-[#1e293b] overflow-hidden shadow-lg">
      {/* HEADER */}
      <div className="bg-[#0f1421] border-b border-[#1e293b] px-6 py-4 flex justify-between">
        <div className="flex items-center gap-3">
          <Video size={20} className="text-[#00d4ff]" />
          <div>
            <h3 className="text-white font-semibold">Live Camera Feed</h3>
            <p className="text-xs text-gray-400">AI Threat Surveillance</p>
          </div>
        </div>

        <motion.button whileHover={{ scale: 1.1 }}>
          <Maximize2 size={18} className="text-gray-400" />
        </motion.button>
      </div>

      {/* VIDEO */}
      <div className="relative aspect-video bg-black overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className="absolute inset-0 w-full h-full object-cover"
        />

        {/* Scan line */}
        <motion.div
          className="absolute left-0 right-0 h-0.5 bg-[#00d4ff]"
          style={{ top: `${scanLine}%` }}
        />

        {/* Detection boxes */}
        {detections.map((d) => (
          <div
            key={d.id}
            className="absolute border-2 border-red-500"
            style={{
              left: `${d.x}%`,
              top: `${d.y}%`,
              width: `${d.width}%`,
              height: `${d.height}%`,
            }}
          >
            <div className="absolute -top-6 left-0 bg-red-500 text-white text-xs px-2 py-0.5 rounded">
              {d.label} • {d.confidence}%
            </div>
          </div>
        ))}

        {/* HUD */}
        <div className="absolute bottom-4 left-4 bg-black/60 px-3 py-2 rounded text-white text-xs">
          Objects detected: <b>{detections.length}</b>
        </div>

        {alertMessage && (
          <div className="absolute bottom-4 right-4 bg-red-600 px-4 py-2 rounded text-white text-xs">
            {alertMessage}
          </div>
        )}
      </div>
    </div>
  );
}