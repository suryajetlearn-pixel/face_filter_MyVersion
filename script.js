const video = document.getElementById('video');
const canvas = document.getElementById('filter-canvas');
const loader = document.getElementById('loader');
const emotionDisplay = document.getElementById('emotion-display');
const confidenceBar = document.getElementById('confidence-bar');
const confidenceText = document.getElementById('confidence-text');
const cameraStatus = document.getElementById('camera-status');
const fpsCounter = document.getElementById('fps-counter');

// Buttons
const btnStart = document.getElementById('btn-start');
const btnStop = document.getElementById('btn-stop');
const btnToggleFilters = document.getElementById('btn-toggle-filters');
const btnCapture = document.getElementById('btn-capture');
const btnFullscreen = document.getElementById('btn-fullscreen');

let stream = null;
let detectionInterval = null;
let filtersEnabled = true;
let lastFrameTime = performance.now();
let frames = 0;
let currentEmotion = 'neutral';
let videoContainer = document.querySelector('.video-container');

// Map emotions to emoji and colors
const emotionMap = {
    happy: { emoji: '😊', color: '#10b981', text: 'Happy' },
    sad: { emoji: '😢', color: '#3b82f6', text: 'Sad' },
    surprised: { emoji: '😲', color: '#f59e0b', text: 'Surprised' },
    angry: { emoji: '😠', color: '#ef4444', text: 'Angry' },
    neutral: { emoji: '😐', text: 'Neutral', color: '#94a3b8' },
    fear: { emoji: '😨', color: '#8b5cf6', text: 'Fear' },
    disgust: { emoji: '🤢', color: '#84cc16', text: 'Disgust' }
};

// Load face-api.js models
async function loadModels() {
    try {
        const MODEL_URL = 'https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@0.22.2/weights';
        
        await Promise.all([
            faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
            faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
            faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL)
        ]);
        
        loader.style.display = 'none';
        cameraStatus.textContent = 'Models Loaded. Start Camera.';
        cameraStatus.className = 'status-indicator waiting';
        
    } catch (err) {
        console.error("Failed to load models", err);
        loader.textContent = 'Error Loading Models';
        cameraStatus.textContent = 'Error';
        cameraStatus.className = 'status-indicator error';
    }
}

// Initialize webcam
async function startCamera() {
    try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        video.srcObject = stream;
        
        cameraStatus.textContent = 'Active';
        cameraStatus.className = 'status-indicator active';
        
        btnStart.disabled = true;
        btnStop.disabled = false;
        btnCapture.disabled = false;
        
    } catch (err) {
        console.error("Webcam access denied or error:", err);
        cameraStatus.textContent = 'Access Denied';
        cameraStatus.className = 'status-indicator error';
        alert('Please allow camera access to use the Face Expression Filter.');
    }
}

function stopCamera() {
    if (stream) {
        stream.getTracks().forEach(track => track.stop());
        video.srcObject = null;
        stream = null;
        
        cameraStatus.textContent = 'Stopped';
        cameraStatus.className = 'status-indicator waiting';
        
        btnStart.disabled = false;
        btnStop.disabled = true;
        btnCapture.disabled = true;
        
        if (detectionInterval) {
            clearInterval(detectionInterval);
        }
        
        // Clear canvas
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        // Reset UI
        updateEmotionUI('neutral', 0);
        fpsCounter.textContent = '0';
        videoContainer.classList.remove('fear-effect');
    }
}

// Calculate FPS
function updateFPS() {
    const now = performance.now();
    frames++;
    if (now >= lastFrameTime + 1000) {
        fpsCounter.textContent = frames;
        frames = 0;
        lastFrameTime = now;
    }
}

// Get primary emotion from face-api results
function getPrimaryEmotion(expressions) {
    let max = 0;
    let primary = 'neutral';
    for (const [emotion, confidence] of Object.entries(expressions)) {
        if (confidence > max) {
            max = confidence;
            primary = emotion;
        }
    }
    return { emotion: primary, confidence: max };
}

// Update the Dashboard UI
function updateEmotionUI(emotion, confidence) {
    if (emotionMap[emotion]) {
        const info = emotionMap[emotion];
        emotionDisplay.textContent = `${info.text} ${info.emoji}`;
        emotionDisplay.style.color = info.color;
        emotionDisplay.style.textShadow = `0 0 15px ${info.color}80`;
        
        const confPercent = Math.round(confidence * 100);
        confidenceBar.style.width = `${confPercent}%`;
        confidenceBar.style.background = `linear-gradient(90deg, ${info.color}, #fff)`;
        confidenceText.textContent = `${confPercent}%`;
        
        // Fear effect on container
        if (emotion === 'fear' && filtersEnabled) {
            videoContainer.classList.add('fear-effect');
        } else {
            videoContainer.classList.remove('fear-effect');
        }
    }
}

// Filter drawing logic
function drawFilters(ctx, detection, emotion) {
    if (!filtersEnabled) return;
    
    const landmarks = detection.landmarks;
    const nose = landmarks.getNose()[3];
    const leftEye = landmarks.getLeftEye();
    const rightEye = landmarks.getRightEye();
    const mouth = landmarks.getMouth();
    
    // Helper to get bounding box for an array of points
    const getBounds = (pts) => {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        pts.forEach(p => {
            minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
            maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
        });
        return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    };
    
    const drawSunglasses = () => {
        const leftEyeBounds = getBounds(leftEye);
        const rightEyeBounds = getBounds(rightEye);
        const eyeWidth = (rightEyeBounds.x + rightEyeBounds.w) - leftEyeBounds.x;
        const width = eyeWidth * 1.8;
        const height = width * 0.4;
        const x = leftEyeBounds.x - (width - eyeWidth) / 2;
        const y = leftEyeBounds.y - height / 3;
        
        ctx.fillStyle = 'rgba(0, 0, 0, 0.9)';
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        
        // Left lens
        ctx.beginPath();
        ctx.roundRect(x, y, width/2.1, height, 10);
        ctx.fill(); ctx.stroke();
        
        // Right lens
        ctx.beginPath();
        ctx.roundRect(x + width/1.9, y, width/2.1, height, 10);
        ctx.fill(); ctx.stroke();
        
        // Bridge
        ctx.beginPath();
        ctx.moveTo(x + width/2.1, y + height/4);
        ctx.lineTo(x + width/1.9, y + height/4);
        ctx.stroke();
    };

    const drawConfetti = () => {
        // Simple random dots around the face bounds
        const box = detection.detection.box;
        ctx.fillStyle = ['#ff0', '#f0f', '#0ff', '#0f0', '#f00'][Math.floor(Math.random() * 5)];
        for(let i=0; i<10; i++) {
            ctx.beginPath();
            ctx.arc(box.x + Math.random() * box.width, box.y - 20 - Math.random() * 50, 4, 0, Math.PI*2);
            ctx.fill();
        }
    };

    const drawTears = () => {
        const leftEyeBounds = getBounds(leftEye);
        const rightEyeBounds = getBounds(rightEye);
        
        ctx.fillStyle = 'rgba(59, 130, 246, 0.7)';
        // Left tear
        ctx.beginPath();
        ctx.arc(leftEyeBounds.x + leftEyeBounds.w/2, leftEyeBounds.y + leftEyeBounds.h + 15, 6, 0, Math.PI*2);
        ctx.fill();
        // Right tear
        ctx.beginPath();
        ctx.arc(rightEyeBounds.x + rightEyeBounds.w/2, rightEyeBounds.y + rightEyeBounds.h + 20, 6, 0, Math.PI*2);
        ctx.fill();
    };

    const drawFireEyebrows = () => {
        const leftBrow = landmarks.getLeftEyeBrow();
        const rightBrow = landmarks.getRightEyeBrow();
        
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        
        [leftBrow, rightBrow].forEach(brow => {
            ctx.beginPath();
            ctx.moveTo(brow[0].x, brow[0].y - 15);
            for(let i=1; i<brow.length; i++) {
                ctx.lineTo(brow[i].x, brow[i].y - 20 + Math.random()*5);
            }
            ctx.stroke();
        });
    };

    const drawWideEyes = () => {
        const leftEyeBounds = getBounds(leftEye);
        const rightEyeBounds = getBounds(rightEye);
        
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 2;
        
        [leftEyeBounds, rightEyeBounds].forEach(bounds => {
            ctx.beginPath();
            ctx.arc(bounds.x + bounds.w/2, bounds.y + bounds.h/2, 25, 0, Math.PI*2);
            ctx.fill(); ctx.stroke();
            
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(bounds.x + bounds.w/2, bounds.y + bounds.h/2, 10, 0, Math.PI*2);
            ctx.fill();
            ctx.fillStyle = '#fff';
        });
    };
    
    const drawFunnyDisgust = () => {
        const mouthBounds = getBounds(mouth);
        ctx.fillStyle = 'rgba(132, 204, 22, 0.5)';
        ctx.beginPath();
        ctx.arc(mouthBounds.x + mouthBounds.w/2, mouthBounds.y + mouthBounds.h/2, 40, 0, Math.PI*2);
        ctx.fill();
    };

    const drawOutline = () => {
        const jawOutline = landmarks.getJawOutline();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(jawOutline[0].x, jawOutline[0].y);
        for(let i=1; i<jawOutline.length; i++) {
            ctx.lineTo(jawOutline[i].x, jawOutline[i].y);
        }
        ctx.stroke();
    };

    // Apply specific filters based on emotion
    switch(emotion) {
        case 'happy':
            drawSunglasses();
            drawConfetti();
            break;
        case 'sad':
            drawTears();
            break;
        case 'angry':
            drawFireEyebrows();
            break;
        case 'surprised':
            drawWideEyes();
            break;
        case 'fear':
            // Fear effect handled via CSS class on container
            drawOutline();
            break;
        case 'disgust':
            drawFunnyDisgust();
            break;
        case 'neutral':
        default:
            drawOutline();
            break;
    }
}

// Main detection loop
video.addEventListener('play', () => {
    // Set canvas dimensions to match video
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const displaySize = { width: video.videoWidth, height: video.videoHeight };
    faceapi.matchDimensions(canvas, displaySize);
    
    detectionInterval = setInterval(async () => {
        if (!video.srcObject) return;
        
        const detections = await faceapi.detectAllFaces(video, new faceapi.TinyFaceDetectorOptions())
                                        .withFaceLandmarks()
                                        .withFaceExpressions();
        
        const resizedDetections = faceapi.resizeResults(detections, displaySize);
        
        // Clear previous frame
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        if (resizedDetections.length > 0) {
            // Get expressions from the first detected face
            const expressions = resizedDetections[0].expressions;
            const { emotion, confidence } = getPrimaryEmotion(expressions);
            
            updateEmotionUI(emotion, confidence);
            drawFilters(ctx, resizedDetections[0], emotion);
        } else {
            updateEmotionUI('neutral', 0);
            videoContainer.classList.remove('fear-effect');
        }
        
        updateFPS();
    }, 100); // roughly 10fps detection to save CPU, but we'll allow video to be smooth
});

// Event Listeners
btnStart.addEventListener('click', startCamera);
btnStop.addEventListener('click', stopCamera);

btnToggleFilters.addEventListener('click', () => {
    filtersEnabled = !filtersEnabled;
    btnToggleFilters.textContent = filtersEnabled ? 'Disable Filters' : 'Enable Filters';
    btnToggleFilters.className = filtersEnabled ? 'btn secondary' : 'btn primary';
});

btnCapture.addEventListener('click', () => {
    if (!video.srcObject) return;
    
    // Create a temporary canvas to composite video and filter overlay
    const captureCanvas = document.createElement('canvas');
    captureCanvas.width = video.videoWidth;
    captureCanvas.height = video.videoHeight;
    const ctx = captureCanvas.getContext('2d');
    
    // Draw video (handle mirroring if needed based on CSS)
    ctx.translate(captureCanvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, captureCanvas.width, captureCanvas.height);
    
    // Reset transform to draw canvas overlay correctly (which is also mirrored in CSS)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Draw filter canvas directly, but we need to mirror it because it's drawn in the same coordinate space 
    // but displayed mirrored via CSS. So for capture, we should mirror it too.
    ctx.translate(captureCanvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(canvas, 0, 0);
    
    // Download image
    const dataUrl = captureCanvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `expression-capture-${Date.now()}.png`;
    link.click();
});

btnFullscreen.addEventListener('click', () => {
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(err => {
            console.error(`Error attempting to enable fullscreen: ${err.message}`);
        });
    } else {
        document.exitFullscreen();
    }
});

// Initialize app
window.addEventListener('load', loadModels);
