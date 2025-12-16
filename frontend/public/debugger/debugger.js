import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs';

const roomInput = document.getElementById('roomInput');
const getLogsButton = document.getElementById('getLogsButton');
const mermaidDiv = document.querySelector(".mermaid");

const WEBSOCKET_URL = "ws://" + window.location.hostname + "/ws/";

const signalingServer = new WebSocket(WEBSOCKET_URL);
let mermaidSyntax = "";

signalingServer.onopen = () => {
    getLogsButton.disabled = false;
};

signalingServer.onclose = () => {
    getLogsButton.disabled = true;
};

signalingServer.onmessage = (event) => {
    try {
        const logs = JSON.parse(event.data);
        if (Array.isArray(logs)) {
            generateDiagramFromLogs(logs);
        } else {
            mermaidDiv.innerHTML = "Error: bad data.";
        }
    } catch (e) {
        mermaidDiv.innerHTML = "Error:" + e;
    }
};
copyLogsButton.addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(mermaidSyntax);
    } catch (err) {
        alert("Failed to copy to clipboard " + err);
    }
});

getLogsButton.addEventListener('click', () => {
    const roomId = roomInput.value.trim();
    if (!roomId) {
        alert("Please enter a Room ID.");
        return;
    }
    if (signalingServer.readyState === WebSocket.OPEN) {
        const requestMessage = {
            event: "getlogs",
            room: roomId
        };
        signalingServer.send(JSON.stringify(requestMessage));
        mermaidDiv.innerHTML = "Fetching logs...";
    } else {
        alert("Not connected to the signaling server. Please refresh.");
    }
});

function generateDiagramFromLogs(logs) {
    if (logs.length === 0) {
        mermaidDiv.innerHTML = "No data";
        return;
    }

    logs.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    const participants = new Set();
    logs.forEach(log => {
        if (log.source) participants.add(log.source);
        if (log.target) participants.add(log.target);
    });

    if (participants.size === 0) {
        mermaidDiv.innerHTML = "No source or target in logs";
        return;
    }

    mermaidSyntax = "sequenceDiagram\n";
    participants.forEach(p => {
        mermaidSyntax += `    participant ${p}\n`;
    });

    logs.forEach(log => {
        const safeMessage = log.message.replace(/:/g, '').replace(/"/g, '#quot;');
        if (log.target && log.source !== log.target) {
            mermaidSyntax += `    ${log.source}->>${log.target}: ${safeMessage}\n`;
        } else if (log.source) {
            mermaidSyntax += `    Note over ${log.source}: ${safeMessage}\n`;
        }
    });

    try {
        mermaid.initialize({
            startOnLoad: false,
            theme: 'base',
            themeVariables: {
                background: '#000000',
                textColor: '#E0E0E0',
                lineColor: '#777777',
                actorBkg: '#1a1a1a',
                actorBorder: '#888888',
                actorTextColor: '#E0E0E0',
                messageTextColor: '#E0E0E0',
                noteBkgColor: '#222222',
                noteBorderColor: '#999999',
                noteTextColor: '#E0E0E0',
                activationBkg: '#444444',
                activationBorder: '#AAAAAA',
            }
        });
        mermaidDiv.innerHTML = mermaidSyntax;
        mermaidDiv.removeAttribute("data-processed");
        mermaid.init(undefined, mermaidDiv);
    } catch (e) {
        console.error("Mermaid rendering failed:", e);
        mermaidDiv.innerHTML = `<pre>Error rendering diagram. Check console.</pre>`;
    }
}