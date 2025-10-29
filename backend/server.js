require('dotenv').config();
const debug = require('debug')(`${process.env.APPNAME || 'SimpleWebRTC'}:index`);
const express = require('express');
const http = require('http');
const path = require('path');
const bodyParser = require('body-parser');
const WebSocket = require('ws'); // replace ./wss with inline WSS setup

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 5000;

// Middleware
app.use(bodyParser.json({ limit: '2mb' }));
app.use(bodyParser.urlencoded({ extended: true, limit: '2mb' }));
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE');
  res.header('Access-Control-Allow-Headers', '*');
  res.header('Access-Control-Allow-Origin', '*');
  next();
});

// Serve React frontend build
app.use(express.static(path.join(__dirname, '../frontend/build')));
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/build', 'index.html'));
});

// ---------------- WebSocket Signaling Server ----------------
const wss = new WebSocket.Server({ server });
let channels = {}; // channelName -> array of clients

wss.on('connection', (ws) => {
  console.log('New WebSocket connection');

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data);
      console.log('Received:', msg);

      switch (msg.type) {
        case 'join': {
          const { channelName, userId } = msg.body;
          if (!channels[channelName]) channels[channelName] = [];
          channels[channelName].push({ userId, ws });
          ws.channelName = channelName;
          ws.userId = userId;

          // Notify all users in the channel
          channels[channelName].forEach((client) => {
            if (client.ws.readyState === WebSocket.OPEN) {
              client.ws.send(
                JSON.stringify({
                  type: 'joined',
                  body: channels[channelName].map((c) => c.userId),
                })
              );
            }
          });
          break;
        }

        case 'send_offer':
        case 'send_answer': {
          const { channelName, userId, sdp } = msg.body;
          const others = (channels[channelName] || []).filter(
            (c) => c.userId !== userId
          );
          others.forEach((client) => {
            if (client.ws.readyState === WebSocket.OPEN) {
              client.ws.send(
                JSON.stringify({
                  type:
                    msg.type === 'send_offer'
                      ? 'offer_sdp_received'
                      : 'answer_sdp_received',
                  body: sdp,
                })
              );
            }
          });
          break;
        }

        default:
          console.log('Unknown message type:', msg.type);
      }
    } catch (err) {
      console.error('WebSocket message error:', err);
    }
  });

  ws.on('close', () => {
    const { channelName, userId } = ws;
    if (channels[channelName]) {
      channels[channelName] = channels[channelName].filter(
        (c) => c.userId !== userId
      );
      if (channels[channelName].length === 0) delete channels[channelName];
    }
    console.log('Client disconnected:', userId);
  });
});

// ---------------- Start Server ----------------
server.listen(PORT, () => {
  console.log(`Server + WebSocket running on port ${PORT}`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  server.close((err) => {
    if (err) {
      console.error(err);
      process.exit(1);
    }
    process.exit(0);
  });
});
