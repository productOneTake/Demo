const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

// In-memory store simulating a DB (replace with real DB adapter)
const usersDb = new Map();

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

// Serve index.html for root
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Socket.io connection handler
io.on('connection', (socket) => {
  console.log(`[Socket] Client connected: ${socket.id}`);

  // ── Event: user:signup ─────────────────────────────────────────────────────
  // Payload: { name, email, password, answers: { role, source, goal, experience } }
  socket.on('user:signup', async (payload, ack) => {
    try {
      const { name, email, password, answers } = payload;

      // Basic validation
      if (!name || !email || !password) {
        return ack({ success: false, error: 'Missing required fields.' });
      }

      if (usersDb.has(email.toLowerCase())) {
        return ack({ success: false, error: 'An account with this email already exists.' });
      }

      // Hash password before storing
      const passwordHash = await bcrypt.hash(password, 10);

      const newUser = {
        id: uuidv4(),
        name: name.trim(),
        email: email.toLowerCase().trim(),
        passwordHash,
        answers: answers || {},
        createdAt: new Date().toISOString(),
      };

      // Persist to "DB"
      usersDb.set(newUser.email, newUser);

      // Emit domain event so other services / listeners can react
      io.emit('db:user_created', {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        answers: newUser.answers,
        createdAt: newUser.createdAt,
      });

      console.log(`[DB] User created: ${newUser.email} (id: ${newUser.id})`);

      // Acknowledge back to originating client
      ack({
        success: true,
        userId: newUser.id,
        message: `Welcome, ${newUser.name}! Your account has been created.`,
      });
    } catch (err) {
      console.error('[Error] user:signup:', err);
      ack({ success: false, error: 'Internal server error. Please try again.' });
    }
  });

  // ── Event: user:check_email ────────────────────────────────────────────────
  // Real-time email availability check
  socket.on('user:check_email', (email, ack) => {
    const taken = usersDb.has((email || '').toLowerCase().trim());
    ack({ available: !taken });
  });

  socket.on('disconnect', () => {
    console.log(`[Socket] Client disconnected: ${socket.id}`);
  });
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
