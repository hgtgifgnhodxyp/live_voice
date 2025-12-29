// DOM Elements
const startBtn = document.getElementById('start-btn');
const setupPanel = document.getElementById('setup-panel');
const connectionPanel = document.getElementById('connection-panel');
const statusText = document.getElementById('status-text');
const statusDot = document.querySelector('.dot');
const linkContainer = document.getElementById('link-container');
const shareLinkInput = document.getElementById('share-link');
const copyBtn = document.getElementById('copy-btn');
const timerDisplay = document.getElementById('timer');
const endBtn = document.getElementById('end-btn');
const muteBtn = document.getElementById('mute-btn');

// State
let peer;
let currentCall;
let localStream;
let callTimer;
let seconds = 0;
let isMuted = false;

// Check for target peer ID in URL hash
const targetPeerId = window.location.hash.substring(1);

function updateUIState(state) {
    if (state === 'ready_to_join') {
        startBtn.textContent = 'Join Connection';
        document.querySelector('h1').innerHTML = 'Ready to<br>Connect.';
        document.querySelector('.subtitle').textContent = 'Click below to start the secure audio stream.';
    } else if (state === 'connecting') {
        setupPanel.classList.add('hidden');
        connectionPanel.classList.remove('hidden');
        statusText.textContent = 'Establishing secure handshake...';
    } else if (state === 'waiting') {
        setupPanel.classList.add('hidden');
        connectionPanel.classList.remove('hidden');
        linkContainer.classList.remove('hidden');
        statusText.textContent = 'Waiting for peer...';
    } else if (state === 'connected') {
        statusText.textContent = 'Connected. Audio Encrypted.';
        statusDot.classList.remove('blinking');
        statusDot.classList.add('connected');
        linkContainer.classList.add('hidden'); // Hide link once connected
        document.getElementById('controls').classList.remove('hidden');
        startTimer();
    } else if (state === 'disconnected') {
        statusText.textContent = 'Call Ended';
        statusDot.classList.remove('connected');
        statusDot.classList.add('error');
        stopTimer();
        setTimeout(() => location.reload(), 2000);
    }
}

// Initial State Check
if (targetPeerId) {
    updateUIState('ready_to_join');
}

// Event Listeners
startBtn.addEventListener('click', initializeApp);
copyBtn.addEventListener('click', () => {
    shareLinkInput.select();
    document.execCommand('copy');
    copyBtn.textContent = 'Copied!';
    setTimeout(() => copyBtn.textContent = 'Copy', 2000);
});

endBtn.addEventListener('click', endCall);
muteBtn.addEventListener('click', toggleMute);

async function initializeApp() {
    try {
        updateUIState('connecting');

        // Get Audio Stream with voice optimizations
        localStream = await navigator.mediaDevices.getUserMedia({
            audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true
            }
        });

        // Initialize PeerJS with robust ICE servers for NAT traversal
        peer = new Peer({
            config: {
                iceServers: [
                    // Standard Google STUN servers (good for most simple NATs)
                    { urls: 'stun:stun.l.google.com:19302' },
                    { urls: 'stun:stun1.l.google.com:19302' },
                    { urls: 'stun:stun2.l.google.com:19302' },
                    { urls: 'stun:stun3.l.google.com:19302' },
                    { urls: 'stun:stun4.l.google.com:19302' },

                    // Open Relay Project (Free TURN server for testing/demos)
                    // This helps bypass symmetric NATs and double NATs
                    {
                        urls: "turn:openrelay.metered.ca:80",
                        username: "openrelayproject",
                        credential: "openrelayproject"
                    },
                    {
                        urls: "turn:openrelay.metered.ca:443",
                        username: "openrelayproject",
                        credential: "openrelayproject"
                    },
                    {
                        urls: "turn:openrelay.metered.ca:443?transport=tcp",
                        username: "openrelayproject",
                        credential: "openrelayproject"
                    }
                ],
                sdpSemantics: 'unified-plan'
            },
            debug: 2 // Print errors and warnings
        });

        peer.on('open', (id) => {
            console.log('My peer ID is: ' + id);

            if (targetPeerId) {
                // We are the caller
                connectToPeer(targetPeerId);
            } else {
                // We are the host
                updateUIState('waiting');
                const link = `${window.location.origin}${window.location.pathname}#${id}`;
                shareLinkInput.value = link;
                history.replaceState(null, null, `#${id}`); // Optional: puts own ID in URL but might confuse refresh behavior. Better to just keep it clean or use the link box.
                // Actually, for the host, showing it in the box is enough.
            }
        });

        peer.on('call', (call) => {
            // We are receiving a call
            // Answer automatically since user already clicked "Start" and gave permission
            console.log('Receiving call...');
            call.answer(localStream);
            handleCall(call);
        });

        peer.on('error', (err) => {
            console.error(err);
            statusText.textContent = 'Connection Error: ' + err.type;
            statusDot.classList.add('error');
        });

    } catch (err) {
        console.error('Failed to get local stream', err);
        statusText.textContent = 'Error: Microphone access denied.';
        statusDot.classList.add('error');
    }
}

function connectToPeer(id) {
    statusText.textContent = 'Calling peer...';
    const call = peer.call(id, localStream);
    handleCall(call);
}

function handleCall(call) {
    currentCall = call;

    call.on('stream', (remoteStream) => {
        console.log('Stream received');
        playAudio(remoteStream);
        updateUIState('connected');
    });

    call.on('close', () => {
        updateUIState('disconnected');
    });
}

function playAudio(stream) {
    console.log('Attempting to play audio stream', stream);

    // Check if stream has audio tracks
    const audioTracks = stream.getAudioTracks();
    console.log('Audio tracks found:', audioTracks.length);

    if (audioTracks.length === 0) {
        console.warn('No audio tracks in remote stream!');
        return;
    }

    const audio = document.getElementById('remote-audio');

    // Only update if it's a new stream to prevent resetting normal playback
    if (audio.srcObject !== stream) {
        audio.srcObject = stream;

        const playPromise = audio.play();

        if (playPromise !== undefined) {
            playPromise.then(() => {
                console.log('Audio playing successfully');
            }).catch(error => {
                console.error('Playback failed:', error);

                // Fallback: show a "Play" button if autoplay is blocked
                // For now, retry or log. The user interaction should have covered this.
                statusText.textContent = 'Tap to Unmute/Play';
                document.body.addEventListener('click', () => {
                    audio.play();
                    statusText.textContent = 'Connected. Audio Encrypted.';
                }, { once: true });
            });
        }
    }
}

function startTimer() {
    clearInterval(callTimer);
    seconds = 0;
    callTimer = setInterval(() => {
        seconds++;
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        timerDisplay.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }, 1000);
}

function stopTimer() {
    clearInterval(callTimer);
}

function endCall() {
    if (currentCall) currentCall.close();
    if (peer) peer.destroy();
    updateUIState('disconnected');
}

function toggleMute() {
    if (localStream) {
        const audioTrack = localStream.getAudioTracks()[0];
        isMuted = !isMuted;
        audioTrack.enabled = !isMuted;

        muteBtn.classList.toggle('active', isMuted);
        muteBtn.querySelector('.material-icons').textContent = isMuted ? 'mic_off' : 'mic';
        muteBtn.style.color = isMuted ? '#d93025' : ''; // Visual feedback
    }
}
