import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as faceapi from '@vladmandic/face-api';
import { mockDb } from '../db/mockDb';

export default function Dashboard({ onViewKiosk }) {
  // Navigation Tabs
  const [activeTab, setActiveTab] = useState('overview'); // overview, employees, payroll
  
  // Database State
  const [employees, setEmployees] = useState([]);
  const [logs, setLogs] = useState([]);
  const [settings, setSettings] = useState({});
  
  // Filters
  const [searchQuery, setSearchQuery] = useState('');

  // Calendar State
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [selectedCalDate, setSelectedCalDate] = useState(new Date().toISOString().split('T')[0]);

  // Calendar date helpers
  const getDaysInMonth = (year, month) => new Date(year, month + 1, 0).getDate();
  const getFirstDayOfMonth = (year, month) => new Date(year, month, 1).getDay();

  // Modals & Form State
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [showEnrollWizard, setShowEnrollWizard] = useState(false);
  const [enrollEmpId, setEnrollEmpId] = useState(null);
  const [creditModalEmployee, setCreditModalEmployee] = useState(null);
  const [creditHistoryEmployee, setCreditHistoryEmployee] = useState(null);
  const [creditAmount, setCreditAmount] = useState('');
  const [creditReason, setCreditReason] = useState('');
  const [editingCreditId, setEditingCreditId] = useState(null);
  const [editingCreditAmount, setEditingCreditAmount] = useState('');
  const [editingCreditReason, setEditingCreditReason] = useState('');
  
  // Add/Edit Form fields
  const [formName, setFormName] = useState('');
  const [formRole, setFormRole] = useState('Staff');
  const [formSalary, setFormSalary] = useState('');
  const [formHourlyRate, setFormHourlyRate] = useState('');

  // Face Enrollment Wizard States
  const [enrollStep, setEnrollStep] = useState(0); // 0: Start, 1: Center, 2: Left, 3: Right, 4: Up, 5: Down, 6: Completed
  const [enrollStatus, setEnrollStatus] = useState('idle'); // idle, scanning, success
  const wizardVideoRef = useRef(null);
  const wizardStreamRef = useRef(null);
  const wizardCanvasRef = useRef(null);
  const [wizardBrightness, setWizardBrightness] = useState(72);
  const [isEnrollCameraActive, setIsEnrollCameraActive] = useState(false);
  const [wizardCameraStatusText, setWizardCameraStatusText] = useState('Waiting for camera...');
  const [wizardError, setWizardError] = useState('');

  // Model Loading States
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [modelsLoadingError, setModelsLoadingError] = useState(null);

  // Enrollment refs
  const latestWizardDetectionRef = useRef(null);
  const capturedDescriptorsRef = useRef([]);
  const capturedWeightsRef = useRef([]);
  const wizardBlinkStateRef = useRef('open');
  const wizardBlinkClosedTimeRef = useRef(0);
  const wizardPoseFramesRef = useRef(0);
  const [wizardFeedback, setWizardFeedback] = useState('Align Face Center');
  
  // Dynamic UI and calibration states
  const [wizardAspectRatio, setWizardAspectRatio] = useState('16/9');
  const baselineEARRef = useRef(0.26);
  const isMountedRef = useRef(true);

  const setWizardVideoRef = useCallback((node) => {
    wizardVideoRef.current = node;
    if (node && wizardStreamRef.current && node.srcObject !== wizardStreamRef.current) {
      node.srcObject = wizardStreamRef.current;
    }
  }, []);

  // Load models on mount
  useEffect(() => {
    isMountedRef.current = true;
    const loadModels = async () => {
      try {
        console.log("Dashboard: Loading face-api.js models from /models...");
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
          faceapi.nets.faceLandmark68Net.loadFromUri('/models'),
          faceapi.nets.faceRecognitionNet.loadFromUri('/models')
        ]);
        console.log("Dashboard: Models loaded.");
        if (isMountedRef.current) setModelsLoaded(true);
      } catch (err) {
        console.error("Dashboard: Error loading face-api models:", err);
        if (isMountedRef.current) setModelsLoadingError("Failed to load neural network weights. Please refresh.");
      }
    };
    loadModels();
    return () => { 
      isMountedRef.current = false;
      // Stop webcam stream tracks if active to prevent locks
      if (wizardStreamRef.current) {
        console.log("Dashboard unmounting: cleaning up enrollment stream tracks");
        wizardStreamRef.current.getTracks().forEach(t => t.stop());
        wizardStreamRef.current = null;
      }
    };
  }, []);

  // Load and refresh DB state
  const refreshData = () => {
    const emps = mockDb.getEmployees();
    const lg = mockDb.getLogs();
    const sett = mockDb.getSettings();
    setEmployees(emps);
    setLogs(lg);
    setSettings(sett);
  };

  useEffect(() => {
    refreshData();
  }, []);

  // Brightness analysis loop for enrollment
  useEffect(() => {
    if (!showEnrollWizard || !wizardVideoRef.current) return;
    
    if (wizardStreamRef.current && wizardVideoRef.current.srcObject !== wizardStreamRef.current) {
      wizardVideoRef.current.srcObject = wizardStreamRef.current;
    }
    
    let animId;
    let frame = 0;
    const offscreen = document.createElement('canvas');
    offscreen.width = 80;
    offscreen.height = 60;
    const offCtx = offscreen.getContext('2d');
    
    const trackLight = () => {
      frame++;
      if (frame % 30 === 0 && wizardVideoRef.current && wizardVideoRef.current.readyState === 4) {
        try {
          offCtx.drawImage(wizardVideoRef.current, 0, 0, 80, 60);
          const data = offCtx.getImageData(0, 0, 80, 60).data;
          let sum = 0;
          for (let i = 0; i < data.length; i += 4) {
            sum += (data[i] + data[i+1] + data[i+2]) / 3;
          }
          const avg = Math.floor(sum / (80 * 60));
          setWizardBrightness(Math.min(100, Math.max(0, Math.round((avg / 255) * 100))));
        } catch (e) {
          setWizardBrightness(70 + Math.floor(Math.sin(frame * 0.05) * 5));
        }
      } else if (frame % 30 === 0) {
        setWizardBrightness(70 + Math.floor(Math.sin(frame * 0.05) * 5));
      }
      animId = requestAnimationFrame(trackLight);
    };
    
    trackLight();
    return () => cancelAnimationFrame(animId);
  }, [showEnrollWizard, wizardVideoRef.current]);

  // Enrollment Wizard HUD canvas overlay (runs at 60 FPS)
  useEffect(() => {
    if (!showEnrollWizard || !isEnrollCameraActive) return;
    const canvas = wizardCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    let active = true;
    let frame = 0;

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
    
    const drawWizardHUD = () => {
      if (!active) return;
      frame++;
      
      const width = canvas.width = canvas.offsetWidth;
      const height = canvas.height = canvas.offsetHeight;
      
      ctx.clearRect(0, 0, width, height);
      
      const cx = width / 2;
      const cy = height / 2;
      
      // 1. Draw subtle digital sci-fi coordinate grid overlay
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

      // Determine guide color based on success
      let color = '#14b8a6'; // Teal
      if (enrollStatus === 'success') {
        color = '#10b981'; // Green
      } else if (enrollStatus === 'scanning') {
        color = '#0ea5e9'; // Blue
      }
      
      // Draw telemetry static data readouts in the corners
      ctx.fillStyle = 'rgba(20, 184, 166, 0.5)';
      ctx.font = '8px Orbitron';
      ctx.textAlign = 'left';
      ctx.fillText('ENROLL MODE: MULTI-POSE', 15, 22);
      ctx.fillText(`PHASE: ${enrollStep + 1}/2`, 15, 32);
      
      ctx.textAlign = 'right';
      ctx.fillText(`LIGHT: ${wizardBrightness}%`, width - 15, 22);
      ctx.fillText(`EAR BASE: ${(baselineEARRef.current || 0.25).toFixed(3)}`, width - 15, 32);

      // Outer rotating tech dashed ring
      ctx.beginPath();
      ctx.setLineDash([5, 10]);
      ctx.lineDashOffset = -frame * 0.6;
      ctx.arc(cx, cy, 106, 0, Math.PI * 2);
      ctx.strokeStyle = color + '44';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]); // Reset

      // Main Guide Ring
      ctx.beginPath();
      ctx.arc(cx, cy, 95, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = enrollStatus === 'success' ? 3 : 1.5;
      ctx.stroke();

      // Crosshair tick markings
      ctx.strokeStyle = color + '66';
      ctx.lineWidth = 1.5;
      const ticks = [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2];
      ticks.forEach(angle => {
        const startX = cx + Math.cos(angle) * 88;
        const startY = cy + Math.sin(angle) * 88;
        const endX = cx + Math.cos(angle) * 102;
        const endY = cy + Math.sin(angle) * 102;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(endX, endY);
        ctx.stroke();
      });

      // Viewfinder digital corner brackets
      ctx.strokeStyle = color + '33';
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
      
      // Draw face landmarks if detected
      const face = latestWizardDetectionRef.current;
      if (face && isEnrollCameraActive) {
        const displaySize = { width, height };
        const resized = faceapi.resizeResults([face], displaySize)[0];
        const box = resized.detection.box;
        
        // Corner brackets around face
        const mBoxX = width - (box.x + box.width);
        drawCornerBrackets(ctx, mBoxX, box.y, box.width, box.height, color + '99');
        
        // Draw Translucent Face Mesh Contours (futuristic diagnostic mesh overlay)
        ctx.strokeStyle = color + '22';
        ctx.lineWidth = 1;
        const lm = resized.landmarks;
        drawPath(ctx, lm.getJawOutline(), false, width);
        drawPath(ctx, lm.getLeftEyeBrow(), false, width);
        drawPath(ctx, lm.getRightEyeBrow(), false, width);
        drawPath(ctx, lm.getNose(), false, width);
        drawPath(ctx, lm.getLeftEye(), true, width);
        drawPath(ctx, lm.getRightEye(), true, width);
        drawPath(ctx, lm.getMouth(), true, width);

        // Landmark points (mirrored) on top of the mesh lines
        const points = resized.landmarks.positions;
        ctx.fillStyle = color + 'cc';
        points.forEach(p => {
          const mX = width - p.x;
          ctx.beginPath();
          ctx.arc(mX, p.y, 2, 0, Math.PI * 2);
          ctx.fill();
        });

        // Compute yaw/pitch metrics for dynamic telemetry
        const leftEyePt = getLandmarksAverage(lm.getLeftEye());
        const rightEyePt = getLandmarksAverage(lm.getRightEye());
        const noseTipPt = lm.getNose()[3];
        const bridgeTopPt = lm.getNose()[0];
        const chinPt = lm.getJawOutline()[8];
        const dL = Math.abs(noseTipPt.x - leftEyePt.x);
        const dR = Math.abs(rightEyePt.x - noseTipPt.x);
        const yawVal = dL / dR;
        const dUpper = noseTipPt.y - bridgeTopPt.y;
        const dLower = chinPt.y - noseTipPt.y;
        const pitchVal = dUpper / dLower;

        // Print face location and orientation telemetry
        ctx.fillStyle = color + '99';
        ctx.font = '8px Orbitron';
        ctx.textAlign = 'right';
        ctx.fillText(`LOC: [${Math.round(mBoxX)}, ${Math.round(box.y)}, ${Math.round(box.width)}, ${Math.round(box.height)}]`, width - 15, height - 22);
        ctx.fillText(`YAW: ${yawVal.toFixed(2)} | PIT: ${pitchVal.toFixed(2)}`, width - 15, height - 32);
      }
      
      // Draw guidance overlay message
      let guideMsg = '';
      if (enrollStep === 0) guideMsg = 'Align Face Center';
      else if (enrollStep === 1) guideMsg = `CAPTURING SAMPLES (${capturedDescriptorsRef.current.length} / 15)`;
      else guideMsg = 'Biometrics Enrolled!';
      
      ctx.fillStyle = color;
      ctx.font = 'bold 11px Orbitron';
      ctx.textAlign = 'center';
      
      // Draw background bar behind guide message
      const textW = ctx.measureText(guideMsg.toUpperCase()).width + 20;
      ctx.fillStyle = 'rgba(7, 11, 18, 0.85)';
      ctx.fillRect(cx - textW / 2, cy + 115, textW, 20);
      ctx.strokeStyle = color + '44';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - textW / 2, cy + 115, textW, 20);
      
      ctx.fillStyle = enrollStatus === 'success' ? '#10b981' : '#14b8a6';
      ctx.fillText(guideMsg.toUpperCase(), cx, cy + 129);
      
      requestAnimationFrame(drawWizardHUD);
    };
    
    const drawCornerBrackets = (canvasCtx, x, y, w, h, col) => {
      canvasCtx.strokeStyle = col;
      canvasCtx.lineWidth = 2;
      const len = 10;
      canvasCtx.beginPath(); canvasCtx.moveTo(x + len, y); canvasCtx.lineTo(x, y); canvasCtx.lineTo(x, y + len); canvasCtx.stroke();
      canvasCtx.beginPath(); canvasCtx.moveTo(x + w - len, y); canvasCtx.lineTo(x + w, y); canvasCtx.lineTo(x + w, y + len); canvasCtx.stroke();
      canvasCtx.beginPath(); canvasCtx.moveTo(x, y + h - len); canvasCtx.lineTo(x, y + h); canvasCtx.lineTo(x + len, y + h); canvasCtx.stroke();
      canvasCtx.beginPath(); canvasCtx.moveTo(x + w - len, y + h); canvasCtx.lineTo(x + w, y + h); canvasCtx.lineTo(x + w, y + h - len); canvasCtx.stroke();
    };
    
    drawWizardHUD();
    return () => { active = false; };
  }, [showEnrollWizard, isEnrollCameraActive, enrollStep, enrollStatus, wizardBrightness]);

  // Handle CRUD submissions
  const handleOpenAddModal = () => {
    setEditingEmployee(null);
    setFormName('');
    setFormRole('Staff');
    setFormSalary('18000');
    setFormHourlyRate('100');
    setShowAddModal(true);
  };

  const handleOpenEditModal = (emp) => {
    setEditingEmployee(emp);
    setFormName(emp.name);
    setFormRole(emp.role);
    setFormSalary(emp.baseSalary.toString());
    setFormHourlyRate(emp.hourlyRate.toString());
    setShowAddModal(true);
  };

  const handleSubmitEmployee = (e) => {
    e.preventDefault();
    const employeeData = {
      name: formName,
      role: formRole,
      branch: "Gudivada Branch",
      baseSalary: Number(formSalary),
      hourlyRate: Number(formHourlyRate),
      faceEnrolled: editingEmployee ? editingEmployee.faceEnrolled : false,
      faceData: editingEmployee ? editingEmployee.faceData : null
    };

    if (editingEmployee) {
      mockDb.updateEmployee({ ...editingEmployee, ...employeeData });
    } else {
      mockDb.addEmployee(employeeData);
    }
    
    setShowAddModal(false);
    refreshData();
  };

  const handleDeleteEmployee = (id) => {
    if (confirm("Are you sure you want to remove this employee and all records?")) {
      mockDb.deleteEmployee(id);
      refreshData();
    }
  };

  const handleOpenCreditModal = (emp) => {
    setCreditModalEmployee(emp);
    setCreditAmount('');
    setCreditReason('');
  };

  const handleOpenCreditHistoryModal = (emp) => {
    setCreditHistoryEmployee(emp);
    setEditingCreditId(null);
    setEditingCreditAmount('');
    setEditingCreditReason('');
  };

  const handleStartEditCredit = (entry) => {
    setEditingCreditId(entry.id);
    setEditingCreditAmount(entry.amount);
    setEditingCreditReason(entry.reason || '');
  };

  const handleCancelEditCredit = () => {
    setEditingCreditId(null);
    setEditingCreditAmount('');
    setEditingCreditReason('');
  };

  const handleSaveCreditEdit = (entry) => {
    if (!creditHistoryEmployee) return;
    const result = mockDb.updateEmployeeCredit(creditHistoryEmployee.id, entry.id, {
      amount: editingCreditAmount,
      reason: editingCreditReason || 'Reward'
    });
    if (result.success) {
      refreshData();
      setCreditHistoryEmployee(result.employee);
      handleCancelEditCredit();
    }
  };

  const handleDeleteCredit = (entry) => {
    if (!creditHistoryEmployee) return;
    if (confirm('Remove this credit award?')) {
      const result = mockDb.deleteEmployeeCredit(creditHistoryEmployee.id, entry.id);
      if (result.success) {
        refreshData();
        setCreditHistoryEmployee(result.employee);
      }
    }
  };

  const handleSubmitCredit = (e) => {
    e.preventDefault();
    if (!creditModalEmployee) return;

    const result = mockDb.addEmployeeCredit(creditModalEmployee.id, creditAmount, creditReason || 'Manual reward');
    if (result.success) {
      setCreditModalEmployee(null);
      setCreditAmount('');
      setCreditReason('');
      refreshData();
    }
  };

  // Helper metrics for wizard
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
  };

  // Trigger auto-capture for pose step
  const triggerWizardStepCapture = (descriptor) => {
    setEnrollStatus('scanning');
    capturedDescriptorsRef.current.push(descriptor);
    // Prioritize center/straight poses (weight 3.5) over side profiles (weight 1.0)
    const w = enrollStep === 0 ? 3.5 : 1.0;
    capturedWeightsRef.current.push(w);
    wizardPoseFramesRef.current = 0;
    setTimeout(() => {
      setEnrollStatus('success');
      setTimeout(() => {
        if (enrollStep === 5) {
          saveFinalBiometrics();
        } else {
          setEnrollStep(prev => {
            const nextStep = prev + 1;
            if (nextStep === 5) {
              wizardBlinkStateRef.current = 'open';
              wizardBlinkClosedTimeRef.current = 0;
            }
            return nextStep;
          });
          setEnrollStatus('idle');
        }
      }, 600);
    }, 800);
  };

  // Live face detector loop for Enrollment Wizard (Hands-free Pose Verification)
  useEffect(() => {
    let active = true;
    let wizardTimeout;

    const detectWizard = async () => {
      if (!active) return;
      
      // Ensure face detection does not start until models are loaded, camera is active, and readyState is 4
      if (!modelsLoaded || !isEnrollCameraActive || !wizardVideoRef.current || wizardVideoRef.current.readyState !== 4) {
        if (active) wizardTimeout = setTimeout(detectWizard, 100);
        return;
      }

      try {
          // Use inputSize: 416, scoreThreshold: 0.5 per requirement
          const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.5 });
          
          // Detect all faces with landmarks and descriptors in a single pass to save CPU cycles
          const detections = await faceapi.detectAllFaces(wizardVideoRef.current, options)
            .withFaceLandmarks()
            .withFaceDescriptors();
          
          if (active) {
            if (detections.length === 0) {
              wizardPoseFramesRef.current = 0;
              setWizardFeedback('Align face inside guide');
              latestWizardDetectionRef.current = null;
            } else if (detections.length > 1) {
              wizardPoseFramesRef.current = 0;
              setWizardFeedback('Multiple faces detected');
              latestWizardDetectionRef.current = null;
            } else {
              const detection = detections[0];
              latestWizardDetectionRef.current = detection;
              
              const landmarks = detection.landmarks;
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

              const box = detection.detection.box;
              const videoWidth = wizardVideoRef.current.videoWidth || 640;
              const videoHeight = wizardVideoRef.current.videoHeight || 480;

              // Size check relative to raw video width
              const faceWidthPct = box.width / videoWidth;

              // Lighting / clarity checks
              if (wizardBrightness < 45) {
                wizardPoseFramesRef.current = 0;
                setWizardFeedback('Improve lighting');
              } else if (detection.detection.score < 0.65) {
                wizardPoseFramesRef.current = 0;
                setWizardFeedback('Face not clear');
              } else if (faceWidthPct < 0.25) {
                wizardPoseFramesRef.current = 0;
                setWizardFeedback('Move closer');
              } else if (faceWidthPct > 0.60) {
                wizardPoseFramesRef.current = 0;
                setWizardFeedback('Move farther');
              } else {
                // Centering checks relative to raw video dimensions
                const faceCenterX = box.x + box.width / 2;
                const faceCenterY = box.y + box.height / 2;
                const distFromCenterX = Math.abs(faceCenterX - videoWidth / 2) / videoWidth;
                const distFromCenterY = Math.abs(faceCenterY - videoHeight / 2) / videoHeight;
                
                if (distFromCenterX > 0.15 || distFromCenterY > 0.15) {
                  wizardPoseFramesRef.current = 0;
                  setWizardFeedback('Center your face');
                } else if (yawRatio < 0.70 || yawRatio > 1.45 || pitchRatio < 0.38 || pitchRatio > 0.82 || tilt > 0.12) {
                  wizardPoseFramesRef.current = 0;
                  setWizardFeedback('Center your face');
                } else if (enrollStatus === 'idle') {
                  // Valid centered, well-lit, frontal face detected!
                  if (enrollStep === 0) {
                    // Step 0: Stabilize
                    wizardPoseFramesRef.current += 1;
                    setWizardFeedback(`Stabilizing... ${Math.round((wizardPoseFramesRef.current / 5) * 100)}%`);
                    
                    // Calibrate open eye EAR
                    const earL = calculateEAR(landmarks.getLeftEye());
                    const earR = calculateEAR(landmarks.getRightEye());
                    const earAvg = (earL + earR) / 2.0;
                    if (wizardPoseFramesRef.current === 1) {
                      baselineEARRef.current = earAvg;
                    } else {
                      baselineEARRef.current = (baselineEARRef.current + earAvg) / 2.0;
                    }

                    if (wizardPoseFramesRef.current >= 5) {
                      setEnrollStep(1);
                      wizardPoseFramesRef.current = 0;
                      capturedDescriptorsRef.current = [];
                    }
                  } else if (enrollStep === 1) {
                    // Step 1: Capturing Samples
                    // Require eye to be open (EAR > baseline * 0.75) for a good capture
                    const earL = calculateEAR(landmarks.getLeftEye());
                    const earR = calculateEAR(landmarks.getRightEye());
                    const earAvg = (earL + earR) / 2.0;
                    
                    if (earAvg > (baselineEARRef.current * 0.75)) {
                      wizardPoseFramesRef.current += 1;
                      // Capture one frame every 3 detections to ensure difference
                      if (wizardPoseFramesRef.current % 3 === 0) {
                        capturedDescriptorsRef.current.push(detection.descriptor);
                        setWizardFeedback(`Capturing vector: ${capturedDescriptorsRef.current.length} / 15`);
                        
                        if (capturedDescriptorsRef.current.length >= 15) {
                          saveFinalBiometrics();
                        }
                      }
                    } else {
                      setWizardFeedback('Keep eyes open');
                    }
                  }
                }
              }
            }
          }
        } catch (e) {
          console.warn("Wizard detection error:", e);
        }
      
      if (active) {
        wizardTimeout = setTimeout(detectWizard, 80); // ~12 FPS
      }
    };

    if (isEnrollCameraActive && modelsLoaded) {
      detectWizard();
    }

    return () => {
      active = false;
      clearTimeout(wizardTimeout);
    };
  }, [isEnrollCameraActive, modelsLoaded, enrollStep, enrollStatus, wizardBrightness]);

  // Face Enrollment Wizard functions
  const startEnrollWizard = (empId) => {
    setEnrollEmpId(empId);
    setEnrollStep(0);
    setEnrollStatus('idle');
    setShowEnrollWizard(true);
    setIsEnrollCameraActive(false);
    setWizardError('');
    wizardBlinkStateRef.current = 'open';
    capturedDescriptorsRef.current = [];
    capturedWeightsRef.current = [];

    const loadCamera = async () => {
      // 1. Verify Browser Compatibility
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        alert("Camera API not supported");
        setWizardCameraStatusText("Camera API not supported");
        return;
      }

      try {
        setWizardCameraStatusText("Starting video stream...");
        
        if (wizardStreamRef.current) {
          wizardStreamRef.current.getTracks().forEach(t => t.stop());
          wizardStreamRef.current = null;
        }
        if (wizardVideoRef.current) {
          wizardVideoRef.current.srcObject = null;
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
          stream.getTracks().forEach(t => t.stop());
          return;
        }

        wizardStreamRef.current = stream;
        setIsEnrollCameraActive(true);
        setWizardError('');

        if (wizardVideoRef.current) {
          if (wizardVideoRef.current.srcObject !== stream) {
            wizardVideoRef.current.srcObject = stream;
          }
          wizardVideoRef.current.play().catch(e => {
            if (e.name !== 'AbortError') {
              console.warn("Wizard camera play error:", e);
            }
          });
        }
      } catch (err) {
        console.error("Camera error:", err);
        setIsEnrollCameraActive(false);
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          setWizardCameraStatusText("Camera permission denied");
          setWizardError("Camera permission denied. Please grant camera access.");
        } else {
          setWizardCameraStatusText("Camera error");
          setWizardError(err.message || "Camera initialization failed.");
        }
      }
    };

    loadCamera();
  };

  const closeEnrollWizard = () => {
    if (wizardStreamRef.current) {
      wizardStreamRef.current.getTracks().forEach(t => t.stop());
      wizardStreamRef.current = null;
    }
    if (wizardVideoRef.current) {
      wizardVideoRef.current.srcObject = null;
    }
    setShowEnrollWizard(false);
    setEnrollEmpId(null);
    setIsEnrollCameraActive(false);
    setWizardError('');
    setWizardCameraStatusText("Waiting for camera...");
  };

  // Manual bypass force capture (Manual Override)
  const proceedEnrollStep = () => {
    if (enrollStatus === 'scanning' || !modelsLoaded) return;
    
    const detection = latestWizardDetectionRef.current;
    if (!detection) {
      setWizardError("No face detected! Please align your face inside the camera guide.");
      setTimeout(() => setWizardError(''), 4000);
      return;
    }

    setWizardError('');
    // Manually push the current descriptor as a sample
    capturedDescriptorsRef.current.push(detection.descriptor);
    setEnrollStatus('success');
    setTimeout(() => {
      setEnrollStatus('idle');
      if (capturedDescriptorsRef.current.length >= 15) {
        saveFinalBiometrics();
      }
    }, 400);
  };

  // Save averaged descriptors to Database
  const saveFinalBiometrics = () => {
    setEnrollStatus('scanning');
    
    setTimeout(() => {
      const descriptors = capturedDescriptorsRef.current;
      if (descriptors.length === 0) {
        closeEnrollWizard();
        return;
      }
      
      // Calculate averaged descriptor profile (equal weight across 15 valid samples)
      const avgDescriptor = new Float32Array(128);
      for (let i = 0; i < 128; i++) {
        let sum = 0;
        for (let j = 0; j < descriptors.length; j++) {
          sum += descriptors[j][i] || 0;
        }
        avgDescriptor[i] = sum / descriptors.length;
      }

      const emp = employees.find(e => e.id === enrollEmpId);
      if (emp) {
        mockDb.updateEmployee({
          ...emp,
          faceEnrolled: true,
          faceData: Array.from(avgDescriptor)
        });
      }
      setEnrollStep(2); // Step 2 is Complete
      setEnrollStatus('success');
      refreshData();
    }, 1000);
  };

  // CSV Export Mock
  const exportPayrollCSV = () => {
    const list = getPayrollReport();
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Employee ID,Name,Role,Base Salary,Regular Hrs,Overtime Hrs,Late Penalties,Net Payout\r\n";
    
    list.forEach(row => {
      csvContent += `${row.id},${row.name},${row.role},${row.baseSalary},${row.workHours},${row.otHours},₹${row.penalties},₹${row.netPayout}\r\n`;
    });
    
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Payroll_WhiteHat_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Filtered employee list
  const getFilteredEmployees = () => {
    return employees.filter(emp => {
      return emp.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
             emp.id.toLowerCase().includes(searchQuery.toLowerCase());
    });
  };

  // Daily metrics calculations
  const getDailyMetrics = () => {
    const todayStr = new Date().toISOString().split("T")[0];
    const todayLogs = logs.filter(l => l.date === todayStr);
    
    const total = employees.length;
    const active = todayLogs.filter(l => l.checkIn !== null && l.checkOut === null).length;
    const completed = todayLogs.filter(l => l.checkIn !== null && l.checkOut !== null).length;
    const checkedIn = active + completed;
    const late = todayLogs.filter(l => l.status === 'Late').length;
    
    return {
      total,
      checkedIn,
      active,
      completed,
      late,
      absent: total - checkedIn
    };
  };

  const metrics = getDailyMetrics();
  const creditHistoryEntries = (creditHistoryEmployee?.creditHistory || [])
    .slice()
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

  // Live activity timeline
  const getTimelineLogs = () => {
    const sorted = [...logs]
      .filter(l => l.checkIn !== null || (l.scanHistory && l.scanHistory.length > 0))
      .sort((a, b) => {
        const aTime = (a.scanHistory && a.scanHistory.length > 0 ? a.scanHistory[a.scanHistory.length - 1].time : a.checkIn || '00:00:00');
        const bTime = (b.scanHistory && b.scanHistory.length > 0 ? b.scanHistory[b.scanHistory.length - 1].time : b.checkIn || '00:00:00');
        return b.date.localeCompare(a.date) || bTime.localeCompare(aTime);
      });
    return sorted.slice(0, 10);
  };

  // Payroll generator
  const getPayrollReport = () => {
    const holidayDates = mockDb.getCompanyHolidayDates();

    return employees.map(emp => {
      const empLogs = logs.filter(l => l.employeeId === emp.id);
      
      const attendanceCount = empLogs.filter(l => l.checkIn !== null).length;
      const workHours = empLogs.reduce((acc, curr) => acc + curr.workHours, 0);
      const otHours = empLogs.reduce((acc, curr) => acc + curr.overtimeHours, 0);
      const penalties = empLogs.reduce((acc, curr) => {
        const isHoliday = holidayDates.includes(curr.date);
        return acc + (isHoliday ? 0 : Number(curr.penaltyDeduction || 0));
      }, 0);
      
      const otPay = otHours * emp.hourlyRate * (settings.otMultiplier || 1.5);
      
      let baseProRata = emp.baseSalary;
      if (attendanceCount > 0) {
        baseProRata = Math.round(emp.baseSalary * Math.min(1, attendanceCount / 30)); // 30 days cycle
      } else {
        baseProRata = 0;
      }
      
      const netPayout = Math.max(0, Math.round(baseProRata + otPay - penalties));

      return {
        id: emp.id,
        name: emp.name,
        role: emp.role,
        baseSalary: emp.baseSalary,
        hourlyRate: emp.hourlyRate,
        attendanceCount,
        workHours: parseFloat(workHours.toFixed(1)),
        otHours: parseFloat(otHours.toFixed(1)),
        penalties: Math.round(penalties),
        netPayout
      };
    });
  };

  return (
    <div className="dashboard-container">
      
      {/* Top Header */}
      <div className="dashboard-header">
        <div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 800, letterSpacing: '0.5px' }}>
            WHITE HAT <span className="text-gradient">DASHBOARD</span>
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>SURYA ENTERPRISES • PHARMACY RETAIL MANAGEMENT SYSTEM</p>
        </div>
        
        <div style={{ display: 'flex', gap: '1rem' }}>
          <button onClick={onViewKiosk} className="btn btn-primary" style={{ padding: '0.625rem 1.25rem', fontFamily: 'var(--font-mono)' }}>
            <span style={{ position: 'relative', display: 'inline-flex', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#2563eb', marginRight: '6px' }}>
              <span className="animate-pulse" style={{ position: 'absolute', display: 'inline-flex', height: '100%', width: '100%', borderRadius: '50%', backgroundColor: '#f8fafc', opacity: 0.75 }}></span>
            </span>
            LAUNCH KIOSK MODULE
          </button>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="dashboard-tabs-container">
        {[
          { id: 'overview', name: 'Live Monitor' },
          { id: 'employees', name: 'Employee Directory' },
          { id: 'credits', name: 'Credits' },
          { id: 'payroll', name: 'Payroll Automator' },
          { id: 'calendar', name: 'Attendance Calendar' }
        ].map(t => (
          <button 
            key={t.id} 
            onClick={() => setActiveTab(t.id)}
            style={{
              padding: '0.75rem 0.5rem',
              background: 'none',
              border: 'none',
              borderBottom: activeTab === t.id ? '2px solid var(--primary)' : '2px solid transparent',
              color: activeTab === t.id ? 'var(--text-main)' : 'var(--text-muted)',
              fontSize: '0.95rem',
              fontWeight: activeTab === t.id ? 600 : 400,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all var(--transition-fast)'
            }}
          >
            {t.name}
          </button>
        ))}
      </div>

      {/* 1. Live Monitor Page */}
      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          
          {/* KPI Grid */}
          <div className="dashboard-kpi-grid">
            <div className="glass-panel kpi-card">
              <div className="kpi-card-icon">👥</div>
              <div className="kpi-card-title" style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 600 }}>Active Employees</div>
              <div className="kpi-card-value" style={{ fontSize: '2rem', fontWeight: 800, marginTop: '0.25rem', color: 'var(--primary)' }}>{metrics.total}</div>
              <div className="kpi-card-footer" style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.4rem' }}>Surya Pharmacy Guild</div>
            </div>
            <div className="glass-panel kpi-card">
              <div className="kpi-card-icon">✅</div>
              <div className="kpi-card-title" style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 600 }}>Checked In Today</div>
              <div className="kpi-card-value" style={{ fontSize: '2rem', fontWeight: 800, marginTop: '0.25rem', color: 'var(--status-success)' }}>
                {metrics.checkedIn} <span style={{ fontSize: '1rem', fontWeight: 400, color: 'var(--text-muted)' }}>/ {metrics.total}</span>
              </div>
              <div className="kpi-card-footer" style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.4rem' }}>
                {metrics.active} active • {metrics.completed} checked out
              </div>
            </div>
            <div className="glass-panel kpi-card">
              <div className="kpi-card-icon">⏰</div>
              <div className="kpi-card-title" style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 600 }}>Late Arrivals</div>
              <div className="kpi-card-value" style={{ fontSize: '2rem', fontWeight: 800, marginTop: '0.25rem', color: 'var(--status-warning)' }}>{metrics.late}</div>
              <div className="kpi-card-footer" style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.4rem' }}>After 09:15 AM threshold</div>
            </div>
          </div>

          <div className="dashboard-monitor-grid">
            
            {/* Live Attendance Ticker */}
            <div className="glass-panel" style={{ padding: '1.5rem' }}>
              <div className="section-heading">
                <h3>
                  <span style={{ width: '8px', height: '8px', backgroundColor: 'var(--primary)', borderRadius: '50%', boxShadow: '0 0 8px var(--primary)' }}></span>
                  Live Attendance Feed
                </h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <span className="soft-pill">Live</span>
                  {logs.length > 0 && (
                    <button 
                      onClick={() => {
                        if (confirm("Are you sure you want to clear all attendance logs? This will reset today's presence metrics.")) {
                          mockDb.clearAllLogs();
                          refreshData();
                        }
                      }}
                      className="btn"
                      style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', border: '1px solid var(--status-danger)', color: 'var(--status-danger)', borderRadius: '4px', background: 'none' }}
                    >
                      Clear Feed
                    </button>
                  )}
                </div>
              </div>
              
              <div className="table-container">
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Check In</th>
                      <th>Check Out</th>
                      <th>Scan Timeline</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {getTimelineLogs().length === 0 ? (
                      <tr>
                        <td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                          No check-ins recorded for this cycle.
                        </td>
                      </tr>
                    ) : (
                      getTimelineLogs().map(log => {
                        const emp = employees.find(e => e.id === log.employeeId) || { name: 'Unknown', avatar: 'https://api.dicebear.com/7.x/adventurer/svg?seed=unknown' };
                        return (
                          <tr key={log.id}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                <img src={emp.avatar} alt="avatar" style={{ width: '32px', height: '32px', borderRadius: '50%', background: '#f1f5f9' }} />
                                <div>
                                  <div style={{ fontWeight: 600 }}>{emp.name}</div>
                                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{emp.id}</div>
                                </div>
                              </div>
                            </td>
                            <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>{log.checkIn || '--'}</td>
                            <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>{log.checkOut || '--'}</td>
                            <td style={{ fontSize: '0.72rem', color: 'var(--text-muted)', maxWidth: '220px' }}>
                              {(log.scanHistory && log.scanHistory.length > 0) ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                                  {log.scanHistory.map(entry => (
                                    <span key={`${log.id}-${entry.step}`}>
                                      {entry.step}. {entry.label} ({entry.time?.slice(0, 5)})
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                'No scan events yet'
                              )}
                            </td>
                            <td>
                              <span className={`badge ${log.status === 'Late' ? 'badge-warning' : (log.status === 'Absent' ? 'badge-danger' : (log.status === 'Checked Out' ? 'badge-info' : 'badge-success'))}`}>
                                {log.status}
                              </span>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <button
                                onClick={() => {
                                  if (confirm(`Delete attendance record for ${emp.name} on ${log.date}?`)) {
                                    mockDb.deleteLog(log.id);
                                    refreshData();
                                  }
                                }}
                                style={{ background: 'none', border: 'none', color: 'var(--status-danger)', cursor: 'pointer', fontSize: '0.75rem' }}
                              >
                                Delete
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Quick Status Cards */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              
              <div className="glass-panel" style={{ padding: '1.5rem' }}>
                <div className="section-heading" style={{ marginBottom: '0.9rem' }}>
                  <h3>Attendance Capacity</h3>
                  <span className="soft-pill">Today</span>
                </div>
                
                <div style={{ background: '#f8fafc', padding: '0.85rem', borderRadius: 'var(--radius-md)', border: '1px solid rgba(148,163,184,0.16)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.4rem' }}>
                    <span>Active Presence</span>
                    <span style={{ color: 'var(--primary)' }}>{metrics.checkedIn} / {metrics.total} ({metrics.total > 0 ? Math.round((metrics.checkedIn / metrics.total) * 100) : 0}%)</span>
                  </div>
                  <div style={{ width: '100%', height: '6px', background: '#e2e8f0', borderRadius: '3px', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${metrics.total > 0 ? Math.round((metrics.checkedIn / metrics.total) * 100) : 0}%`, background: 'var(--primary)', boxShadow: '0 0 6px var(--primary)' }}></div>
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.6rem', display: 'flex', justifyContent: 'space-between' }}>
                    <span>Active: {metrics.active}</span>
                    <span>Completed: {metrics.completed}</span>
                    <span>Absent: {metrics.absent}</span>
                  </div>
                </div>
              </div>

              {/* Terminal Logs Simulation */}
              <div className="glass-panel audit-shell" style={{ padding: '1.5rem', fontFamily: 'var(--font-mono)', fontSize: '0.725rem', color: '#475569' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '0.4rem', marginBottom: '0.6rem', color: 'var(--primary)', fontWeight: 600 }}>
                  <span>SYSTEM AUDIT FEED</span>
                  <span className="animate-pulse">● LIVE</span>
                </div>
                <div style={{ height: '140px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                  <div>[sys-init] Database verification... OK</div>
                  <div>[sys-kiosk] Biometric model load verification... {modelsLoaded ? 'LOADED' : 'LOADING'}</div>
                  <div>[sys-kiosk] HD Camera listener active - 1280x720 ideal</div>
                  {logs.slice(-3).map(l => {
                    const emp = employees.find(e => e.id === l.employeeId);
                    if (!emp) return null;
                    return (
                      <div key={l.id} style={{ color: l.status === 'Late' ? 'var(--status-warning)' : 'var(--text-muted)' }}>
                        [{l.date} {l.checkIn || '00:00'}] {emp.name} terminal verification: {l.status}
                      </div>
                    );
                  })}
                  <div>[cron-agent] Payroll index calculations synced</div>
                </div>
              </div>

            </div>
          </div>

        </div>
      )}

      {/* 2. Employee Directory Tab */}
      {activeTab === 'employees' && (
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          
          <div className="directory-controls">
            <div className="directory-search-wrapper">
              <input 
                type="text" 
                placeholder="Search by ID or Name..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="form-input" 
                style={{ width: '220px', padding: '0.5rem 0.75rem', fontSize: '0.85rem' }}
              />
            </div>
            
            <button onClick={handleOpenAddModal} className="btn btn-primary" style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}>
              + Add Employee
            </button>
          </div>

          <div className="table-container">
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Role</th>
                  <th>Credits</th>
                  <th>Face Bio</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {getFilteredEmployees().map(emp => (
                  <tr key={emp.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <img src={emp.avatar} alt="avatar" style={{ width: '36px', height: '36px', borderRadius: '50%', background: '#f1f5f9' }} />
                        <div>
                          <div style={{ fontWeight: 600 }}>{emp.name}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{emp.id}</div>
                        </div>
                      </div>
                    </td>
                    <td>{emp.role}</td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                        <span style={{ fontWeight: 700, color: 'var(--primary)' }}>{Number(emp.totalCreditsThisMonth || 0)} credits</span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>This month</span>
                        {(emp.creditHistory || []).slice(-2).reverse().map(entry => (
                          <span key={entry.id} style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                            +{entry.amount} • {entry.reason || 'Reward'}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      {emp.faceEnrolled ? (
                        <span className="badge badge-success" style={{ fontSize: '0.7rem' }}>Enrolled</span>
                      ) : (
                        <button 
                          onClick={() => startEnrollWizard(emp.id)} 
                          className="btn" 
                          disabled={!modelsLoaded}
                          style={{ fontSize: '0.7rem', padding: '0.25rem 0.5rem', border: '1px dashed var(--primary)', color: 'var(--primary)', borderRadius: '4px', background: 'none' }}
                        >
                          {modelsLoaded ? "Enroll Face" : "Loading..."}
                        </button>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button 
                          onClick={() => handleOpenCreditModal(emp)} 
                          className="btn btn-secondary" 
                          style={{ fontSize: '0.75rem', padding: '0.35rem 0.6rem', borderRadius: '6px' }}
                        >
                          + Credit
                        </button>
                        <button 
                          onClick={() => handleOpenEditModal(emp)} 
                          className="btn" 
                          style={{ fontSize: '0.75rem', padding: '0.35rem 0.6rem', border: '1px solid rgba(148,163,184,0.18)', borderRadius: '6px', background: 'none' }}
                        >
                          Edit
                        </button>
                        <button 
                          onClick={() => handleDeleteEmployee(emp.id)} 
                          className="btn btn-danger" 
                          style={{ fontSize: '0.75rem', padding: '0.35rem 0.6rem', borderRadius: '6px' }}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

        </div>
      )}

      {/* 3. Credits Tab */}
      {activeTab === 'credits' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div className="glass-panel" style={{ padding: '1.5rem' }}>
            <div className="section-heading">
              <div>
                <h3>Rewards & Credits</h3>
                <p className="section-caption">Recognize strong performance and reward consistent contribution.</p>
              </div>
              <span className="soft-pill">Monthly</span>
            </div>

            <div className="dashboard-kpi-grid">
              <div className="glass-panel kpi-card">
                <div className="kpi-card-icon">🏅</div>
                <div className="kpi-card-title" style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 600 }}>Total Credits</div>
                <div className="kpi-card-value" style={{ fontSize: '2rem', fontWeight: 800, marginTop: '0.25rem', color: 'var(--primary)' }}>
                  {employees.reduce((sum, emp) => sum + Number(emp.totalCreditsThisMonth || 0), 0)}
                </div>
                <div className="kpi-card-footer" style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.4rem' }}>Awarded this month</div>
              </div>
              <div className="glass-panel kpi-card">
                <div className="kpi-card-icon">✨</div>
                <div className="kpi-card-title" style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 600 }}>Recent Awards</div>
                <div className="kpi-card-value" style={{ fontSize: '2rem', fontWeight: 800, marginTop: '0.25rem', color: 'var(--secondary)' }}>
                  {employees.reduce((sum, emp) => sum + (emp.creditHistory || []).length, 0)}
                </div>
                <div className="kpi-card-footer" style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.4rem' }}>Latest reward entries</div>
              </div>
              <div className="glass-panel kpi-card">
                <div className="kpi-card-icon">🥇</div>
                <div className="kpi-card-title" style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 600 }}>Top Performer</div>
                <div className="kpi-card-value" style={{ fontSize: '1.15rem', fontWeight: 800, marginTop: '0.25rem', color: 'var(--status-warning)' }}>
                  {employees.length > 0 ? (() => {
                    const topEmp = [...employees].sort((a, b) => Number(b.totalCreditsThisMonth || 0) - Number(a.totalCreditsThisMonth || 0))[0];
                    return topEmp ? topEmp.name : '—';
                  })() : '—'}
                </div>
                <div className="kpi-card-footer" style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.4rem' }}>
                  {employees.length > 0 ? (() => {
                    const topEmp = [...employees].sort((a, b) => Number(b.totalCreditsThisMonth || 0) - Number(a.totalCreditsThisMonth || 0))[0];
                    return topEmp ? `${Number(topEmp.totalCreditsThisMonth || 0)} credits` : 'No credits yet';
                  })() : 'No credits yet'}
                </div>
              </div>
            </div>
          </div>

          <div className="glass-panel" style={{ padding: '1.5rem' }}>
            <div className="section-heading">
              <h3>Employee Credit Ledger</h3>
              <span className="section-caption">Award credits directly from here.</span>
            </div>

            <div className="table-container">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Role</th>
                    <th>Current Month</th>
                    <th>Recent Notes</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map(emp => (
                    <tr key={emp.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <img src={emp.avatar} alt="avatar" style={{ width: '36px', height: '36px', borderRadius: '50%', background: '#f1f5f9' }} />
                          <div>
                            <div style={{ fontWeight: 600 }}>{emp.name}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{emp.id}</div>
                          </div>
                        </div>
                      </td>
                      <td>{emp.role}</td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                          <span style={{ fontWeight: 700, color: 'var(--primary)' }}>{Number(emp.totalCreditsThisMonth || 0)} credits</span>
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>This month</span>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                          {(emp.creditHistory || []).slice(-2).reverse().map(entry => (
                            <span key={entry.id} style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                              +{entry.amount} • {entry.reason || 'Reward'}
                            </span>
                          ))}
                          {(emp.creditHistory || []).length === 0 && (
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>No reward history yet</span>
                          )}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          <button
                            onClick={() => handleOpenCreditHistoryModal(emp)}
                            className="btn btn-secondary"
                            style={{ fontSize: '0.75rem', padding: '0.35rem 0.6rem', borderRadius: '6px' }}
                          >
                            History
                          </button>
                          <button
                            onClick={() => handleOpenCreditModal(emp)}
                            className="btn btn-primary"
                            style={{ fontSize: '0.75rem', padding: '0.35rem 0.6rem', borderRadius: '6px' }}
                          >
                            Award Credit
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 4. Payroll Tab */}
      {activeTab === 'payroll' && (
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          
          <div className="directory-controls">
            <div>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Terminal Payroll Generation</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '0.1rem' }}>Automatically generated using terminal check-in logs & deductions.</p>
            </div>
            
            <button onClick={exportPayrollCSV} className="btn btn-secondary" style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}>
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" style={{ marginRight: '6px' }}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
              Export CSV Report
            </button>
          </div>

          <div className="table-container">
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Base Salary</th>
                  <th>Attendance</th>
                  <th>Hours Worked</th>
                  <th>Overtime Hrs</th>
                  <th>Late Penalties</th>
                  <th style={{ textAlign: 'right' }}>Net Payout</th>
                </tr>
              </thead>
              <tbody>
                {getPayrollReport().map(row => (
                  <tr key={row.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{row.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{row.id} • {row.role}</div>
                    </td>
                    <td>₹{row.baseSalary.toLocaleString()}</td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <span style={{ fontWeight: 600 }}>{row.attendanceCount}</span> 
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>/ 30 days</span>
                      </div>
                    </td>
                    <td>{row.workHours} hrs</td>
                    <td style={{ color: row.otHours > 0 ? 'var(--primary)' : 'inherit' }}>
                      {row.otHours > 0 ? `+${row.otHours} hrs` : '0 hrs'}
                    </td>
                    <td style={{ color: row.penalties > 0 ? 'var(--status-danger)' : 'inherit' }}>
                      {row.penalties > 0 ? `-₹${row.penalties}` : '₹0'}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--primary)' }}>
                      ₹{row.netPayout.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

        </div>
      )}

      {/* 5. Attendance Calendar Tab */}
      {activeTab === 'calendar' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          
          <div className="calendar-wrapper">
            
            {/* Header with Nav Controls */}
            <div className="calendar-header-bar">
              <div>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Attendance Calendar</h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '0.1rem' }}>
                  Highlighting Sunday holidays and daily stats summary. Click any cell to view logs.
                </p>
              </div>
              
              <div className="calendar-nav-buttons">
                <button 
                  onClick={() => {
                    if (calMonth === 0) {
                      setCalMonth(11);
                      setCalYear(prev => prev - 1);
                    } else {
                      setCalMonth(prev => prev - 1);
                    }
                  }} 
                  className="btn btn-secondary" 
                  style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
                >
                  &lt; Prev
                </button>
                <div style={{ minWidth: '160px', textAlign: 'center', fontWeight: 700, fontFamily: 'var(--font-mono)', fontSize: '0.95rem', color: 'var(--primary)' }}>
                  {new Date(calYear, calMonth).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }).toUpperCase()}
                </div>
                <button 
                  onClick={() => {
                    if (calMonth === 11) {
                      setCalMonth(0);
                      setCalYear(prev => prev + 1);
                    } else {
                      setCalMonth(prev => prev + 1);
                    }
                  }} 
                  className="btn btn-secondary" 
                  style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
                >
                  Next &gt;
                </button>
                <button 
                  onClick={() => {
                    setCalYear(new Date().getFullYear());
                    setCalMonth(new Date().getMonth());
                    setSelectedCalDate(new Date().toISOString().split('T')[0]);
                  }} 
                  className="btn btn-primary" 
                  style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
                >
                  Today
                </button>
              </div>
            </div>

            {/* Calendar Grid */}
            <div className="calendar-grid">
              {/* Day Headers */}
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(dayName => (
                <div key={dayName} className="calendar-day-header" style={{ color: dayName === 'Sun' ? 'var(--status-danger)' : 'var(--text-muted)' }}>
                  {dayName}
                </div>
              ))}

              {/* Offset Days (previous month fill) */}
              {Array.from({ length: getFirstDayOfMonth(calYear, calMonth) }).map((_, idx) => (
                <div key={`empty-${idx}`} className="calendar-cell empty"></div>
              ))}

              {/* Days of Month */}
              {Array.from({ length: getDaysInMonth(calYear, calMonth) }).map((_, idx) => {
                const dayNum = idx + 1;
                const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                const isSunday = new Date(calYear, calMonth, dayNum).getDay() === 0;
                
                const todayStr = new Date().toISOString().split('T')[0];
                const isToday = dateStr === todayStr;
                const isSelected = dateStr === selectedCalDate;

                // Query stats
                const dayLogs = logs.filter(l => l.date === dateStr);
                const checkedInCount = dayLogs.filter(l => l.checkIn !== null).length;
                const lateCount = dayLogs.filter(l => l.status === 'Late').length;
                const absentCount = dayLogs.filter(l => l.status === 'Absent').length;

                return (
                  <div 
                    key={dayNum}
                    onClick={() => setSelectedCalDate(dateStr)}
                    className={`calendar-cell ${isSunday ? 'sunday' : ''} ${isToday ? 'today' : ''} ${isSelected ? 'active' : ''}`}
                  >
                    <span className="calendar-date-num">{dayNum}</span>
                    
                    {isSunday ? (
                      <span className="calendar-holiday-label">Holiday</span>
                    ) : (
                      dayLogs.length > 0 ? (
                        <div className="calendar-cell-stats">
                          <div className="calendar-stat-item present">
                            <span style={{ color: 'var(--status-success)' }}>●</span>
                            <span className="calendar-stat-text">Present: </span>
                            <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{checkedInCount}</span>
                          </div>
                          {lateCount > 0 && (
                            <div className="calendar-stat-item late">
                              <span style={{ color: 'var(--status-warning)' }}>●</span>
                              <span className="calendar-stat-text">Late: </span>
                              <span style={{ fontWeight: 600, color: 'var(--status-warning)' }}>{lateCount}</span>
                            </div>
                          )}
                          {absentCount > 0 && (
                            <div className="calendar-stat-item absent">
                              <span style={{ color: 'var(--status-danger)' }}>●</span>
                              <span className="calendar-stat-text">Absent: </span>
                              <span style={{ fontWeight: 600, color: 'var(--status-danger)' }}>{absentCount}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.15)', alignSelf: 'center' }}>--</span>
                      )
                    )}
                  </div>
                );
              })}
            </div>

          </div>

          {/* Details Breakdown Panel */}
          {selectedCalDate && (
            <div className="calendar-details-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', borderBottom: '1px solid rgba(148,163,184,0.18)', paddingBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <h4 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--primary)' }}>
                    Daily Breakdown: {new Date(selectedCalDate).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                  </h4>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '0.1rem' }}>
                    Individual staff time logs and system biometrics audits.
                  </p>
                </div>
                {new Date(selectedCalDate).getDay() === 0 && (
                  <span className="badge badge-danger" style={{ fontSize: '0.75rem', padding: '0.25rem 0.75rem' }}>SUNDAY HOLIDAY</span>
                )}
              </div>

              {new Date(selectedCalDate).getDay() === 0 ? (
                <div style={{ textAlign: 'center', padding: '2.5rem', background: 'rgba(239, 68, 68, 0.02)', border: '1px dashed rgba(239, 68, 68, 0.2)', borderRadius: '8px', color: 'var(--text-muted)' }}>
                  <svg width="40" height="40" fill="none" stroke="var(--status-danger)" strokeWidth="1.5" viewBox="0 0 24 24" style={{ marginBottom: '0.75rem' }}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0 1 12 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 0 1 3 12c0-.778.099-1.533.284-2.253" />
                  </svg>
                  <h5 style={{ fontWeight: 600, color: 'var(--status-danger)', marginBottom: '0.25rem', fontFamily: 'var(--font-mono)' }}>WEEKEND BREAK</h5>
                  <p style={{ fontSize: '0.8rem' }}>The company is officially closed on Sundays. No biometric check-ins are recorded.</p>
                </div>
              ) : (
                <div className="table-container">
                  <table className="custom-table">
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Shift Schedule</th>
                        <th>Check In</th>
                        <th>Check Out</th>
                        <th>Work Hours</th>
                        <th>Status</th>
                        <th style={{ textAlign: 'right' }}>Late Penalty</th>
                      </tr>
                    </thead>
                    <tbody>
                      {employees.length === 0 ? (
                        <tr>
                          <td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                            No employees registered. Go to Employee Directory to enroll staff.
                          </td>
                        </tr>
                      ) : (
                        employees.map(emp => {
                          const dayLog = logs.find(l => l.employeeId === emp.id && l.date === selectedCalDate);
                          
                          return (
                            <tr key={emp.id}>
                              <td>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                  <img src={emp.avatar} alt="avatar" style={{ width: '32px', height: '32px', borderRadius: '50%', background: '#f1f5f9' }} />
                                  <div>
                                    <div style={{ fontWeight: 600 }}>{emp.name}</div>
                                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{emp.id}</div>
                                  </div>
                                </div>
                              </td>
                              <td style={{ fontSize: '0.8rem' }}>09:00 - 20:00</td>
                              <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
                                {dayLog && dayLog.checkIn ? dayLog.checkIn : '--'}
                              </td>
                              <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
                                {dayLog && dayLog.checkOut ? dayLog.checkOut : '--'}
                              </td>
                              <td style={{ fontSize: '0.8rem' }}>
                                {dayLog && dayLog.workHours ? `${dayLog.workHours} hrs` : '--'}
                              </td>
                              <td>
                                {dayLog ? (
                                  <span className={`badge ${dayLog.status === 'Late' ? 'badge-warning' : (dayLog.status === 'Absent' ? 'badge-danger' : 'badge-success')}`}>
                                    {dayLog.status}
                                  </span>
                                ) : (
                                  <span className="badge badge-danger">Absent</span>
                                )}
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 600, color: dayLog && dayLog.penaltyDeduction > 0 ? 'var(--status-danger)' : 'inherit', fontSize: '0.85rem' }}>
                                {dayLog && dayLog.penaltyDeduction > 0 ? `₹${dayLog.penaltyDeduction}` : '₹0'}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

        </div>
      )}

      {creditHistoryEmployee && (
        <div className="modal-overlay">
          <div className="glass-panel modal-content" style={{ maxWidth: '560px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid rgba(148,163,184,0.18)', paddingBottom: '0.5rem' }}>
              <div>
                <h2 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Credit History</h2>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginTop: '0.2rem' }}>{creditHistoryEmployee.name} ({creditHistoryEmployee.id})</p>
              </div>
              <button onClick={() => setCreditHistoryEmployee(null)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '1.4rem', cursor: 'pointer' }}>&times;</button>
            </div>

            <div style={{ background: 'rgba(37, 99, 235, 0.08)', border: '1px solid rgba(37, 99, 235, 0.16)', borderRadius: 'var(--radius-md)', padding: '0.9rem 1rem', marginBottom: '1rem' }}>
              <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)', fontWeight: 700 }}>Current Month</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--primary)', marginTop: '0.25rem' }}>
                {Number(creditHistoryEmployee.totalCreditsThisMonth || 0)} credits
              </div>
            </div>

            <div className="table-container">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Amount</th>
                    <th>Reason</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {creditHistoryEntries.length === 0 ? (
                    <tr>
                      <td colSpan="3" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1.5rem' }}>
                        No reward history recorded yet.
                      </td>
                    </tr>
                  ) : (
                    creditHistoryEntries.map(entry => (
                      <tr key={entry.id}>
                        <td style={{ fontWeight: 700, color: 'var(--primary)' }}>
                          {editingCreditId === entry.id ? (
                            <input
                              type="number"
                              min="1"
                              value={editingCreditAmount}
                              onChange={(e) => setEditingCreditAmount(e.target.value)}
                              className="form-input"
                              style={{ minWidth: '80px', padding: '0.35rem 0.5rem' }}
                            />
                          ) : (`+${entry.amount}`)}
                        </td>
                        <td>
                          {editingCreditId === entry.id ? (
                            <input
                              type="text"
                              value={editingCreditReason}
                              onChange={(e) => setEditingCreditReason(e.target.value)}
                              className="form-input"
                              style={{ minWidth: '180px', padding: '0.35rem 0.5rem' }}
                            />
                          ) : (entry.reason || 'Reward')}
                        </td>
                        <td style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                          {entry.createdAt ? new Date(entry.createdAt).toLocaleString() : '—'}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {editingCreditId === entry.id ? (
                            <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                              <button type="button" className="btn btn-primary" style={{ fontSize: '0.7rem', padding: '0.25rem 0.5rem' }} onClick={() => handleSaveCreditEdit(entry)}>
                                Save
                              </button>
                              <button type="button" className="btn btn-secondary" style={{ fontSize: '0.7rem', padding: '0.25rem 0.5rem' }} onClick={handleCancelEditCredit}>
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                              <button type="button" className="btn btn-secondary" style={{ fontSize: '0.7rem', padding: '0.25rem 0.5rem' }} onClick={() => handleStartEditCredit(entry)}>
                                Edit
                              </button>
                              <button type="button" className="btn btn-danger" style={{ fontSize: '0.7rem', padding: '0.25rem 0.5rem' }} onClick={() => handleDeleteCredit(entry)}>
                                Delete
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
              <button onClick={() => setCreditHistoryEmployee(null)} className="btn btn-secondary">Close</button>
            </div>
          </div>
        </div>
      )}

      {creditModalEmployee && (
        <div className="modal-overlay">
          <div className="glass-panel modal-content" style={{ maxWidth: '420px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid rgba(148,163,184,0.18)', paddingBottom: '0.5rem' }}>
              <h2 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Award Credits</h2>
              <button onClick={() => setCreditModalEmployee(null)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '1.4rem', cursor: 'pointer' }}>&times;</button>
            </div>
            <form onSubmit={handleSubmitCredit}>
              <div className="form-group">
                <label className="form-label">Employee</label>
                <div style={{ fontWeight: 600, color: 'var(--primary)' }}>{creditModalEmployee.name} ({creditModalEmployee.id})</div>
              </div>
              <div className="form-group">
                <label className="form-label">Credit Amount</label>
                <input type="number" min="1" value={creditAmount} onChange={(e) => setCreditAmount(e.target.value)} required className="form-input" placeholder="e.g. 150" />
              </div>
              <div className="form-group">
                <label className="form-label">Reason</label>
                <input type="text" value={creditReason} onChange={(e) => setCreditReason(e.target.value)} className="form-input" placeholder="Excellent service" />
              </div>
              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '1rem' }}>
                <button type="button" onClick={() => setCreditModalEmployee(null)} className="btn btn-secondary">Cancel</button>
                <button type="submit" className="btn btn-primary">Save Credit</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Employee Modal */}
      {showAddModal && (
        <div className="modal-overlay">
          <div className="glass-panel modal-content" style={{ maxWidth: '500px', border: '1px solid rgba(255,255,255,0.12)' }}>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', borderBottom: '1px solid rgba(148,163,184,0.18)', paddingBottom: '0.5rem' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>{editingEmployee ? "Edit Employee Profile" : "Register New Employee"}</h2>
              <button 
                onClick={() => setShowAddModal(false)}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '1.5rem', cursor: 'pointer' }}
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSubmitEmployee}>
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input 
                  type="text" 
                  value={formName} 
                  onChange={(e) => setFormName(e.target.value)} 
                  required 
                  className="form-input" 
                  placeholder="e.g. Ramesh Babu"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Role</label>
                <select value={formRole} onChange={(e) => setFormRole(e.target.value)} className="form-input">
                  <option value="Staff">Staff</option>
                  <option value="Manager">Manager</option>
                  <option value="Admin">Admin</option>
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="form-group">
                  <label className="form-label">Base Salary (Monthly INR)</label>
                  <input 
                    type="number" 
                    value={formSalary} 
                    onChange={(e) => setFormSalary(e.target.value)} 
                    required 
                    className="form-input" 
                    placeholder="18000"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Hourly Overtime Rate (INR)</label>
                  <input 
                    type="number" 
                    value={formHourlyRate} 
                    onChange={(e) => setFormHourlyRate(e.target.value)} 
                    required 
                    className="form-input" 
                    placeholder="100"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem', justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setShowAddModal(false)} className="btn btn-secondary">Cancel</button>
                <button type="submit" className="btn btn-primary">{editingEmployee ? "Update Settings" : "Enroll Record"}</button>
              </div>
            </form>

          </div>
        </div>
      )}

      {/* Biometric Face Enrollment Wizard Modal */}
      {showEnrollWizard && (
        <div className="modal-overlay">
          <div className="glass-panel modal-content" style={{ maxWidth: '460px', textAlign: 'center', fontFamily: 'var(--font-mono)' }}>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', borderBottom: '1px solid rgba(148,163,184,0.18)', paddingBottom: '0.5rem' }}>
              <h2 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--primary)' }}>FACE REGISTRATION ENROLLMENT</h2>
              <button 
                onClick={closeEnrollWizard}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '1.5rem', cursor: 'pointer' }}
              >
                &times;
              </button>
            </div>

            <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginBottom: '1.5rem' }}>
              Registering facial anchor profile for employee: <strong>{employees.find(e => e.id === enrollEmpId)?.name}</strong>
            </p>

            {/* Viewport Box */}
            <div style={{ position: 'relative', width: '100%', aspectRatio: wizardAspectRatio, background: '#f8fafc', borderRadius: '12px', border: '2px solid var(--primary)', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1.5rem', transition: 'aspect-ratio 0.3s ease' }}>
              
              {/* HUD Canvas overlay */}
              {isEnrollCameraActive && (
                <canvas 
                  ref={wizardCanvasRef} 
                  style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', zIndex: 6, pointerEvents: 'none' }} 
                />
              )}

              {!modelsLoaded && (
                <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', background: 'rgba(248,250,252,0.95)', zIndex: 10 }}>
                  <span className="animate-pulse" style={{ color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
                    INITIALIZING BIOMETRIC SYSTEM...
                  </span>
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.65rem' }}>
                    {modelsLoadingError || 'Loading face-api.js weights...'}
                  </span>
                </div>
              )}

              {isEnrollCameraActive ? (
                <video 
                  ref={setWizardVideoRef} 
                  autoPlay 
                  playsInline 
                  muted 
                  onLoadedMetadata={(e) => {
                    const video = e.target;
                    if (video.videoWidth && video.videoHeight) {
                      setWizardAspectRatio(`${video.videoWidth}/${video.videoHeight}`);
                      setWizardCameraStatusText("Video stream active");
                    }
                  }}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }} 
                />
              ) : (
                <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', background: 'rgba(248,250,252,0.95)' }}>
                  <svg width="40" height="40" fill="none" stroke="var(--primary)" strokeWidth="1.5" viewBox="0 0 24 24" className="animate-pulse">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m15.75 10.5 4.72-4.72a.75.75 0 0 1 1.28.53v11.38a.75.75 0 0 1-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 0 0 2.25-2.25v-9a2.25 2.25 0 0 0-2.25-2.25h-9A2.25 2.25 0 0 0 2.25 7.5v9a2.25 2.25 0 0 0 2.25 2.25Z" />
                  </svg>
                  <p style={{ color: 'var(--text-main)', fontSize: '0.75rem', fontFamily: 'var(--font-mono)', letterSpacing: '1px', textTransform: 'uppercase' }}>
                    [{wizardCameraStatusText}]
                  </p>
                  {wizardCameraStatusText === "Camera permission denied" && (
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
                STATUS: {latestWizardDetectionRef.current ? "Face detected" : wizardCameraStatusText}
              </div>

              {/* Angle indicator overlays */}
              {enrollStep < 2 && (
                <div style={{ position: 'absolute', top: '10px', left: '10px', right: '10px', background: 'rgba(0,0,0,0.5)', padding: '0.4rem 0.8rem', borderRadius: '4px', fontSize: '0.7rem' }}>
                  {enrollStep === 0 ? "ALIGN AND STABILIZE FACE" : `CAPTURING FACIAL EMBEDDINGS (${capturedDescriptorsRef.current.length} / 15)`}
                </div>
              )}

              {/* Light indicator overlay */}
              {enrollStep < 2 && (
                <div style={{ position: 'absolute', bottom: '10px', right: '10px', background: 'rgba(0,0,0,0.6)', padding: '0.3rem 0.6rem', borderRadius: '4px', fontSize: '0.7rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <span style={{ 
                    width: '6px', 
                    height: '6px', 
                    borderRadius: '50%', 
                    backgroundColor: wizardBrightness < 45 ? 'var(--status-warning)' : 'var(--status-success)' 
                  }}></span>
                  Light: {wizardBrightness}% {wizardBrightness < 45 ? "(Low)" : "(Optimal)"}
                </div>
              )}

              {/* Scanning status indicator */}
              {enrollStatus === 'scanning' && (
                <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(20,184,166,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-main)' }}>
                  <span className="animate-pulse">AVERAGING SIGNATURES...</span>
                </div>
              )}

              {enrollStatus === 'success' && (
                <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(16,185,129,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-main)' }}>
                  ✓ CAPTURED
                </div>
              )}

              {enrollStep === 2 && (
                <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(9,13,22,0.95)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                  <svg width="48" height="48" fill="none" stroke="var(--primary)" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12c0 1.268-.63 2.39-1.593 3.068a3.745 3.745 0 0 1-1.043 3.296 3.745 3.745 0 0 1-3.296 1.043A3.745 3.745 0 0 1 12 21c-1.268 0-2.39-.63-3.068-1.593a3.746 3.746 0 0 1-3.296-1.043 3.745 3.745 0 0 1-1.043-3.296A3.745 3.745 0 0 1 3 12c0-1.268.63-2.39 1.593-3.068a3.745 3.745 0 0 1 1.043-3.296 3.746 3.746 0 0 1 3.296-1.043A3.746 3.746 0 0 1 12 3c1.268 0 2.39.63 3.068 1.593a3.746 3.746 0 0 1 3.296 1.043 3.746 3.746 0 0 1 1.043 3.296A3.745 3.745 0 0 1 21 12Z" />
                  </svg>
                  <span style={{ fontSize: '0.9rem', color: 'var(--text-main)' }}>MATRIX VECTOR LOCKED</span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>BIOMETRIC ENROLLED SUCCESSFUL</span>
                </div>
              )}
            </div>

            {/* Wizard Warning/Error messages */}
            {enrollStep < 2 && wizardError && (
              <div style={{ color: '#ef4444', fontSize: '0.75rem', marginBottom: '1rem', border: '1px solid rgba(239, 68, 68, 0.2)', padding: '0.5rem', borderRadius: '6px', background: 'rgba(239, 68, 68, 0.05)', fontFamily: 'var(--font-mono)' }}>
                ▲ ERROR: {wizardError}
              </div>
            )}

            {/* Low lighting warning */}
            {enrollStep < 2 && wizardBrightness < 45 && (
              <div style={{ color: 'var(--status-warning)', fontSize: '0.75rem', marginBottom: '1rem', border: '1px solid rgba(245, 158, 11, 0.2)', padding: '0.5rem', borderRadius: '6px', background: 'rgba(245, 158, 11, 0.05)' }}>
                ▲ Warning: Lighting level is low. Position light source directly to face for high-accuracy vectors.
              </div>
            )}

            {/* Controls */}
            {enrollStep < 2 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div 
                  className="btn btn-secondary" 
                  style={{ 
                    width: '100%', 
                    padding: '0.85rem', 
                    backgroundColor: enrollStatus === 'success' ? 'var(--status-success-glow)' : '#f8fafc',
                    borderColor: enrollStatus === 'success' ? 'var(--status-success)' : 'var(--border-color)',
                    color: enrollStatus === 'success' ? 'var(--status-success)' : 'var(--text-main)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.85rem',
                    textAlign: 'center',
                    cursor: 'default'
                  }}
                >
                  {enrollStatus === 'scanning' 
                    ? "LOCKING GEOMETRY..." 
                    : enrollStatus === 'success' 
                      ? "✓ SAMPLE RECORDED" 
                      : wizardFeedback.toUpperCase()}
                </div>
                
                <button 
                  onClick={proceedEnrollStep} 
                  disabled={enrollStatus === 'scanning' || !modelsLoaded}
                  className="btn"
                  style={{ 
                    fontSize: '0.75rem', 
                    padding: '0.35rem', 
                    background: 'none', 
                    border: '1px dashed rgba(255,255,255,0.1)', 
                    color: 'var(--text-muted)' 
                  }}
                >
                  Manual Sample Force Capture
                </button>
              </div>
            ) : (
              <button onClick={closeEnrollWizard} className="btn btn-secondary" style={{ width: '100%' }}>
                Finish and Close
              </button>
            )}

          </div>
        </div>
      )}

    </div>
  );
}
