import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as faceapi from '@vladmandic/face-api';
import { mockDb } from '../db/mockDb';

export default function BiometricKiosk({ onViewDashboard }) {
  const [employees, setEmployees] = useState([]);
  const [logs, setLogs] = useState([]);
  const [time, setTime] = useState(new Date());
  
  // Camera & Scanner State
  const [isCameraActive, setIsCameraActive] = useState(false);
  const streamRef = useRef(null);
  const [cameraPermission, setCameraPermission] = useState('Checking');
  const [isStreamActive, setIsStreamActive] = useState(false);
  const [cameraVideoWidth, setCameraVideoWidth] = useState(0);
  const [cameraVideoHeight, setCameraVideoHeight] = useState(0);
  const [cameraStatusText, setCameraStatusText] = useState('Waiting for camera...');
  const [scannerState, setScannerState] = useState('idle'); // idle, scanning, success, error
  const [scannerMsg, setScannerMsg] = useState('POSITION FACE IN FRONT OF CAMERA');
  const [feedbackLog, setFeedbackLog] = useState(null);
  const [errorDetails, setErrorDetails] = useState('');
  
  // Model Loading State
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [modelsLoadingError, setModelsLoadingError] = useState(null);
  
  // Real-time verification sub-phases
  const [verificationPhase, setVerificationPhase] = useState('idle'); // idle, stabilizing, liveness, capturing, matching
  const [validationMsg, setValidationMsg] = useState('');

  // Terminal / Selection State
  const [enteredId, setEnteredId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [identifiedEmployee, setIdentifiedEmployee] = useState(null);
  
  // Camera Adjustments
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [liveBrightness, setLiveBrightness] = useState(72);
  
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const animationRef = useRef(null);
  const audioContextRef = useRef(null);

  // Dynamic aspect ratio & calibration states
  const [videoAspectRatio, setVideoAspectRatio] = useState('16/9');
  const baselineEARRef = useRef(0.26);
  const isMountedRef = useRef(true);

  // Telemetry & verification states
  const [faceDetected, setFaceDetected] = useState(false);
  const [descriptorGenerated, setDescriptorGenerated] = useState(false);
  const [matchConfidence, setMatchConfidence] = useState('N/A');
  const [currentFPS, setCurrentFPS] = useState(0);

  const consecutiveMatchesRef = useRef({ employeeId: null, count: 0 });
  const faceBorderColorRef = useRef('rgba(20, 184, 166, 0.4)');
  const fpsLastTimeRef = useRef(Date.now());
  const fpsFramesRef = useRef(0);

  // face-api recognition refs
  const latestDetectionRef = useRef(null);
  const allDetectionsRef = useRef([]);
  const isDetectingRef = useRef(false);
  const verificationPhaseRef = useRef('idle');
  const stableStartRef = useRef(null);
  const blinkStateRef = useRef('open');
  const blinkClosedTimeRef = useRef(0);
  const blinkCountRef = useRef(0);
  const blinkVerifiedRef = useRef(false);
  const descriptorFramesRef = useRef([]);
  const targetEmployeeRef = useRef(null);
  const lostFaceFramesRef = useRef(0);

  const setKioskVideoRef = useCallback((node) => {
    videoRef.current = node;
    if (node && streamRef.current && node.srcObject !== streamRef.current) {
      node.srcObject = streamRef.current;
      node.play().catch(e => {
        if (e.name !== 'AbortError') {
          console.warn("Video element play failed in ref callback:", e);
        }
      });
    }
  }, []);

  // Load models on component mount
  useEffect(() => {
    let isMounted = true;
    const loadModels = async () => {
      try {
        console.log("Loading face-api.js models from /models...");
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
          faceapi.nets.faceLandmark68Net.loadFromUri('/models'),
          faceapi.nets.faceRecognitionNet.loadFromUri('/models')
        ]);
        console.log("Models loaded successfully.");
        if (isMounted) setModelsLoaded(true);
      } catch (err) {
        console.error("Error loading face-api models:", err);
        if (isMounted) setModelsLoadingError("Failed to load neural network weights. Please refresh.");
      }
    };
    loadModels();
    return () => { isMounted = false; };
  }, []);

  // Hydrate DB state
  const refreshKioskData = () => {
    setEmployees(mockDb.getEmployees());
    setLogs(mockDb.getLogs());
  };

  useEffect(() => {
    refreshKioskData();
    
    // Dynamic Clock
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Web Audio Synthesizer
  const initAudio = () => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || window.webkitAudioContext)();
    }
  };

  const playSound = (type) => {
    try {
      initAudio();
      const ctx = audioContextRef.current;
      if (!ctx) return;
      
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      
      const now = ctx.currentTime;
      
      if (type === 'click') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1200, now);
        gain.gain.setValueAtTime(0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        osc.start(now);
        osc.stop(now + 0.05);
      } else if (type === 'scan') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(800, now);
        osc.frequency.exponentialRampToValueAtTime(1500, now + 0.2);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.2);
      } else if (type === 'success') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, now); // C5
        osc.frequency.setValueAtTime(783.99, now + 0.12); // G5
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
        osc.start(now);
        osc.stop(now + 0.35);
      } else if (type === 'error') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(120, now);
        osc.frequency.linearRampToValueAtTime(80, now + 0.4);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
        osc.start(now);
        osc.stop(now + 0.4);
      }
    } catch (e) {
      console.warn("Audio Context blocked or not supported:", e);
    }
  };

  // Speech synthesis
  const speakText = (text) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.0;
      utterance.pitch = 1.1;
      window.speechSynthesis.speak(utterance);
    }
  };

  // Start Webcam
  const startCamera = async () => {
    // 1. Verify Browser Compatibility
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert("Camera API not supported");
      setCameraStatusText("Camera API not supported");
      return;
    }

    try {
      setCameraStatusText("Starting video stream...");
      
      // Stop any existing tracks/streams to prevent multiple running simultaneously
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });

      if (!isMountedRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }

      streamRef.current = stream;
      setIsStreamActive(true);
      setIsCameraActive(true);
      setCameraPermission('Granted');
      setScannerState('idle');
      setScannerMsg('POSITION FACE IN FRONT OF CAMERA');
      setErrorDetails('');

      if (videoRef.current) {
        if (videoRef.current.srcObject !== stream) {
          videoRef.current.srcObject = stream;
        }
        videoRef.current.play().catch(e => {
          if (e.name !== 'AbortError') {
            console.warn("Camera play error in startCamera:", e);
          }
        });
      }
    } catch (err) {
      console.error("Camera error:", err);
      setIsStreamActive(false);
      setIsCameraActive(false);
      setScannerState('error');
      setScannerMsg('WEBCAM BLOCKED');
      
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setCameraPermission('Denied');
        setCameraStatusText("Camera permission denied");
        setErrorDetails('Camera access denied. Please grant permissions to proceed.');
      } else {
        setCameraStatusText("Camera error");
        setErrorDetails(err.message || 'Camera access failed.');
      }
    }
  };

  // Stop Webcam
  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsStreamActive(false);
    setIsCameraActive(false);
    setCameraStatusText("Waiting for camera...");
  };

  useEffect(() => {
    isMountedRef.current = true;
    if (modelsLoaded) {
      startCamera();
    }
    return () => {
      isMountedRef.current = false;
      stopCamera();
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [modelsLoaded]);



  // Synchronize employee ref
  const getNormalizedId = (raw) => {
    const trimmed = raw.trim().toUpperCase();
    if (!trimmed) return '';
    if (/^\d+$/.test(trimmed)) {
      return `EMP${String(parseInt(trimmed, 10)).padStart(3, '0')}`;
    }
    if (trimmed.startsWith('EMP')) {
      const suffix = trimmed.replace('EMP', '');
      if (/^\d+$/.test(suffix)) {
        return `EMP${String(parseInt(suffix, 10)).padStart(3, '0')}`;
      }
    }
    return trimmed;
  };

  const getMatchedEmployee = () => {
    const normalized = getNormalizedId(enteredId);
    if (!normalized) return null;
    return employees.find(e => e.id === normalized);
  };

  const matchedEmp = getMatchedEmployee();

  useEffect(() => {
    targetEmployeeRef.current = matchedEmp;
  }, [matchedEmp]);

  // Helper metrics calculations
  const getDistance = (p1, p2) => {
    return Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2));
  };

  const calculateEAR = (eyePoints) => {
    const dVert1 = getDistance(eyePoints[1], eyePoints[5]);
    const dVert2 = getDistance(eyePoints[2], eyePoints[4]);
    const dHoriz = getDistance(eyePoints[0], eyePoints[3]);
    return (dVert1 + dVert2) / (2.0 * dHoriz);
  };

  const getLandmarksAverage = (points) => {
    let sumX = 0;
    let sumY = 0;
    points.forEach(p => {
      sumX += p.x;
      sumY += p.y;
    });
    return { x: sumX / points.length, y: sumY / points.length };
  };  // Background face-api detector loop
  useEffect(() => {
    let active = true;
    let detectTimeout;

    const detect = async () => {
      if (!active) return;
      
      // Ensure face detection does not start until models are loaded, stream is active, and video readyState is 4
      if (!modelsLoaded || !isCameraActive || !videoRef.current || videoRef.current.readyState !== 4) {
        if (active) detectTimeout = setTimeout(detect, 100);
        return;
      }

      try {
          // Use options with inputSize: 416 and scoreThreshold: 0.5 per requirement 2
          const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.5 });
          
          // Detect all faces in frame. Generate descriptors only when scanning to optimize CPU.
          let detections;
          if (scannerState === 'scanning') {
            detections = await faceapi.detectAllFaces(videoRef.current, options)
              .withFaceLandmarks()
              .withFaceDescriptors();
          } else {
            detections = await faceapi.detectAllFaces(videoRef.current, options)
              .withFaceLandmarks();
          }
          
          if (active) {
            allDetectionsRef.current = detections;
            if (detections.length === 0) {
              latestDetectionRef.current = null;
            } else {
              latestDetectionRef.current = detections[0];
            }
          }
        } catch (e) {
          console.warn("Detection thread error:", e);
        }

      if (active) {
        detectTimeout = setTimeout(detect, 80); // ~12 FPS
      }
    };

    if (isCameraActive && modelsLoaded) {
      detect();
    }

    return () => {
      active = false;
      clearTimeout(detectTimeout);
    };
  }, [isCameraActive, modelsLoaded, scannerState]);
  const cosineSimilarity = (vecA, vecB) => {
    let dotProduct = 0.0;
    let normA = 0.0;
    let normB = 0.0;
    for (let i = 0; i < vecA.length; i++) {
      dotProduct += vecA[i] * vecB[i];
      normA += vecA[i] * vecA[i];
      normB += vecB[i] * vecB[i];
    }
    if (normA === 0 || normB === 0) return 0;
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  };

  const verifyFace = async () => {
    if (!videoRef.current) return;
    if (videoRef.current.readyState !== 4) return;
    if (!isCameraActive || !modelsLoaded || scannerState !== 'scanning') return;
    
    try {
      const detections = allDetectionsRef.current;
      const detection = latestDetectionRef.current;
      
      // 1. One face only check
      if (detections.length === 0) {
        setFaceDetected(false);
        setDescriptorGenerated(false);
        consecutiveMatchesRef.current = { employeeId: null, count: 0 };
        faceBorderColorRef.current = 'rgba(20, 184, 166, 0.4)';
        setScannerMsg('POSITION FACE IN FRONT OF CAMERA');
        return;
      }
      if (detections.length > 1) {
        setFaceDetected(true);
        setDescriptorGenerated(false);
        consecutiveMatchesRef.current = { employeeId: null, count: 0 };
        faceBorderColorRef.current = '#ef4444'; // Red
        setScannerMsg('Multiple faces detected');
        return;
      }
      
      setFaceDetected(true);
      
      if (!detection || !detection.descriptor) {
        setDescriptorGenerated(false);
        consecutiveMatchesRef.current = { employeeId: null, count: 0 };
        faceBorderColorRef.current = '#ef4444'; // Red
        setScannerMsg('Face not clear');
        return;
      }
      
      setDescriptorGenerated(true);

      const box = detection.detection.box;
      const landmarks = detection.landmarks;
      const videoWidth = videoRef.current.videoWidth || 640;
      const videoHeight = videoRef.current.videoHeight || 480;

      // 2. Size check (occupies 25%-60% of frame width)
      const faceWidthPct = box.width / videoWidth;
      if (faceWidthPct < 0.25) {
        consecutiveMatchesRef.current = { employeeId: null, count: 0 };
        faceBorderColorRef.current = 'rgba(20, 184, 166, 0.4)';
        setScannerMsg('Move closer');
        return;
      }
      if (faceWidthPct > 0.60) {
        consecutiveMatchesRef.current = { employeeId: null, count: 0 };
        faceBorderColorRef.current = 'rgba(20, 184, 166, 0.4)';
        setScannerMsg('Move farther');
        return;
      }

      // 3. Centered check
      const faceCenterX = box.x + box.width / 2;
      const faceCenterY = box.y + box.height / 2;
      const distFromCenterX = Math.abs(faceCenterX - videoWidth / 2) / videoWidth;
      const distFromCenterY = Math.abs(faceCenterY - videoHeight / 2) / videoHeight;
      if (distFromCenterX > 0.15 || distFromCenterY > 0.15) {
        consecutiveMatchesRef.current = { employeeId: null, count: 0 };
        faceBorderColorRef.current = 'rgba(20, 184, 166, 0.4)';
        setScannerMsg('Center your face');
        return;
      }

      // 4. Lighting check
      if (liveBrightness < 45) {
        consecutiveMatchesRef.current = { employeeId: null, count: 0 };
        faceBorderColorRef.current = 'rgba(20, 184, 166, 0.4)';
        setScannerMsg('Improve lighting');
        return;
      }

      // 5. Blurry / hidden / score check
      if (detection.detection.score < 0.65) {
        consecutiveMatchesRef.current = { employeeId: null, count: 0 };
        faceBorderColorRef.current = '#ef4444';
        setScannerMsg('Face not clear');
        return;
      }

      // 6. Eyes visible & extreme rotation check
      const leftEye = getLandmarksAverage(landmarks.getLeftEye());
      const rightEye = getLandmarksAverage(landmarks.getRightEye());
      const noseTip = landmarks.getNose()[3];
      const bridgeTop = landmarks.getNose()[0];
      const chin = landmarks.getJawOutline()[8];

      const dL = Math.abs(noseTip.x - leftEye.x);
      const dR = Math.abs(rightEye.x - noseTip.x);
      const yawRatio = dL / dR;

      const dUpper = noseTip.y - bridgeTop.y;
      const dLower = chin.y - noseTip.y;
      const pitchRatio = dUpper / dLower;

      const tilt = Math.abs(rightEye.y - leftEye.y) / Math.abs(rightEye.x - leftEye.x);

      // Check for eyes visible (EAR check)
      const earAvg = (calculateEAR(landmarks.getLeftEye()) + calculateEAR(landmarks.getRightEye())) / 2.0;
      if (earAvg < 0.12) {
        consecutiveMatchesRef.current = { employeeId: null, count: 0 };
        faceBorderColorRef.current = '#ef4444';
        setScannerMsg('Face not clear'); // Eyes closed/hidden
        return;
      }

      // Rotation check
      if (yawRatio < 0.70 || yawRatio > 1.45 || pitchRatio < 0.38 || pitchRatio > 0.82 || tilt > 0.12) {
        consecutiveMatchesRef.current = { employeeId: null, count: 0 };
        faceBorderColorRef.current = 'rgba(20, 184, 166, 0.4)';
        setScannerMsg('Center your face');
        return;
      }

      // ALL position, lighting, and quality checks passed! Let's perform matching!
      const enrolledEmployees = mockDb.getEmployees().filter(e => e.faceEnrolled && e.faceData);
      if (enrolledEmployees.length === 0) {
        setScannerMsg('NO RECORDS ENROLLED');
        faceBorderColorRef.current = '#ef4444';
        return;
      }

      // Construct labeled descriptors
      const labeledDescriptors = enrolledEmployees.map(emp => {
        return new faceapi.LabeledFaceDescriptors(emp.id, [new Float32Array(emp.faceData)]);
      });

      // Match using FaceMatcher with strict threshold 0.45 per requirement 4
      const faceMatcher = new faceapi.FaceMatcher(labeledDescriptors, 0.45);
      const bestMatch = faceMatcher.findBestMatch(detection.descriptor);

      if (bestMatch.label !== 'unknown') {
        const matchedEmp = enrolledEmployees.find(e => e.id === bestMatch.label);
        
        if (matchedEmp) {
          // Double-check using Cosine Similarity with threshold 0.45 per requirement 10
          const similarity = cosineSimilarity(detection.descriptor, matchedEmp.faceData);
          console.log(`[Verify Interval] Candidate: ${matchedEmp.name}. FaceMatcher dist: ${bestMatch.distance.toFixed(4)}. Cosine similarity: ${similarity.toFixed(4)}.`);
          
          if (similarity >= 0.45) {
            // Match success!
            setMatchConfidence(`${Math.round(similarity * 100)}%`);
            faceBorderColorRef.current = '#10b981'; // Green for recognized

            // Update consecutive matches
            const currentMatch = consecutiveMatchesRef.current;
            if (currentMatch.employeeId === matchedEmp.id) {
              currentMatch.count += 1;
            } else {
              consecutiveMatchesRef.current = { employeeId: matchedEmp.id, count: 1 };
            }

            setScannerMsg(`RECOGNIZED: ${matchedEmp.name.toUpperCase()} (${consecutiveMatchesRef.current.count}/3)`);

            if (consecutiveMatchesRef.current.count >= 3) {
              // 3 consecutive matches reached! Commit attendance!
              consecutiveMatchesRef.current = { employeeId: null, count: 0 };
              
              // Trigger db call
              const response = mockDb.clockInOut(matchedEmp.id, Array.from(detection.descriptor));
              if (response.success) {
                playSound('success');
                setScannerState('success');
                setScannerMsg('ACCESS GRANTED');
                setFeedbackLog(response);
                setIdentifiedEmployee(matchedEmp);
                speakText(response.message);
                refreshKioskData();
              } else {
                playSound('error');
                setScannerState('error');
                setScannerMsg('CLOCK ERROR');
                setErrorDetails(response.message);
              }
              
              // Timeout to return to idle
              setTimeout(() => {
                setScannerState('idle');
                setScannerMsg('POSITION FACE IN FRONT OF CAMERA');
                setMatchConfidence('N/A');
                faceBorderColorRef.current = 'rgba(20, 184, 166, 0.4)';
              }, 5000);
            }
            return;
          }
        }
      }

      // If we reach here, matching failed or similarity was < 0.45
      consecutiveMatchesRef.current = { employeeId: null, count: 0 };
      faceBorderColorRef.current = '#ef4444'; // Red for unknown
      setMatchConfidence('0%');
      setScannerMsg('UNKNOWN FACE');
      
    } catch (e) {
      console.warn("verifyFace error:", e);
    }
  };

  // High performance Canvas HUD renderer (runs at 60 FPS)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let width = canvas.width = canvas.offsetWidth;
    let height = canvas.height = canvas.offsetHeight;
    
    let frame = 0;
    const offscreenCanvas = document.createElement('canvas');
    offscreenCanvas.width = 80;
    offscreenCanvas.height = 60;
    const offscreenCtx = offscreenCanvas.getContext('2d');

    const drawPath = (canvasCtx, points, closePath = false, mirrorWidth = null) => {
      if (!points || points.length === 0) return;
      canvasCtx.beginPath();
      points.forEach((p, idx) => {
        const x = mirrorWidth ? (mirrorWidth - p.x) : p.x;
        if (idx === 0) {
          canvasCtx.moveTo(x, p.y);
        } else {
          canvasCtx.lineTo(x, p.y);
        }
      });
      if (closePath) {
        canvasCtx.closePath();
      }
      canvasCtx.stroke();
    };
    
    const drawHUD = () => {
      frame++;
      ctx.clearRect(0, 0, width, height);
      
      if (canvas.width !== canvas.offsetWidth) {
        width = canvas.width = canvas.offsetWidth;
        height = canvas.height = canvas.offsetHeight;
      }
      const cx = width / 2;
      const cy = height / 2;

      // Calculate FPS for Debug Panel
      const now = Date.now();
      fpsFramesRef.current++;
      if (now - fpsLastTimeRef.current >= 1000) {
        const fps = Math.round((fpsFramesRef.current * 1000) / (now - fpsLastTimeRef.current));
        setCurrentFPS(fps);
        fpsFramesRef.current = 0;
        fpsLastTimeRef.current = now;
      }

      // 1. Draw subtle digital coordinate grid overlay
      ctx.strokeStyle = 'rgba(20, 184, 166, 0.04)';
      ctx.lineWidth = 1;
      const gridSize = 35;
      for (let x = 0; x < width; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Draw telemetry static data readouts in the corners
      ctx.fillStyle = 'rgba(20, 184, 166, 0.5)';
      ctx.font = '8px Orbitron';
      ctx.textAlign = 'left';
      ctx.fillText(`SYS.STATUS: ${scannerState.toUpperCase()}`, 15, 25);
      ctx.fillText(`FPS: ${currentFPS}`, 15, 37);
      
      ctx.textAlign = 'right';
      ctx.fillText(`LIGHTNESS: ${liveBrightness}%`, width - 15, 25);
      ctx.fillText(`EAR BASE: ${(baselineEARRef.current || 0.25).toFixed(3)}`, width - 15, 37);

      // Draw high-tech HUD overlays
      // 2. Calculate lighting brightness
      if (frame % 30 === 0) {
        if (isCameraActive && videoRef.current && videoRef.current.readyState === 4) {
          try {
            offscreenCtx.drawImage(videoRef.current, 0, 0, 80, 60);
            const imgData = offscreenCtx.getImageData(0, 0, 80, 60);
            const data = imgData.data;
            let sum = 0;
            for (let i = 0; i < data.length; i += 4) {
              sum += (data[i] + data[i+1] + data[i+2]) / 3;
            }
            const avg = Math.floor(sum / (80 * 60));
            const adjustedAvg = avg * (brightness / 100);
            const pct = Math.min(100, Math.max(0, Math.round((adjustedAvg / 255) * 100)));
            setLiveBrightness(pct);
          } catch (e) {
            console.warn("Could not read frame brightness", e);
          }
        } else {
          const base = 70 + Math.floor(Math.sin(frame * 0.05) * 5);
          const pct = Math.min(100, Math.max(0, Math.round(base * (brightness / 100))));
          setLiveBrightness(pct);
        }
      }

      // 3. Compute real-time validation checks for HUD (quick center warnings)
      let currentValMsg = '';
      let currentErrDetails = '';
      
      const detections = allDetectionsRef.current;
      const face = latestDetectionRef.current;

      if (!isCameraActive) {
        currentValMsg = 'WEBCAM OFFLINE';
        currentErrDetails = 'Please enable webcam access to authenticate.';
      } else if (!modelsLoaded) {
        currentValMsg = 'LOADING NEURAL MODELS...';
      } else if (detections.length > 1) {
        currentValMsg = 'Multiple faces detected';
        currentErrDetails = 'Ensure only one person is in front of the camera.';
      } else if (!face) {
        currentValMsg = 'POSITION FACE IN FRONT OF CAMERA';
        currentErrDetails = 'Align your face inside the circle template.';
      } else {
        const box = face.detection.box;
        const landmarks = face.landmarks;
        const videoWidth = videoRef.current ? videoRef.current.videoWidth : 640;
        const videoHeight = videoRef.current ? videoRef.current.videoHeight : 480;

        // Size check (distance from camera) relative to raw video stream width
        const faceWidthPct = box.width / videoWidth;
        if (faceWidthPct < 0.25) {
          currentValMsg = 'Move closer';
        } else if (faceWidthPct > 0.60) {
          currentValMsg = 'Move farther';
        } else {
          // Centered check relative to raw video stream dimensions
          const faceCenterX = box.x + box.width / 2;
          const faceCenterY = box.y + box.height / 2;
          const distFromCenterX = Math.abs(faceCenterX - videoWidth / 2) / videoWidth;
          const distFromCenterY = Math.abs(faceCenterY - videoHeight / 2) / videoHeight;
          if (distFromCenterX > 0.15 || distFromCenterY > 0.15) {
            currentValMsg = 'Center your face';
            currentErrDetails = 'Place your face in the center of the ring.';
          } else {
            // Symmetry check (Look straight)
            const leftEye = getLandmarksAverage(landmarks.getLeftEye());
            const rightEye = getLandmarksAverage(landmarks.getRightEye());
            const noseTip = landmarks.getNose()[3];
            const bridgeTop = landmarks.getNose()[0];
            const chin = landmarks.getJawOutline()[8];

            const dL = Math.abs(noseTip.x - leftEye.x);
            const dR = Math.abs(rightEye.x - noseTip.x);
            const yawRatio = dL / dR;

            const dUpper = noseTip.y - bridgeTop.y;
            const dLower = chin.y - noseTip.y;
            const pitchRatio = dUpper / dLower;

            const tilt = Math.abs(rightEye.y - leftEye.y) / Math.abs(rightEye.x - leftEye.x);

            if (yawRatio < 0.70 || yawRatio > 1.45 || pitchRatio < 0.38 || pitchRatio > 0.82 || tilt > 0.12) {
              currentValMsg = 'Center your face';
              currentErrDetails = 'Face directly forward. Avoid tilting or turning head.';
            } else if (liveBrightness < 45) {
              currentValMsg = 'Improve lighting';
              currentErrDetails = 'Move to a brighter spot or increase light.';
            } else if (face.detection.score < 0.65) {
              currentValMsg = 'Face not clear';
              currentErrDetails = 'Position face clearly without obstruction.';
            }
          }
        }
      }

      setValidationMsg(currentValMsg);
      
      // Update sidebar state machine variables during scanning
      if (scannerState === 'scanning') {
        if (currentValMsg !== '') {
          // Alignment Error warning to display
          setScannerMsg(currentValMsg.toUpperCase());
          setErrorDetails(currentErrDetails || currentValMsg);
        }
      }

      // Draw Circular Face Guide Ring
      let guideColor = '#14b8a6'; // Default teal
      if (scannerState === 'success') {
        guideColor = '#10b981'; // Green
      } else if (scannerState === 'error') {
        guideColor = '#ef4444'; // Red
      } else if (scannerState === 'scanning') {
        if (currentValMsg !== '') {
          guideColor = '#ef4444'; // Warning Red
        } else {
          guideColor = '#0ea5e9'; // Aligned blue
        }
      }

      // Outer rotating tech dashed ring
      ctx.beginPath();
      ctx.setLineDash([6, 12]);
      ctx.lineDashOffset = -frame * 0.6;
      ctx.arc(cx, cy, 122, 0, Math.PI * 2);
      ctx.strokeStyle = guideColor + '44';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]); // Reset

      // Main Guide Ring
      ctx.beginPath();
      ctx.arc(cx, cy, 110, 0, Math.PI * 2);
      ctx.strokeStyle = guideColor;
      ctx.lineWidth = scannerState === 'success' || scannerState === 'error' ? 3.5 : 2;
      ctx.stroke();

      // Crosshair tick markings
      ctx.strokeStyle = guideColor + '66';
      ctx.lineWidth = 2;
      const ticks = [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2];
      ticks.forEach(angle => {
        const startX = cx + Math.cos(angle) * 102;
        const startY = cy + Math.sin(angle) * 102;
        const endX = cx + Math.cos(angle) * 118;
        const endY = cy + Math.sin(angle) * 118;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(endX, endY);
        ctx.stroke();
      });

      // Viewfinder digital corner brackets
      ctx.strokeStyle = guideColor + '33';
      ctx.lineWidth = 1;
      const gap = 12;
      const bLen = 16;
      // TL
      ctx.beginPath(); ctx.moveTo(gap, gap + bLen); ctx.lineTo(gap, gap); ctx.lineTo(gap + bLen, gap); ctx.stroke();
      // TR
      ctx.beginPath(); ctx.moveTo(width - gap, gap + bLen); ctx.lineTo(width - gap, gap); ctx.lineTo(width - gap - bLen, gap); ctx.stroke();
      // BL
      ctx.beginPath(); ctx.moveTo(gap, height - gap - bLen); ctx.lineTo(gap, height - gap); ctx.lineTo(gap + bLen, height - gap); ctx.stroke();
      // BR
      ctx.beginPath(); ctx.moveTo(width - gap, height - gap - bLen); ctx.lineTo(width - gap, height - gap); ctx.lineTo(width - gap - bLen, height - gap); ctx.stroke();

      // Render sweep laser line on scanning
      if (scannerState === 'scanning') {
        const sweepY = cy - 110 + ((Math.sin(frame * 0.04) + 1) / 2) * 220;
        
        ctx.beginPath();
        const grad = ctx.createLinearGradient(cx - 100, sweepY, cx + 100, sweepY);
        grad.addColorStop(0, 'rgba(20, 184, 166, 0)');
        grad.addColorStop(0.5, guideColor);
        grad.addColorStop(1, 'rgba(20, 184, 166, 0)');
        
        ctx.moveTo(cx - 105, sweepY);
        ctx.lineTo(cx + 105, sweepY);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // Draw Face Boundaries & Landmarks
      if (face && isCameraActive) {
        const displaySize = { width, height };
        const resizedDetections = faceapi.resizeResults([face], displaySize);
        const resizedFace = resizedDetections[0];
        const box = resizedFace.detection.box;

        // Mirror coordinates for drawing because the camera video is mirrored using scaleX(-1)
        const mirroredBoxX = width - (box.x + box.width);
        
        // Draw corner brackets around face box using red/green/teal border color (Requirement 11)
        drawCornerBrackets(ctx, mirroredBoxX, box.y, box.width, box.height, faceBorderColorRef.current || (guideColor + '99'));

        if (scannerState !== 'scanning') {
          // Draw Translucent Face Mesh Contours (futuristic diagnostic mesh overlay)
          ctx.strokeStyle = guideColor + '22'; // subtle translucent line
          ctx.lineWidth = 1;
          const lm = resizedFace.landmarks;
          drawPath(ctx, lm.getJawOutline(), false, width);
          drawPath(ctx, lm.getLeftEyeBrow(), false, width);
          drawPath(ctx, lm.getRightEyeBrow(), false, width);
          drawPath(ctx, lm.getNose(), false, width);
          drawPath(ctx, lm.getLeftEye(), true, width);
          drawPath(ctx, lm.getRightEye(), true, width);
          drawPath(ctx, lm.getMouth(), true, width);

          // Draw landmarks dots on top of the mesh
          const landmarkPoints = resizedFace.landmarks.positions;
          ctx.fillStyle = guideColor + 'dd';
          
          landmarkPoints.forEach(pt => {
            const mX = width - pt.x;
            ctx.beginPath();
            ctx.arc(mX, pt.y, 2, 0, Math.PI * 2);
            ctx.fill();
          });
        }

        // Compute yaw/pitch ratios for telemetry display
        const leftEyePt = getLandmarksAverage(resizedFace.landmarks.getLeftEye());
        const rightEyePt = getLandmarksAverage(resizedFace.landmarks.getRightEye());
        const noseTipPt = resizedFace.landmarks.getNose()[3];
        const bridgeTopPt = resizedFace.landmarks.getNose()[0];
        const chinPt = resizedFace.landmarks.getJawOutline()[8];
        const dL = Math.abs(noseTipPt.x - leftEyePt.x);
        const dR = Math.abs(rightEyePt.x - noseTipPt.x);
        const yawVal = dL / dR;
        const dUpper = noseTipPt.y - bridgeTopPt.y;
        const dLower = chinPt.y - noseTipPt.y;
        const pitchVal = dUpper / dLower;

        // Draw confidence rating / Match percentage overlay (Requirement 11)
        ctx.fillStyle = faceBorderColorRef.current || guideColor;
        ctx.font = 'bold 10px Inter';
        ctx.textAlign = 'left';
        ctx.fillText(`MATCH: ${matchConfidence}`, mirroredBoxX, box.y - 8);

        // Draw location & orientation telemetry text near bottom-right
        ctx.fillStyle = guideColor + '99';
        ctx.font = '8px Inter';
        ctx.textAlign = 'right';
        ctx.fillText(`LOC: [${Math.round(mirroredBoxX)}, ${Math.round(box.y)}, ${Math.round(box.width)}, ${Math.round(box.height)}]`, width - 15, height - 25);
        ctx.fillText(`YAW: ${yawVal.toFixed(2)} | PIT: ${pitchVal.toFixed(2)}`, width - 15, height - 37);
      }

      // Draw real-time validation message inside viewfinder
      if (isCameraActive) {
        const activeMsg = currentValMsg || (scannerState === 'scanning' ? scannerMsg : 'BIOMETRICS READY');
        ctx.fillStyle = currentValMsg !== '' ? '#ef4444' : '#14b8a6';
        ctx.font = '500 11px Orbitron';
        ctx.textAlign = 'center';
        
        // Background badge behind text
        const textWidth = ctx.measureText(activeMsg.toUpperCase()).width + 20;
        ctx.fillStyle = 'rgba(7, 11, 18, 0.85)';
        ctx.fillRect(cx - textWidth / 2, cy + 135, textWidth, 22);
        ctx.strokeStyle = currentValMsg !== '' ? 'rgba(239, 68, 68, 0.4)' : 'rgba(20, 184, 166, 0.4)';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx - textWidth / 2, cy + 135, textWidth, 22);

        ctx.fillStyle = currentValMsg !== '' ? '#ef4444' : '#14b8a6';
        ctx.fillText(activeMsg.toUpperCase(), cx, cy + 150);
      }

      animationRef.current = requestAnimationFrame(drawHUD);
    };

    const drawCornerBrackets = (canvasCtx, x, y, w, h, color) => {
      canvasCtx.strokeStyle = color;
      canvasCtx.lineWidth = 2;
      const len = 12;
      
      // TL
      canvasCtx.beginPath(); canvasCtx.moveTo(x + len, y); canvasCtx.lineTo(x, y); canvasCtx.lineTo(x, y + len); canvasCtx.stroke();
      // TR
      canvasCtx.beginPath(); canvasCtx.moveTo(x + w - len, y); canvasCtx.lineTo(x + w, y); canvasCtx.lineTo(x + w, y + len); canvasCtx.stroke();
      // BL
      canvasCtx.beginPath(); canvasCtx.moveTo(x, y + h - len); canvasCtx.lineTo(x, y + h); canvasCtx.lineTo(x + len, y + h); canvasCtx.stroke();
      // BR
      canvasCtx.beginPath(); canvasCtx.moveTo(x + w - len, y + h); canvasCtx.lineTo(x + w, y + h); canvasCtx.lineTo(x + w, y + h - len); canvasCtx.stroke();
    };

    drawHUD();
    return () => cancelAnimationFrame(animationRef.current);
  }, [scannerState, isCameraActive, brightness, liveBrightness, modelsLoaded, verificationPhase, matchConfidence]);

  // Handle Scan Verification Trigger (1:N Identification Scan)
  const triggerScan = () => {
    if (scannerState === 'scanning' || !modelsLoaded) return;

    playSound('scan');
    setScannerState('scanning');
    setScannerMsg('LOCKING FACE GEOMETRY...');
    setErrorDetails('');
    setFeedbackLog(null);
    setIdentifiedEmployee(null);
    setMatchConfidence('N/A');

    // Initialize tracking variables
    stableStartRef.current = null;
    blinkVerifiedRef.current = false;
    blinkCountRef.current = 0;
    descriptorFramesRef.current = [];
    blinkStateRef.current = 'open';
    baselineEARRef.current = 0.26; // Reset baseline for calibration
    consecutiveMatchesRef.current = { employeeId: null, count: 0 };
    faceBorderColorRef.current = 'rgba(20, 184, 166, 0.4)';
    
    verificationPhaseRef.current = 'stabilizing';
    setVerificationPhase('stabilizing');
  };

  // Continuous verification matching interval (runs every 300ms) - Requirement 6
  useEffect(() => {
    let intervalId = null;
    
    if (isCameraActive && modelsLoaded && scannerState === 'scanning') {
      console.log("[Interval] Starting 300ms face verification loop");
      intervalId = setInterval(() => {
        verifyFace();
      }, 300);
    } else {
      consecutiveMatchesRef.current = { employeeId: null, count: 0 };
      faceBorderColorRef.current = 'rgba(20, 184, 166, 0.4)';
    }
    
    return () => {
      if (intervalId) {
        console.log("[Interval] Clearing 300ms face verification loop");
        clearInterval(intervalId);
      }
    };
  }, [isCameraActive, modelsLoaded, scannerState]);

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e) => {
      const active = document.activeElement;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        triggerScan();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setEnteredId('');
        setErrorDetails('');
      } else if (/^[0-9]$/.test(e.key)) {
        setEnteredId(prev => prev + e.key);
      } else if (e.key === 'Backspace') {
        setEnteredId(prev => prev.slice(0, -1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enteredId, scannerState, employees, modelsLoaded]);

  // Today attendance status
  const getEmployeeTodayStatus = (empId) => {
    const todayStr = new Date().toISOString().split("T")[0];
    const empLog = logs.find(l => l.employeeId === empId && l.date === todayStr);
    
    if (!empLog || empLog.checkIn === null) {
      return { text: 'Not Present', color: 'var(--status-warning)', badgeClass: 'badge-warning' };
    }
    if (empLog.checkOut === null) {
      return { text: 'Active In', color: 'var(--status-success)', badgeClass: 'badge-success' };
    }
    return { text: 'Checked Out', color: 'var(--secondary)', badgeClass: 'badge-info' };
  };

  const filteredEmployees = employees.filter(emp => {
    return emp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
           emp.id.toLowerCase().includes(searchQuery.toLowerCase());
  });

  return (
    <div className="container-kiosk">
      
      {/* Top Bar */}
      <div className="kiosk-header">
        <div className="kiosk-header-title">
          <h1>
            WHITE HAT <span style={{ color: 'var(--primary)' }}>FACEID KIOSK</span>
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>BIOMETRIC PORTAL • AP PHARMACY RETAILS</p>
        </div>
        
        {/* Clock Dashboard */}
        <div className="kiosk-header-controls">
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '1.4rem', fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--primary)', textShadow: '0 0 10px rgba(20, 184, 166, 0.4)' }}>
              {time.toLocaleTimeString()}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {time.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </div>
          </div>
          
          <button 
            onClick={() => {
              if (confirm("Reset all logs for today? This allows you to re-test clocking in/out.")) {
                mockDb.clearAllLogs();
                refreshKioskData();
                playSound('success');
              }
            }} 
            className="btn btn-secondary" 
            style={{ padding: '0.5rem 1rem', fontSize: '0.8rem', border: '1px solid rgba(239, 68, 68, 0.4)', color: 'var(--status-danger)' }}
          >
            Reset Logs
          </button>

          <button onClick={onViewDashboard} className="btn btn-secondary" style={{ padding: '0.5rem 1rem', fontSize: '0.8rem' }}>
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" style={{ marginRight: '4px' }}>
              <rect x="3" y="3" width="7" height="9" rx="1"></rect>
              <rect x="14" y="3" width="7" height="5" rx="1"></rect>
              <rect x="14" y="12" width="7" height="9" rx="1"></rect>
              <rect x="3" y="16" width="7" height="5" rx="1"></rect>
            </svg>
            Admin Dashboard
          </button>
        </div>
      </div>

      <div className="kiosk-grid">
        
        {/* Left Column - Roster Directory */}
        <div className="glass-panel kiosk-column-roster">
          <div style={{ marginBottom: '1.5rem', borderBottom: '1px solid rgba(148,163,184,0.18)', paddingBottom: '0.75rem' }}>
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Active Staff Roster
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '0.2rem' }}>
              Automatic FaceID Active • No profile selection required.
            </p>
          </div>

          <div style={{ marginBottom: '1rem' }}>
            <input 
              type="text" 
              placeholder="Search name or code..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="form-input" 
              style={{ fontSize: '0.85rem', padding: '0.6rem 0.85rem', width: '100%', background: '#ffffff', color: '#0f172a' }}
            />
          </div>

          <div style={{ flexGrow: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingRight: '2px' }}>
            {filteredEmployees.map(emp => {
              const todayStatus = getEmployeeTodayStatus(emp.id);
              const isSelected = (identifiedEmployee && identifiedEmployee.id === emp.id) || (matchedEmp && matchedEmp.id === emp.id);
              
              return (
                <div 
                  key={emp.id} 
                  onClick={() => {
                    playSound('click');
                    setEnteredId(emp.id);
                    setErrorDetails('');
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.75rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: isSelected ? 'rgba(20, 184, 166, 0.08)' : 'rgba(255, 255, 255, 0.01)',
                    border: isSelected ? '1px solid var(--primary)' : '1px solid rgba(148,163,184,0.16)',
                    cursor: 'pointer',
                    transition: 'all var(--transition-fast)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <img src={emp.avatar} alt="avatar" style={{ width: '32px', height: '32px', borderRadius: '50%', background: '#f1f5f9' }} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{emp.name}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{emp.id} • {emp.role}</div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    {!emp.faceEnrolled && (
                      <span style={{ fontSize: '0.65rem', color: 'var(--status-danger)', border: '1px solid rgba(239, 68, 68, 0.3)', padding: '0.1rem 0.3rem', borderRadius: '4px', background: 'rgba(239, 68, 68, 0.05)' }}>
                        No Face enrolled
                      </span>
                    )}
                    <span className={`badge ${todayStatus.badgeClass}`} style={{ fontSize: '0.65rem', padding: '0.15rem 0.45rem' }}>
                      {todayStatus.text}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column - Biometric Viewport */}
        <div className="glass-panel kiosk-column-viewport">
          
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '0.5rem', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>BRANCH SETUP: GUDIVADA</span>
            <span style={{ fontSize: '0.7rem', color: 'var(--primary)', fontFamily: 'var(--font-mono)' }}>LIVE CAMERA FEED</span>
          </div>

          {/* Viewfinder viewport container */}
          <div 
            className={`kiosk-panel ${scannerState === 'success' ? 'pulse-glow-success' : (scannerState === 'error' ? 'pulse-glow-danger' : 'pulse-glow')}`} 
            style={{ width: '100%', aspectRatio: videoAspectRatio, position: 'relative', overflow: 'hidden', transition: 'aspect-ratio 0.3s ease' }}
          >
            {/* HUD Overlay Canvas */}
            <canvas ref={canvasRef} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', zIndex: 6, pointerEvents: 'none' }} />
            
            {scannerState === 'scanning' && <div className="laser-line"></div>}

            {/* Neural Net Loading Indicator (Requirement 11 - Spinner) */}
            {!modelsLoaded ? (
              <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', background: 'rgba(248,250,252,0.95)', zIndex: 10 }}>
                <div style={{ 
                  width: '36px', 
                  height: '36px', 
                  border: '3px solid rgba(20, 184, 166, 0.1)', 
                  borderTop: '3px solid var(--primary)', 
                  borderRadius: '50%',
                  animation: 'spin 1s linear infinite'
                }} />
                <style>{`
                  @keyframes spin {
                    0% { transform: rotate(0deg); }
                    100% { transform: rotate(360deg); }
                  }
                `}</style>
                <p style={{ color: 'var(--text-main)', fontSize: '0.75rem', fontFamily: 'var(--font-mono)', letterSpacing: '1px', marginTop: '0.5rem' }}>
                  [INITIALIZING NEURAL NETWORK...]
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.65rem' }}>
                  {modelsLoadingError || 'Loading face-api.js weights...'}
                </p>
              </div>
            ) : null}

            {isCameraActive ? (
              <video 
                ref={setKioskVideoRef} 
                autoPlay 
                playsInline 
                muted 
                onLoadedMetadata={(e) => {
                  const video = e.target;
                  if (video.videoWidth && video.videoHeight) {
                    setVideoAspectRatio(`${video.videoWidth}/${video.videoHeight}`);
                    setCameraVideoWidth(video.videoWidth);
                    setCameraVideoHeight(video.videoHeight);
                    setCameraStatusText("Video stream active");
                  }
                }}
                style={{ 
                  width: '100%', 
                  height: '100%', 
                  objectFit: 'cover', 
                  transform: 'scaleX(-1)',
                  filter: `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`
                }} 
              />
            ) : (
              <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', background: 'rgba(248,250,252,0.95)' }}>
                <svg width="48" height="48" fill="none" stroke="var(--primary)" strokeWidth="1.5" viewBox="0 0 24 24" className="animate-pulse">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.182 15.182a4.5 4.5 0 0 1-6.364 0M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9.75 9.75c0 .414-.168.75-.375.75S9 10.164 9 9.75 9.168 9 9.375 9s.375.336.375.75Zm-.375 0h.008v.015h-.008V9.75Zm5.625 0c0 .414-.168.75-.375.75s-.375-.336-.375-.75.168-.75.375-.75.375.336.375.75Zm-.375 0h.008v.015h-.008V9.75Z" />
                </svg>
                <p style={{ color: 'var(--text-main)', fontSize: '0.75rem', fontFamily: 'var(--font-mono)', letterSpacing: '1.5px', textTransform: 'uppercase' }}>
                  [{cameraStatusText}]
                </p>
                {cameraStatusText === "Camera permission denied" && (
                  <p style={{ color: 'var(--status-danger)', fontSize: '0.65rem', padding: '0 2rem', textAlign: 'center', fontFamily: 'var(--font-mono)' }}>
                    ▲ CAMERA PERMISSION DENIED. PLEASE ENABLE CAMERA IN YOUR BROWSER.
                  </p>
                )}
              </div>
            )}
            
            {/* Viewfinder status text overlay */}
            <div style={{ 
              position: 'absolute', 
              top: '15px', 
              left: '50%', 
              transform: 'translateX(-50%)', 
              background: 'rgba(7, 11, 18, 0.85)', 
              border: '1px solid var(--primary)', 
              color: 'var(--text-main)', 
              padding: '0.4rem 1rem', 
              borderRadius: '20px', 
              fontSize: '0.7rem', 
              fontWeight: '600', 
              fontFamily: 'var(--font-mono)', 
              zIndex: 8,
              boxShadow: '0 0 10px rgba(20, 184, 166, 0.2)'
            }}>
              STATUS: {faceDetected ? "Face detected" : cameraStatusText}
            </div>
            
            <div style={{ position: 'absolute', top: '10px', left: '10px', fontSize: '0.6rem', color: 'rgba(20,184,166,0.6)' }}>FPS: 60 • LNK: SECURE</div>
            <div style={{ position: 'absolute', bottom: '15px', left: '15px', color: 'var(--primary)', fontSize: '0.75rem', letterSpacing: '0.5px' }}>
              {scannerMsg}
            </div>

            {/* Light indicator */}
            <div style={{ position: 'absolute', top: '10px', right: '10px', background: 'rgba(0,0,0,0.6)', padding: '0.2rem 0.4rem', borderRadius: '4px', fontSize: '0.65rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <span style={{ 
                width: '6px', 
                height: '6px', 
                borderRadius: '50%', 
                backgroundColor: liveBrightness < 45 ? 'var(--status-warning)' : 'var(--status-success)' 
              }}></span>
              Light: {liveBrightness}%
            </div>
          </div>

          {/* Warning Diagnostic Box */}
          {errorDetails && (
            <div style={{ fontSize: '0.725rem', color: 'var(--status-danger)', padding: '0.5rem', border: '1px dashed rgba(239, 68, 68, 0.3)', borderRadius: '6px', background: 'rgba(239, 68, 68, 0.03)', marginTop: '0.2rem' }}>
              ⚠️ {errorDetails}
            </div>
          )}

          {/* Camera adjustments */}
          <div className="kiosk-adjustments" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', background: 'rgba(255, 255, 255, 0.01)', border: '1px solid rgba(255, 255, 255, 0.04)', padding: '0.75rem', borderRadius: 'var(--radius-md)', margin: '0.5rem 0' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', color: 'var(--text-muted)', marginBottom: '0.1rem' }}>
                <span>Exposure Filter</span>
                <span style={{ color: 'var(--text-main)' }}>{brightness}%</span>
              </div>
              <input 
                type="range" 
                min="60" 
                max="140" 
                value={brightness} 
                onChange={(e) => setBrightness(Number(e.target.value))}
                className="range-slider"
                style={{ height: '4px' }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                <span>Last Scan Identified:</span>
              </div>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase' }}>
                {identifiedEmployee ? identifiedEmployee.name : "[No Face Scanned]"}
              </span>
            </div>
          </div>

          {/* Debug Panel (Requirement 8) */}
          <div style={{ 
            background: 'rgba(5, 7, 12, 0.85)', 
            border: '1px solid rgba(20, 184, 166, 0.15)', 
            borderRadius: 'var(--radius-md)', 
            padding: '0.75rem', 
            fontFamily: 'var(--font-mono)', 
            fontSize: '0.7rem',
            color: 'rgba(255, 255, 255, 0.85)',
            margin: '0.5rem 0'
          }}>
            <div style={{ color: 'var(--primary)', fontWeight: 700, borderBottom: '1px solid rgba(20, 184, 166, 0.2)', paddingBottom: '0.25rem', marginBottom: '0.5rem', display: 'flex', justifyContent: 'space-between' }}>
              <span>SYSTEM BIOMETRIC TELEMETRY</span>
              <span className="animate-pulse" style={{ color: '#10b981' }}>● ONLINE</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem 1rem' }}>
              <div>CAM PERMISSION: <span style={{ color: cameraPermission === 'Granted' ? '#10b981' : (cameraPermission === 'Denied' ? '#ef4444' : '#f59e0b'), fontWeight: 600 }}>{cameraPermission.toUpperCase()}</span></div>
              <div>STREAM ACTIVE: <span style={{ color: isStreamActive ? '#10b981' : '#ef4444', fontWeight: 600 }}>{isStreamActive ? 'TRUE' : 'FALSE'}</span></div>
              <div>VIDEO WIDTH: <span style={{ color: 'var(--primary)', fontWeight: 600 }}>{cameraVideoWidth}px</span></div>
              <div>VIDEO HEIGHT: <span style={{ color: 'var(--primary)', fontWeight: 600 }}>{cameraVideoHeight}px</span></div>
              <div>NO. OF TRACKS: <span style={{ color: 'var(--primary)', fontWeight: 600 }}>{streamRef.current ? streamRef.current.getTracks().length : 0}</span></div>
              <div>MODELS LOADED: <span style={{ color: modelsLoaded ? '#10b981' : '#ef4444', fontWeight: 600 }}>{modelsLoaded ? 'LOADED' : 'LOADING'}</span></div>
              <div>FACE DETECTED: <span style={{ color: faceDetected ? '#10b981' : '#ef4444', fontWeight: 600 }}>{faceDetected ? 'YES' : 'NO'}</span></div>
              <div>MATCH CONF: <span style={{ color: '#0ea5e9', fontWeight: 600 }}>{matchConfidence}</span></div>
              <div>CURRENT FPS: <span style={{ color: 'var(--primary)', fontWeight: 600 }}>{currentFPS} FPS</span></div>
            </div>
          </div>

          {/* SCAN Trigger Button */}
          <div>
            <button 
              onClick={triggerScan} 
              disabled={scannerState === 'scanning' || !modelsLoaded}
              className="btn btn-primary" 
              style={{ width: '100%', padding: '0.85rem', fontFamily: 'var(--font-sans)', fontSize: '1rem', letterSpacing: '1px', borderRadius: 'var(--radius-lg)' }}
            >
              {!modelsLoaded 
                ? "INITIALIZING MODELS..." 
                : scannerState === 'scanning' 
                  ? "SCANNING SIGNATURES..." 
                  : "SCAN & VERIFY FACEID"}
            </button>
          </div>

        </div>
      </div>

      {/* Success Receipt Feedback Modal */}
      {feedbackLog && (
        <div className="modal-overlay">
          <div className="glass-panel modal-content" style={{ maxWidth: '420px', textAlign: 'center', border: '1px solid var(--primary-glow)', boxShadow: '0 0 30px var(--primary-glow)' }}>
            
            <h3 style={{ fontSize: '0.9rem', color: 'var(--text-muted)', borderBottom: '1px solid rgba(148,163,184,0.18)', paddingBottom: '0.5rem', marginBottom: '1.25rem', fontFamily: 'var(--font-mono)' }}>
              BIOMETRIC FACE MATCH VERIFIED
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', justifyContent: 'center' }}>
              <div style={{ width: '80px', height: '80px', borderRadius: '50%', overflow: 'hidden', border: `3px solid ${feedbackLog.log.status === 'Late' ? 'var(--status-warning)' : 'var(--status-success)'}` }}>
                <img src={feedbackLog.employee.avatar} alt="employee avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              </div>
              
              <div>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>{feedbackLog.employee.name}</h2>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '0.2rem' }}>{feedbackLog.employee.id} • {feedbackLog.employee.role}</p>
              </div>

              <div className={`badge ${feedbackLog.log.status === 'Late' ? 'badge-warning' : 'badge-success'}`}>
                {feedbackLog.log.status.toUpperCase()}
              </div>

              <p style={{ fontSize: '0.85rem', color: 'var(--text-main)', background: '#f8fafc', padding: '0.75rem', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.16)' }}>
                {feedbackLog.message}
              </p>

              <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: '0.75rem', marginTop: '0.5rem' }}>
                <div style={{ background: '#f8fafc', padding: '0.5rem', borderRadius: '4px', textAlign: 'center' }}>
                  <div style={{ color: 'var(--text-muted)', marginBottom: '0.2rem' }}>Time Logged</div>
                  <div style={{ fontWeight: 600, color: 'var(--primary)' }}>
                    {feedbackLog.type === 'clock-in' ? feedbackLog.log.checkIn?.substring(0, 5) : feedbackLog.log.checkOut?.substring(0, 5)}
                  </div>
                </div>
                <div style={{ background: '#f8fafc', padding: '0.5rem', borderRadius: '4px', textAlign: 'center' }}>
                  <div style={{ color: 'var(--text-muted)', marginBottom: '0.2rem' }}>Scan Sequence</div>
                  <div style={{ fontWeight: 600, color: '#10b981' }}>
                    {feedbackLog.log.scanCount || 1}/4 • {feedbackLog.log.lastPunchType === 'check-in' ? 'Check In' : 'Check Out'}
                  </div>
                </div>
              </div>

              <button 
                onClick={() => setFeedbackLog(null)} 
                className="btn btn-secondary" 
                style={{ width: '100%', marginTop: '0.75rem' }}
              >
                Dismiss Receipt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Tips */}
      <div className="glass-panel" style={{ padding: '1rem', fontSize: '0.8rem', color: 'var(--text-muted)', borderLeft: '3px solid var(--primary)', marginTop: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <p>To register new face profiles, administrators can navigate to the <strong>Admin Dashboard</strong> and click <strong>Enroll Face</strong> inside the Employee Directory.</p>
        <div style={{ display: 'flex', gap: '0.3rem', fontFamily: 'var(--font-mono)', fontSize: '0.65rem' }}>
          <span style={{ padding: '0.15rem 0.35rem', background: '#e2e8f0', borderRadius: '4px', color: '#0f172a' }}>Enter = Scan</span>
        </div>
      </div>

    </div>
  );
}
