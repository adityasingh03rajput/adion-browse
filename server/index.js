/**
 * Adion Browse — Web Server
 * Runs on Render.com (headless Linux) — no Electron, no display needed.
 * Exposes the AI browser agent over HTTP + WebSocket.
 */

'use strict';

const http = require('http');
const path = require('path');
const fs   = require('fs');
const { WebSocketServer } = require('ws');
const express = require('express');
const AgentAPI = require('./agentAPI');

const PORT = parseInt(process.env.PORT || '10000', 10);

const app    = express();
const server = http.createServer(app);
const wss    = new WebSocketServer({ server, path: '/ws' });

// ── Static UI ──────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Serve main page for all non-API routes
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── Health check (Render keeps service alive via open port) ────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), ts: Date.now() });
});

// ── Agent REST API ─────────────────────────────────────────────────────────
const agentAPI = new AgentAPI(wss);

app.post('/api/command', async (req, res) => {
  const { command, tabId } = req.body || {};
  if (!command || typeof command !== 'string') {
    return res.status(400).json({ error: 'command required' });
  }
  try {
    const result = await agentAPI.runCommand(command, tabId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/navigate', async (req, res) => {
  const { url } = req.body || {};
  if (!url) return res.status(400).json({ error: 'url required' });
  try {
    const result = await agentAPI.navigate(url);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/screenshot', async (req, res) => {
  try {
    const png = await agentAPI.screenshot();
    res.set('Content-Type', 'image/png');
    res.send(png);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/status', (req, res) => {
  res.json(agentAPI.getStatus());
});

app.post('/api/tab/new', async (req, res) => {
  const { url } = req.body || {};
  try {
    const tab = await agentAPI.newTab(url);
    res.json(tab);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/tabs', (req, res) => {
  res.json(agentAPI.getTabs());
});

// ── WebSocket: real-time agent feedback ────────────────────────────────────
wss.on('connection', (ws) => {
  console.log('[WS] Client connected');
  ws.on('message', async (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.type === 'command') {
      try {
        await agentAPI.runCommand(msg.command, msg.tabId);
      } catch (err) {
        ws.send(JSON.stringify({ type: 'error', message: err.message }));
      }
    } else if (msg.type === 'navigate') {
      try {
        await agentAPI.navigate(msg.url);
      } catch (err) {
        ws.send(JSON.stringify({ type: 'error', message: err.message }));
      }
    } else if (msg.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong' }));
    }
  });

  ws.on('close', () => console.log('[WS] Client disconnected'));

  // Send initial status
  ws.send(JSON.stringify({ type: 'connected', status: agentAPI.getStatus() }));
});

// ── Start ──────────────────────────────────────────────────────────────────
server.listen(PORT, '0.0.0.0', async () => {
  console.log(`\n╔══════════════════════════════════════════════╗`);
  console.log(`║   Adion Browse — Web Server                 ║`);
  console.log(`║   Listening on port ${String(PORT).padEnd(25)}║`);
  console.log(`╚══════════════════════════════════════════════╝\n`);

  await agentAPI.init();
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('[Server] SIGTERM — shutting down');
  agentAPI.destroy().finally(() => process.exit(0));
});

process.on('SIGINT', () => {
  agentAPI.destroy().finally(() => process.exit(0));
});
