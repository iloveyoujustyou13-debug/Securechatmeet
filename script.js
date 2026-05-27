// ==================== CONFIGURATION ====================
// আপনার নতুন সিগনালিং সার্ভার লিংক
const SIGNALING_SERVER = 'https://my-signaling-server-49dv.onrender.com';

const ICE_CONFIG = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
        { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
        { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' }
    ]
};

// DOM Elements
const homeScreen = document.getElementById('homeScreen');
const meetingScreen = document.getElementById('meetingScreen');
const newMeetingBtn = document.getElementById('newMeetingBtn');
const joinMeetingBtn = document.getElementById('joinMeetingBtn');
const meetingCodeInput = document.getElementById('meetingCodeInput');
const leaveMeetingBtn = document.getElementById('leaveMeetingBtn');
const endCallBtn = document.getElementById('endCallBtn');
const micBtn = document.getElementById('micBtn');
const videoBtn = document.getElementById('videoBtn');
const copyLinkBtn = document.getElementById('copyLinkBtn');
const localVideo = document.getElementById('localVideo');
const remoteVideo = document.getElementById('remoteVideo');
const meetingCodeDisplay = document.getElementById('meetingCodeDisplay');
const callStatus = document.getElementById('callStatus');
const toast = document.getElementById('toast');
const loadingModal = document.getElementById('loadingModal');
const signalValue = document.getElementById('signalValue');
const signalStrengthDiv = document.getElementById('signalStrength');

// State
let localStream = null;
let peerConnection = null;
let socket = null;
let currentMeetingCode = null;
let isMuted = false;
let isVideoOff = false;
let signalInterval = null;

// ==================== SECURITY CODE GENERATOR ====================
function generateMeetingCode() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let code = '';
    for (let i = 0; i < 8; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
}

function validateMeetingCode(code) {
    const regex = /^[A-Z0-9]{8}$/i;
    return regex.test(code);
}

// ==================== URL HANDLING (Google Meet Style) ====================
function getMeetingCodeFromURL() {
    const path = window.location.pathname;
    const hash = window.location.hash;
    const search = window.location.search;
    
    if (path.includes('/meet/')) {
        return path.split('/meet/')[1].toUpperCase();
    }
    
    if (hash && hash.length > 1) {
        return hash.substring(1).toUpperCase();
    }
    
    const urlParams = new URLSearchParams(search);
    if (urlParams.has('code')) {
        return urlParams.get('code').toUpperCase();
    }
    
    return null;
}

function updateURLWithMeetingCode(code) {
    const newUrl = `${window.location.origin}/meet/${code}`;
    window.history.pushState({}, '', newUrl);
}

// ==================== LINK SHARING ====================
function getMeetingLink(code) {
    return `${window.location.origin}/meet/${code}`;
}

async function copyMeetingLink() {
    if (currentMeetingCode) {
        const link = getMeetingLink(currentMeetingCode);
        await navigator.clipboard.writeText(link);
        showToast('Meeting link copied! Share with others', 2000);
    }
}

// ==================== UTILITIES ====================
function showToast(msg, duration = 3000) {
    toast.textContent = msg;
    toast.style.opacity = '1';
    setTimeout(() => {
        toast.style.opacity = '0';
    }, duration);
}

function showLoading(show) {
    loadingModal.style.display = show ? 'flex' : 'none';
}

function startSignalMonitor() {
    if (signalInterval) clearInterval(signalInterval);
    
    signalInterval = setInterval(() => {
        if (peerConnection) {
            const iceState = peerConnection.iceConnectionState;
            let strength = 0;
            
            if (iceState === 'connected') {
                strength = Math.floor(Math.random() * 30) + 70;
            } else if (iceState === 'checking') {
                strength = Math.floor(Math.random() * 30) + 40;
            } else if (iceState === 'disconnected' || iceState === 'failed') {
                strength = Math.floor(Math.random() * 40);
            } else {
                strength = Math.floor(Math.random() * 50) + 25;
            }
            
            signalValue.textContent = strength;
            
            signalStrengthDiv.classList.remove('excellent', 'good', 'poor');
            if (strength >= 70) {
                signalStrengthDiv.classList.add('excellent');
            } else if (strength >= 40) {
                signalStrengthDiv.classList.add('good');
            } else {
                signalStrengthDiv.classList.add('poor');
            }
        } else {
            signalValue.textContent = '0';
            signalStrengthDiv.classList.add('poor');
        }
    }, 2000);
}

// ==================== MEDIA FUNCTIONS ====================
async function initCamera() {
    try {
        localStream = await navigator.mediaDevices.getUserMedia({ 
            video: { width: { ideal: 1280 }, height: { ideal: 720 } }, 
            audio: true 
        });
        localVideo.srcObject = localStream;
        return true;
    } catch (err) {
        showToast('Camera access denied!', 3000);
        return false;
    }
}

function toggleMic() {
    if (localStream) {
        const audio = localStream.getAudioTracks()[0];
        if (audio) {
            isMuted = !isMuted;
            audio.enabled = !isMuted;
            if (isMuted) {
                micBtn.classList.add('mic-off');
            } else {
                micBtn.classList.remove('mic-off');
            }
        }
    }
}

function toggleVideo() {
    if (localStream) {
        const video = localStream.getVideoTracks()[0];
        if (video) {
            isVideoOff = !isVideoOff;
            video.enabled = !isVideoOff;
            if (isVideoOff) {
                videoBtn.classList.add('video-off');
            } else {
                videoBtn.classList.remove('video-off');
            }
        }
    }
}

// ==================== WEBRTC ====================
async function createPeerConnection(meetingId) {
    if (peerConnection) peerConnection.close();
    
    peerConnection = new RTCPeerConnection(ICE_CONFIG);
    
    if (localStream) {
        localStream.getTracks().forEach(track => {
            peerConnection.addTrack(track, localStream);
        });
    }
    
    peerConnection.ontrack = (e) => {
        if (e.streams[0]) {
            remoteVideo.srcObject = e.streams[0];
            callStatus.textContent = 'Connected';
            callStatus.style.color = '#4ade80';
            showToast('Connected!', 2000);
            showLoading(false);
        }
    };
    
    peerConnection.onicecandidate = (e) => {
        if (e.candidate) {
            socket.emit('signal', { candidate: e.candidate, room: meetingId });
        }
    };
    
    peerConnection.oniceconnectionstatechange = () => {
        if (peerConnection.iceConnectionState === 'connected') {
            callStatus.textContent = 'Connected';
            callStatus.style.color = '#4ade80';
        } else if (peerConnection.iceConnectionState === 'disconnected') {
            callStatus.textContent = 'Disconnected';
            leaveMeeting();
        } else if (peerConnection.iceConnectionState === 'failed') {
            callStatus.textContent = 'Connection failed';
            leaveMeeting();
        } else if (peerConnection.iceConnectionState === 'checking') {
            callStatus.textContent = 'Connecting...';
            callStatus.style.color = '';
        }
    };
    
    return peerConnection;
}

// ==================== SOCKET CONNECTION ====================
function connectSignaling() {
    socket = io(SIGNALING_SERVER, { 
        transports: ['websocket'],
        reconnection: true,
        reconnectionAttempts: 5
    });
    
    socket.on('connect', () => {
        console.log('Connected to signaling server');
    });
    
    socket.on('connect_error', () => {
        showToast('Cannot connect to server!', 5000);
    });
    
    socket.on('room-created', async (code) => {
        currentMeetingCode = code;
        meetingCodeDisplay.textContent = `Meeting: ${code}`;
        updateURLWithMeetingCode(code);
        
        homeScreen.style.display = 'none';
        meetingScreen.style.display = 'block';
        callStatus.textContent = 'Waiting for others to join...';
        startSignalMonitor();
        showLoading(false);
    });
    
    socket.on('room-joined', async (code) => {
        currentMeetingCode = code;
        meetingCodeDisplay.textContent = `Meeting: ${code}`;
        updateURLWithMeetingCode(code);
        
        homeScreen.style.display = 'none';
        meetingScreen.style.display = 'block';
        callStatus.textContent = 'Connecting...';
        startSignalMonitor();
        
        const pc = await createPeerConnection(code);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('offer', { offer, room: code });
        showLoading(false);
    });
    
    socket.on('room-error', (msg) => {
        showToast(msg, 3000);
        showLoading(false);
    });
    
    socket.on('offer', async (data) => {
        if (!peerConnection) {
            const pc = await createPeerConnection(data.room);
            await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket.emit('answer', { answer, room: data.room });
        }
    });
    
    socket.on('answer', async (data) => {
        if (peerConnection) {
            await peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
        }
    });
    
    socket.on('signal', async (data) => {
        if (peerConnection && data.candidate) {
            await peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
        }
    });
    
    socket.on('partner-left', () => {
        showToast('Participant left the meeting', 3000);
        if (peerConnection) {
            peerConnection.close();
            peerConnection = null;
        }
        remoteVideo.srcObject = null;
        callStatus.textContent = 'Waiting for others to join...';
    });
}

// ==================== MEETING FUNCTIONS ====================
async function createMeeting() {
    if (!socket) {
        showToast('Connecting to server...', 1000);
        return;
    }
    showLoading(true);
    const meetingCode = generateMeetingCode();
    socket.emit('create-room', meetingCode);
}

async function joinMeetingWithCode(code) {
    if (!socket) {
        showToast('Connecting to server...', 1000);
        return;
    }
    const meetingCode = code.toUpperCase();
    if (!validateMeetingCode(meetingCode)) {
        showToast('Invalid meeting code! Use 8 characters (A-Z, 0-9)', 3000);
        return;
    }
    showLoading(true);
    socket.emit('join-room', meetingCode);
}

function joinFromInput() {
    const code = meetingCodeInput.value.trim().toUpperCase();
    if (!code) {
        showToast('Enter a meeting code', 2000);
        return;
    }
    joinMeetingWithCode(code);
}

function leaveMeeting() {
    if (socket && currentMeetingCode) {
        socket.emit('leave-room', currentMeetingCode);
    }
    if (peerConnection) {
        peerConnection.close();
        peerConnection = null;
    }
    remoteVideo.srcObject = null;
    currentMeetingCode = null;
    
    if (signalInterval) {
        clearInterval(signalInterval);
    }
    
    homeScreen.style.display = 'flex';
    meetingScreen.style.display = 'none';
    callStatus.textContent = 'Connecting...';
    meetingCodeInput.value = '';
    
    micBtn.classList.remove('mic-off');
    videoBtn.classList.remove('video-off');
    signalValue.textContent = '0';
    
    window.history.pushState({}, '', window.location.origin);
    
    showToast('Left the meeting', 2000);
    showLoading(false);
}

// ==================== INITIALIZATION ====================
async function init() {
    const hasCamera = await initCamera();
    if (hasCamera) {
        connectSignaling();
    }
    
    newMeetingBtn.onclick = createMeeting;
    joinMeetingBtn.onclick = joinFromInput;
    leaveMeetingBtn.onclick = leaveMeeting;
    endCallBtn.onclick = leaveMeeting;
    micBtn.onclick = toggleMic;
    videoBtn.onclick = toggleVideo;
    copyLinkBtn.onclick = copyMeetingLink;
    
    meetingCodeInput.onkeypress = (e) => {
        if (e.key === 'Enter') joinFromInput();
    };
    
    meetingCodeInput.addEventListener('input', function() {
        this.value = this.value.toUpperCase();
    });
    
    const urlCode = getMeetingCodeFromURL();
    if (urlCode && validateMeetingCode(urlCode)) {
        meetingCodeInput.value = urlCode;
        await joinMeetingWithCode(urlCode);
    }
}

init();

window.onbeforeunload = () => {
    if (localStream) localStream.getTracks().forEach(t => t.stop());
    if (socket) socket.disconnect();
    if (peerConnection) peerConnection.close();
    if (signalInterval) clearInterval(signalInterval);
};
