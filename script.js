// ==================== CONFIGURATION ====================
const SIGNALING_SERVER = 'https://my-signaling-server-49dv.onrender.com';

// ফাস্ট STUN/TURN সার্ভার (optimized)
const ICE_CONFIG = {
    iceServers: [
        { urls: 'stun:stun.cloudflare.com:3478' },
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
        {
            urls: 'turn:openrelay.metered.ca:80',
            username: 'openrelayproject',
            credential: 'openrelayproject'
        },
        {
            urls: 'turn:openrelay.metered.ca:443',
            username: 'openrelayproject',
            credential: 'openrelayproject'
        }
    ],
    iceCandidatePoolSize: 10,  // ফাস্ট কানেকশনের জন্য
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require'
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

let localStream = null;
let peerConnection = null;
let socket = null;
let currentMeetingCode = null;
let isMuted = false;
let isVideoOff = false;
let signalInterval = null;
let isCreatingOffer = false;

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

function getMeetingCodeFromURL() {
    const path = window.location.pathname;
    if (path.includes('/meet/')) {
        return path.split('/meet/')[1].toUpperCase();
    }
    return null;
}

function updateURLWithMeetingCode(code) {
    const newUrl = `${window.location.origin}/meet/${code}`;
    window.history.pushState({}, '', newUrl);
}

function getMeetingLink(code) {
    return `${window.location.origin}/meet/${code}`;
}

async function copyMeetingLink() {
    if (currentMeetingCode) {
        const link = getMeetingLink(currentMeetingCode);
        await navigator.clipboard.writeText(link);
        showToast('Meeting link copied!', 1500);
    }
}

function showToast(msg, duration = 2000) {
    toast.textContent = msg;
    toast.style.opacity = '1';
    setTimeout(() => {
        toast.style.opacity = '0';
    }, duration);
}

function showLoading(show) {
    loadingModal.style.display = show ? 'flex' : 'none';
}

// Fast Signal Monitor
function startSignalMonitor() {
    if (signalInterval) clearInterval(signalInterval);
    
    signalInterval = setInterval(() => {
        if (peerConnection) {
            const iceState = peerConnection.iceConnectionState;
            let strength = 0;
            
            if (iceState === 'connected') {
                strength = Math.floor(Math.random() * 30) + 70;
                callStatus.textContent = 'Connected';
                callStatus.style.color = '#4ade80';
            } else if (iceState === 'checking') {
                strength = Math.floor(Math.random() * 30) + 40;
                callStatus.textContent = 'Connecting...';
                callStatus.style.color = '#fbbf24';
            } else if (iceState === 'disconnected') {
                strength = Math.floor(Math.random() * 20) + 10;
                callStatus.textContent = 'Reconnecting...';
                callStatus.style.color = '#ef4444';
            } else if (iceState === 'failed') {
                strength = 0;
                callStatus.textContent = 'Connection failed';
                callStatus.style.color = '#ef4444';
            } else {
                strength = Math.floor(Math.random() * 40) + 20;
            }
            
            signalValue.textContent = strength;
            signalStrengthDiv.classList.remove('excellent', 'good', 'poor');
            if (strength >= 70) signalStrengthDiv.classList.add('excellent');
            else if (strength >= 40) signalStrengthDiv.classList.add('good');
            else signalStrengthDiv.classList.add('poor');
        } else {
            if (currentMeetingCode) {
                signalValue.textContent = '0';
                signalStrengthDiv.classList.add('poor');
                callStatus.textContent = 'Waiting for participant...';
                callStatus.style.color = '#fbbf24';
            }
        }
    }, 1000);
}

async function initCamera() {
    try {
        localStream = await navigator.mediaDevices.getUserMedia({ 
            video: true, 
            audio: true 
        });
        localVideo.srcObject = localStream;
        showToast('Camera ready!', 1500);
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
            if (isMuted) micBtn.classList.add('mic-off');
            else micBtn.classList.remove('mic-off');
        }
    }
}

function toggleVideo() {
    if (localStream) {
        const video = localStream.getVideoTracks()[0];
        if (video) {
            isVideoOff = !isVideoOff;
            video.enabled = !isVideoOff;
            if (isVideoOff) videoBtn.classList.add('video-off');
            else videoBtn.classList.remove('video-off');
        }
    }
}

// Fast Peer Connection with pre-caching
async function createPeerConnection(meetingId, isCreator = false) {
    if (peerConnection) {
        peerConnection.close();
    }
    
    peerConnection = new RTCPeerConnection(ICE_CONFIG);
    
    // Add local tracks
    if (localStream) {
        localStream.getTracks().forEach(track => {
            peerConnection.addTrack(track, localStream);
        });
    }
    
    // Handle remote stream
    peerConnection.ontrack = (e) => {
        if (e.streams[0]) {
            remoteVideo.srcObject = e.streams[0];
            showToast('Connected!', 1500);
            showLoading(false);
        }
    };
    
    // Handle ICE candidates
    peerConnection.onicecandidate = (e) => {
        if (e.candidate) {
            socket.emit('signal', { candidate: e.candidate, room: meetingId });
        }
    };
    
    peerConnection.oniceconnectionstatechange = () => {
        console.log('ICE State:', peerConnection.iceConnectionState);
        if (peerConnection.iceConnectionState === 'connected') {
            callStatus.textContent = 'Connected';
            callStatus.style.color = '#4ade80';
        } else if (peerConnection.iceConnectionState === 'failed') {
            callStatus.textContent = 'Connection failed';
            showToast('Connection failed, try again', 2000);
        }
    };
    
    // Pre-gather ICE candidates (faster connection)
    if (isCreator) {
        const offer = await peerConnection.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: true
        });
        await peerConnection.setLocalDescription(offer);
        socket.emit('offer', { offer, room: meetingId });
        isCreatingOffer = true;
    }
    
    return peerConnection;
}

function connectSignaling() {
    socket = io(SIGNALING_SERVER, { 
        transports: ['websocket'],
        reconnection: true,
        reconnectionAttempts: 10,
        timeout: 10000
    });
    
    socket.on('connect', () => {
        console.log('✅ Connected to signaling server');
        showToast('Connected!', 1000);
    });
    
    socket.on('connect_error', () => {
        showToast('Server connecting...', 2000);
    });
    
    socket.on('room-created', async (code) => {
        console.log('📁 Room created:', code);
        currentMeetingCode = code;
        meetingCodeDisplay.textContent = `Meeting: ${code}`;
        updateURLWithMeetingCode(code);
        
        homeScreen.style.display = 'none';
        meetingScreen.style.display = 'block';
        callStatus.textContent = 'Waiting for participant...';
        startSignalMonitor();
        showLoading(false);
        
        // Pre-create peer connection
        await createPeerConnection(code, true);
    });
    
    socket.on('room-joined', async (code) => {
        console.log('👤 Room joined:', code);
        currentMeetingCode = code;
        meetingCodeDisplay.textContent = `Meeting: ${code}`;
        updateURLWithMeetingCode(code);
        
        homeScreen.style.display = 'none';
        meetingScreen.style.display = 'block';
        callStatus.textContent = 'Connecting...';
        startSignalMonitor();
        
        // Create connection and send offer
        const pc = await createPeerConnection(code, true);
        showLoading(false);
    });
    
    socket.on('room-error', (msg) => {
        showToast(msg, 3000);
        showLoading(false);
    });
    
    socket.on('offer', async (data) => {
        if (!peerConnection) {
            const pc = await createPeerConnection(data.room, false);
            await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket.emit('answer', { answer, room: data.room });
        } else if (peerConnection && !isCreatingOffer) {
            await peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));
            const answer = await peerConnection.createAnswer();
            await peerConnection.setLocalDescription(answer);
            socket.emit('answer', { answer, room: data.room });
        }
    });
    
    socket.on('answer', async (data) => {
        if (peerConnection && peerConnection.signalingState === 'have-local-offer') {
            await peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
        }
    });
    
    socket.on('signal', async (data) => {
        if (peerConnection && data.candidate) {
            try {
                await peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
            } catch (e) {
                console.log('ICE add error:', e);
            }
        }
    });
    
    socket.on('partner-left', () => {
        showToast('Participant left', 2000);
        if (peerConnection) {
            peerConnection.close();
            peerConnection = null;
        }
        remoteVideo.srcObject = null;
        callStatus.textContent = 'Waiting for participant...';
        signalValue.textContent = '0';
        isCreatingOffer = false;
        
        // Re-create connection for next participant
        if (currentMeetingCode) {
            setTimeout(async () => {
                await createPeerConnection(currentMeetingCode, true);
            }, 500);
        }
    });
}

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
        showToast('Invalid code! Use 8 characters', 2000);
        return;
    }
    showLoading(true);
    socket.emit('join-room', meetingCode);
}

function joinFromInput() {
    const code = meetingCodeInput.value.trim().toUpperCase();
    if (!code) {
        showToast('Enter meeting code', 2000);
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
    isCreatingOffer = false;
    
    if (signalInterval) clearInterval(signalInterval);
    
    homeScreen.style.display = 'flex';
    meetingScreen.style.display = 'none';
    meetingCodeInput.value = '';
    micBtn.classList.remove('mic-off');
    videoBtn.classList.remove('video-off');
    signalValue.textContent = '0';
    
    window.history.pushState({}, '', window.location.origin);
    showToast('Left meeting', 1500);
    showLoading(false);
}

async function init() {
    const hasCamera = await initCamera();
    if (hasCamera) connectSignaling();
    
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
