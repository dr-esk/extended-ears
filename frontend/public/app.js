const SIGNAL_TYPES = {
    SDP: "SDP",
    ANSWER: "answer",
    CANDIDATE: "candidate",
    REGISTER: "register_in_room"
};

const EVENT_TYPES = {
    SIGNAL: "signal",
    READY: "ready"
};

const appState = {
    signalingServer: null,
    signalingServerUrl: null,
    localStream: null,
    wakeLock: null,
    userId: null,
    roomId: null
};

const register = document.getElementById("registerButton");
const clearActivity = document.getElementById("clearActivityButton");
const getStatus = document.getElementById("getStatus");
const activityList = document.getElementById("activityList");
const userIdInput = document.getElementById('userId');
const roomInput = document.getElementById('roomId');
const connectionList = document.getElementById('peerConnectionList');
const addConnectionButton = document.getElementById('addConnectionButton');
const signalingIp = document.getElementById('signalingIp');
const autoGainControlToggle = document.getElementById('autoGainControl');
const echoCancellationToggle = document.getElementById('echoCancellation');
const noiseSuppressionToggle = document.getElementById('noiseSuppression');
const twoWayToggle = document.getElementById('twoWay');

signalingIp.value = window.location.hostname;

const configuration = {
    'iceServers': [{
        'urls': ['stun:stun.l.google.com:19302']
    }]
};

const audioConfig = {
    autoGainControl: false,
    channelCount: 2,
    echoCancellation: false,
    latency: 0,
    noiseSuppression: false,
    sampleRate: 48000,
    sampleSize: 16,
    volume: 5.5
}

const peerConnections = new Map();

activityList.innerHTML = '';
roomInput.value = "room1";

autoGainControlToggle.checked = audioConfig.autoGainControl;
echoCancellationToggle.checked = audioConfig.echoCancellation;
noiseSuppressionToggle.checked = audioConfig.noiseSuppression;
twoWayToggle.checked = true;

autoGainControlToggle.addEventListener('change', handleToggleChange);
echoCancellationToggle.addEventListener('change', handleToggleChange);
noiseSuppressionToggle.addEventListener('change', handleToggleChange);
twoWayToggle.addEventListener('change', () => {
    updateActivityList('Two way toggle changed ' + twoWayToggle.checked);
});

function handleToggleChange(event) {
    const setting = event.target.id;
    const value = event.target.checked;

    if (audioConfig.hasOwnProperty(setting)) {
        audioConfig[setting] = value;
    }

    updateActivityList('Audio config updated: ' + JSON.stringify(audioConfig));
}

clearActivity.addEventListener('click', () => {
    activityList.innerHTML = '';
});

getStatus.addEventListener('click', () => {

    if (peerConnections.size == 0) {
        updateActivityList('No connections.');
        return;
    }
    peerConnections.forEach(pc => {
        pc.getStats().then((stats) => {
            stats.forEach((report) => {

                if (report.type === 'inbound-rtp' && report.kind === 'audio') {

                    if (report.bytesReceived > 0) {
                        updateActivityList('Audio is being received from ID: ' + pc._id);
                    } else {
                        updateActivityList('No audio is being received from ID: ' + pc._id);
                    }
                }

                if (report.type === 'outbound-rtp' && report.kind === 'audio') {
                    if (report.bytesSent > 0) {
                        updateActivityList('Audio is being sent to id: ' + pc._id);
                    } else {
                        updateActivityList('No audio is being sent to id: ' + pc._id);
                    }
                }
            });
        });
    })
});

register.addEventListener('click', async () => {
    appState.signalingServerUrl = "ws://" + signalingIp.value + "/ws/";
    if (!appState.localStream) {
        appState.localStream = await navigator.mediaDevices.getUserMedia({ audio: audioConfig });
    }
    if (userIdInput.value && roomInput.value) {
        appState.userId = userIdInput.value;
        appState.roomId = roomInput.value;
        connect();
    }
    else {
        updateActivityList("Both Your ID and Room ID are needed. Check the fields and connect again.");
    }

});

addConnectionButton.addEventListener('click', () => {
    const connectionElement = buildConnectionWidget(null);
    connectionList.appendChild(connectionElement);
});

function connect() {
    if (!appState.signalingServer) {
        appState.signalingServer = new WebSocket(appState.signalingServerUrl);
    }
    else {
        updateActivityList("Already connected to the signaling server");
        return;
    }

    appState.signalingServer.onopen = () => {

        updateActivityList("Connected to the signaling server.");
        sendDebbugerLog(appState.userId, "signalingServer", "Connected to the signaling server.");

        const payload = JSON.stringify({
            event: EVENT_TYPES.READY,
            type: SIGNAL_TYPES.REGISTER,
            data: "",
            from: appState.userId,
            to: "",
            room: appState.roomId
        });

        appState.signalingServer.send(payload);
    };

    appState.signalingServer.onerror = (error) => {
        updateActivityList("Signaling server error. ID:" + appState.userId + " error:", error);
        appState.signalingServer = null;
        updateActivityList("Reconnect to signaling server.");
    };

    appState.signalingServer.onmessage = (payload) => {
        const message = JSON.parse(payload.data);
        sendDebbugerLog(appState.userId, "", "Received Signaling message");
        if (message.from == appState.userId) {
            return;
        }

        updateActivityList("ID: " + appState.userId + " recevied a signaling message from: " + message.from);

        switch (message.type) {
            case SIGNAL_TYPES.SDP:
                handleOffer(message);
                break;
            case SIGNAL_TYPES.ANSWER:
                handleAnswer(message);
                break;
            case SIGNAL_TYPES.CANDIDATE:
                handleCandidate(message);
                break;
            default:
                console.log("Unknown message type:", message);
                break;
        }
    };

    appState.signalingServer.onclose = (event) => {
        updateActivityList(`WebSocket closed: ${event.code} ${event.reason}`);
        if (event.code !== 1000) {
            setTimeout(connect, 1000);
        }
    }
}

async function initiatePeerConnection(targetId) {

    let pc = peerConnections.get(targetId);

    if (pc == null) {
        pc = createPeerConnection(targetId);
        peerConnections.set(targetId, pc);
    }

    let track = appState.localStream.getTracks()[0];

    if (!track) {
        updateActivityList("Error: No audio track to send.");
        return;
    }

    pc.addTrack(track, appState.localStream);
    sendDebbugerLog(appState.userId, "", "Added audio to be sent to targetId" + targetId);
    updateActivityList("Added audio to be sent to targetId" + targetId + ". Track: " + JSON.stringify(track));
    try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        const payload = JSON.stringify({
            event: EVENT_TYPES.SIGNAL,
            type: SIGNAL_TYPES.SDP,
            data: pc.localDescription.sdp,
            from: appState.userId,
            to: pc._id,
            room: appState.roomId
        });

        updateActivityList("Sendind offer from:" + appState.userId + " with SDP offer payload: " + JSON.stringify(payload));
        sendDebbugerLog(appState.userId, "signalingServer", "Sendind SDP offer to " + targetId);
        appState.signalingServer.send(payload);
        requestWakeLock();
    } catch (error) {
        updateActivityList(`Failed to create offer for ${targetId}: ${error.message}`);
    }
}

async function handleOffer(msg) {
    updateActivityList("Received offer signaling message from: " + msg.from + " on ID:" + appState.userId);
    sendDebbugerLog(appState.userId, "", "Received SDP offer from " + msg.from);

    let pc = peerConnections.get(msg.from);

    if (!pc) {
        updateActivityList("Peer connection was null, creating a new one...");
        const connectionElement = buildConnectionWidget(createPeerConnection(msg.from));
        connectionList.appendChild(connectionElement);
        pc = peerConnections.get(msg.from);
        pc.widget = connectionElement;
    }

    await pc.setRemoteDescription(new RTCSessionDescription({ type: "offer", sdp: msg.data }));

    const answer = await pc.createAnswer();

    await pc.setLocalDescription(answer);

    const payload = JSON.stringify({
        event: EVENT_TYPES.SIGNAL,
        type: SIGNAL_TYPES.ANSWER,
        data: answer.sdp,
        from: appState.userId,
        to: msg.from,
        room: appState.roomId
    });

    sendDebbugerLog(appState.userId, "signalingServer", "Sending answer to offer from " + msg.from);
    appState.signalingServer.send(payload);

    updateActivityList("Sent response from:" + appState.userId + " to room:" + appState.roomId + " to id " + msg.from + " via signaling server");
}

async function handleAnswer(message) {
    let pc = peerConnections.get(message.from);

    sendDebbugerLog(appState.userId, "", "Handling answer from " + message.from);

    if (!pc) {
        updateActivityList("Handling signaling message answer from: " + message.from + " pc is null!");
        sendDebbugerLog(appState.userId, "", "Error in handlinging answer from " + message.from + " Peer connection is null");
        return;
    }

    updateActivityList("Handling signaling message answer from: " + message.from + " to:" + appState.userId + " message:" + JSON.stringify(message));

    await pc.setRemoteDescription(new RTCSessionDescription({
        type: "answer",
        sdp: message.data
    }));

    sendDebbugerLog(appState.userId, "", "setRemoteDescription with payload from " + message.from);

    updateActivityList("setRemoteDescription with payload from:" + appState.userId + " sdp payload is:" + JSON.stringify(message.data));
}

function createPeerConnection(targetId) {

    const pc = new RTCPeerConnection(configuration);
    pc._id = targetId;

    sendDebbugerLog(appState.userId, "", "Created peer connection with target " + targetId);
    updateActivityList("Created peer connection object on ID:" + appState.userId);

    pc.ondatachannel = (event) => {
        updateActivityList("Datachannel event called for id:" + appState.userId + " event channel:" + JSON.stringify(event.channel));
    }

    pc.onicegatheringstatechange = (event) => {
        updateActivityList("ICE gathering state for ID:" + appState.userId, " gathering state: " + JSON.stringify(event.target.iceConnectionState));
        sendDebbugerLog(appState.userId, "", "On ICE gathering state callback called " + targetId);
    };

    pc.onconnectionstatechange = (event) => {
        updateActivityList("Connection state change for ID:" + appState.userId + " connection state:" + JSON.stringify(pc.connectionState) + " event:", event);
        if (pc.connectionState === 'connected') {
            updateActivityList("Peer connection at" + appState.userId + "is:");
            updateActivityList("-- peer connection currentLocalDescription:" + JSON.stringify(pc.currentLocalDescription));
            updateActivityList("-- peer connection currentRemoteDescription:" + JSON.stringify(pc.currentRemoteDescription));
            updateActivityList("-- peer connection localDescription:" + JSON.stringify(pc.localDescription));
            updateActivityList("-- peer connection remoteDescription:" + JSON.stringify(pc.remoteDescription));
            sendDebbugerLog(appState.userId, targetId, "Peer connection establsihed with " + targetId);
            let isOutgoingAudio = false;
            pc.getStats().then((stats) => {
                updateActivityList("PC stats " + stats);
                stats.forEach((report) => {
                    if (report.type === 'outbound-rtp' && report.kind === 'audio') {
                        sendDebbugerLog(appState.userId, "", "Already sending audio back to " + pc._id);
                        updateActivityList("Already sending audio back.");
                        isOutgoingAudio = true;
                    }
                });
                if (!isOutgoingAudio && twoWayToggle.checked) {
                    updateActivityList("No audio is being sent, ready to send it.");
                    sendDebbugerLog(appState.userId, "", "TwoWay toggeled, starting reciprocal connection with " + pc._id);
                    initiatePeerConnection(pc._id);
                }
            });
        }
        if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
            updateActivityList(`Connection with ${pc._id} lost.`);
            sendDebbugerLog(appState.userId, pc._id, `Connection with ${pc._id} lost.`);
            pc.close();

            if (pc.widget) {
                connectionList.removeChild(pc.widget);
            }

            updateActivityList(`Peer connections size before remove ${peerConnections.size}.`);
            peerConnections.delete(pc._id);
            updateActivityList(`Peer connections size after remove ${peerConnections.size}.`);

            if (peerConnections.size === 0) {
                releaseWakeLock();
            }
        }
    };

    pc.oniceconnectionstatechange = () => {
        updateActivityList("ICE Connection state change for ID: " + appState.userId, " state: " + JSON.stringify(pc.iceConnectionState));
        sendDebbugerLog(appState.userId, "", "ICE Connection state change for ID: " + appState.userId, " state: " + JSON.stringify(pc.iceConnectionState));
    };

    pc.onicecandidateerror = (event) => {
        updateActivityList('ICE candidate error:' + JSON.stringify(event.error));
    };

    pc.onsignalingstatechange = (event) => {
        updateActivityList("On Signaling state change:" + pc.signalingState);
    };

    pc.onicecandidate = (event) => {
        sendDebbugerLog(appState.userId, "", "Received ICE candidate");
        updateActivityList("Peer connection onIceCandidate at ID:" + appState.userId + " ICE candidate received:" + JSON.stringify(event.candidate));
        if (event.candidate) {
            updateActivityList("onIceCandidate with candidate confirmed at ID:" + appState.userId);
            sendDebbugerLog(appState.userId, "signalingServer", "Sent ICE candidate to " + pc._id);
            appState.signalingServer.send(JSON.stringify({
                event: EVENT_TYPES.SIGNAL,
                type: SIGNAL_TYPES.CANDIDATE,
                data: JSON.stringify(event.candidate),
                from: appState.userId,
                to: pc._id,
                room: appState.roomId
            }));
            updateActivityList("ICE candidate sent via signaling message sent from:" + appState.userId + " to room:" + appState.roomId + "to id " + pc._id + " Candidate payload:" + JSON.stringify(event.candidate));
        }
        else {
            updateActivityList("onIceCandidate with candidate event.candidate was null:" + JSON.stringify(event.candidate));
            sendDebbugerLog(appState.userId, "", "Received ICE candidate that is NULL");
        }
    };

    pc.ontrack = (event) => {
        if (event.track.kind === "audio" && event.track.readyState === "live") {
            let existingElement = pc.widget;

            if (existingElement == null) {
                updateActivityList("Audio track has no corresponding place, fail.");
                return;
            }

            sendDebbugerLog(appState.userId, "", "Received Audio track from " + pc._id);
            updateActivityList("Received Audio track from " + pc._id);
            const remoteAudio = document.createElement("audio");
            remoteAudio.controls = true;
            remoteAudio.autoplay = true;

            const newStream = new MediaStream();
            newStream.addTrack(event.track);

            remoteAudio.srcObject = newStream;

            existingElement.appendChild(remoteAudio);
            requestWakeLock();
        }
        else {
            updateActivityList("Received bad track at ID:" + appState.userId + " track kind:" + JSON.stringify(event.track.kind));
        }
    };

    pc.onnegotiationneeded = (event) => {
        updateActivityList("ICE negotiation needed, ID:" + appState.userId);
        sendDebbugerLog(appState.userId, "", "ICE negotiation needed with " + pc._id);
    }

    return pc;
}

async function handleCandidate(msg) {

    updateActivityList("Received candidate at ID:" + appState.userId + " from: " + msg.from + " and data:" + JSON.stringify(msg.data));
    sendDebbugerLog(appState.userId, "", "Received candidate at ID: " + appState.userId);

    if (peerConnections.get(msg.from) && msg.data) {
        await peerConnections.get(msg.from).addIceCandidate(new RTCIceCandidate(JSON.parse(msg.data)));
        sendDebbugerLog(appState.userId, "", "Added ICE candidate on connection with :" + msg.from);
        updateActivityList("Added ICE candidate from id:" + appState.userId + " on peer connection object with data: " + JSON.stringify(msg.data));
    }
    else if (!peerConnections.get(msg.from)) {
        updateActivityList("No peer connection object in the set " + msg.from);
        return;
    }
}

function buildConnectionWidget(peerConnection) {

    const connectionElement = document.createElement('div');
    connectionElement.classList.add('peer-connection-item');

    const peerIdInput = document.createElement('input');
    let peerID = peerIdInput.value;
    peerIdInput.type = 'text';
    peerIdInput.placeholder = "Peer ID";
    connectionElement.appendChild(peerIdInput);

    if (!peerConnection) {
        const startCallButton = document.createElement('button');
        startCallButton.textContent = 'Connect';
        startCallButton.addEventListener('click', async () => {
            peerID = peerIdInput.value;

            if (peerID && !peerConnection) {
                initiatePeerConnection(peerID);
                if (peerConnection == null) {
                    peerConnection = peerConnections.get(peerID);
                }
                connectionElement.id = peerID;
                connectionStatusElement.textContent = 'Connected';
                connectedTo.textContent = peerID;
                peerConnection.widget = connectionElement;
            }
            else if (peerID) {
                updateActivityList("Already connected to id: " + peerID);
            }
            else {
                updateActivityList("Peer ID missing");
            }
        });

        connectionElement.appendChild(startCallButton);
    }

    const hangUpButton = document.createElement('button');
    hangUpButton.textContent = 'Disconnect';
    hangUpButton.addEventListener('click', async () => {
        if (peerConnection == null) {
            updateActivityList("Nothing to disconnect");
        }
        else {
            peerConnections.delete(peerConnection._id);
            peerConnection.close();
            peerConnection = null;
            connectionList.removeChild(connectionElement);
            await releaseWakeLock();
        }
    });
    connectionElement.appendChild(hangUpButton);

    const connectedTo = document.createElement('div');
    connectedTo.classList.add('peer-connection-id');
    connectedTo.textContent = '--';
    connectionElement.appendChild(connectedTo);

    const connectionStatusElement = document.createElement('div');
    connectionStatusElement.classList.add('peer-connection-status');
    connectionStatusElement.textContent = '--';
    connectionElement.appendChild(connectionStatusElement);

    if (peerConnection != null) {
        peerConnections.set(peerConnection._id, peerConnection);
        peerID = peerConnection._id;
        peerIdInput.value = peerConnection._id;
        connectedTo.textContent = peerConnection._id;
        connectionStatusElement.textContent = 'Connected';
        connectionElement.id = peerConnection._id;
        sendDebbugerLog(appState.userId, "", "Widget set to Connected on a connection with :" + peerID);
    }

    if (peerID) {
        if (peerConnection != null && peerConnection.widget == null) {
            peerConnection.widget = connectionElement;
        }
    }
    return connectionElement;
}

function getCurrentTimestamp() {
    const now = new Date();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    const milliseconds = String(now.getMilliseconds()).padStart(3, '0');

    return `${hours}:${minutes}:${seconds}.${milliseconds}`;
}

function updateActivityList(message) {
    const listItem = document.createElement('li');
    listItem.textContent = getCurrentTimestamp() + " -- " + message;
    activityList.appendChild(listItem);
}

async function requestWakeLock() {
    if (!appState.wakeLock) {
        try {
            appState.wakeLock = await navigator.wakeLock.request('screen');
            updateActivityList('Screen Wake Lock is active!');

            appState.wakeLock.addEventListener('release', () => {
                updateActivityList('Screen Wake Lock was released.');
            });
        } catch (err) {
            console.error(`${err.name}, ${err.message}`);
        }
    }
};

async function releaseWakeLock() {
    if (appState.wakeLock !== null) {
        await appState.wakeLock.release();
        appState.wakeLock = null;
    }
}


function sendDebbugerLog(from, target, message) {
    const timestamp = new Date().toISOString();
    const logEntry = {
        source: from,
        target: target,
        timestamp: timestamp,
        message: message,
        room: appState.roomId
    };
    if (appState.signalingServer && appState.signalingServer.readyState === WebSocket.OPEN) {
        appState.signalingServer.send(JSON.stringify({
            event: "log",
            data: logEntry
        }));
    }
}