const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
require('dotenv').config();

const app = express();
const server = http.createServer(app);

// Allow CORS from any origin for ease of use
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(cors());
app.use(express.json());

// Track connected local print agents
// Format: { "socketId": { locationId, agentId } }
const connectedAgents = {};

io.on('connection', (socket) => {
  console.log('New client connected:', socket.id);

  // When a print agent connects, it should register itself
  socket.on('register-agent', (data) => {
    const { locationId, agentId } = data;
    if (locationId && agentId) {
      connectedAgents[socket.id] = { locationId, agentId };
      // Join a socket.io room specifically for this location
      socket.join(locationId);
      console.log(`Agent registered: ${agentId} at location ${locationId}`);
    }
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
    delete connectedAgents[socket.id];
  });
});

// Endpoint for the web app to trigger a print job
app.post('/dispatch-print', (req, res) => {
  const { locationId, targetAgentId, payload } = req.body;

  if (!locationId || !targetAgentId || !payload) {
    return res.status(400).json({ error: "Missing locationId, targetAgentId, or payload" });
  }

  // Find the exact socket that matches the location and agent ID
  let targetSocketId = null;
  for (const [socketId, agentInfo] of Object.entries(connectedAgents)) {
    if (agentInfo.locationId === locationId && agentInfo.agentId === targetAgentId) {
      targetSocketId = socketId;
      break;
    }
  }

  if (targetSocketId) {
    // Send the print job directly to that agent
    io.to(targetSocketId).emit('print-job', payload);
    console.log(`Dispatched print job to ${targetAgentId} at ${locationId}`);
    return res.json({ success: true, message: "Print job dispatched successfully" });
  } else {
    console.log(`Print agent ${targetAgentId} at ${locationId} not found/offline`);
    return res.status(404).json({ error: "Print agent is offline or not found" });
  }
});

app.get('/status', (req, res) => {
  res.json({
    status: "online",
    connectedAgents: Object.values(connectedAgents)
  });
});

const PORT = process.env.PORT || 10000;
server.listen(PORT, () => {
  console.log(`Print Server running on port ${PORT}`);
});