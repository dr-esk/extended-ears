const PORT = 3000;
const rooms = {};
const logs = {};

const WebSocket = require('ws');
const wss = new WebSocket.Server({ port: PORT });

wss.on("connection", (connection) => {
  connection.on("message", (payload) => {
    try {
      const message = JSON.parse(payload);
      if (message.event === "ready") {
        const { room } = message;
        connection.clientId = message.from;
        connection.roomId = room;

        if (!rooms[room]) {
          rooms[room] = new Set();
        }

        rooms[room].add(connection);

        broadcastToRoom(room, {
          event: "announce",
          from: message.from,
          data: `New client in the ${room}`,
        }, connection);
      }

      if (message.event === "signal") {
        if (!message.room || !message.type || !message.data || !message.from) {
          console.error("Invalid signaling data:", message);
          return;
        }
        if (message.to) {
          forwardMessage(message);
        }
      }
      if (message.event === "log") {
        addLog(message);
      }
      if (message.event === "getlogs") {
        if (message.room && logs[message.room]) {
          connection.send(JSON.stringify(logs[message.room]));
        }
      }
    } catch (err) {
      console.error("Error parsing message:", err);
    }
  });

  connection.on("close", () => {
    Object.keys(rooms).forEach((room) => {
      rooms[room].forEach(client => {
        if (client.clientId === connection.clientId &&
          client.roomId === connection.roomId) {
          rooms[room].delete(connection);
        }
      });
    });
  });
});

function broadcastToRoom(room, data, originalConnection) {
  if (rooms[room]) {
    rooms[room].forEach((connection) => {
      if (connection !== originalConnection && connection.readyState === WebSocket.OPEN) {
        connection.send(JSON.stringify(data));
      }
    });
  }
}

function forwardMessage(message) {
  if (rooms[message.room]) {
    rooms[message.room].forEach((connection) => {
      if (connection.readyState === WebSocket.OPEN && connection.clientId == message.to) {
        addLog({
          data: {
            source: "signalingServer",
            target: message.to,
            timestamp: new Date().toISOString(),
            message: message.type,
            room: message.room
          }
        });
        connection.send(JSON.stringify(message));
      }
    });
  }
  else {
    console.error("Attempting to send a message while there are no rooms");
  }
}

function addLog(message) {
  message.data.timestamp = new Date().toISOString();
  const { room } = message.data;
  if (room && !logs[room]) {
    logs[room] = [];
  }
  if (room) {
    logs[room].push(message.data);
  }
}