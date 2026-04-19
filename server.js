// server.js - Express server for serving the game and level API
const express = require('express');
const fs = require('fs');
const path = require('path');
const { nanoid } = require('nanoid');

const app = express();
const PORT = process.env.PORT || 3000;

const LEVELS_DIR = path.join(__dirname, 'levels');

// Ensure levels directory exists
if (!fs.existsSync(LEVELS_DIR)) {
  fs.mkdirSync(LEVELS_DIR, { recursive: true });
}

// Middleware
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Serve the built-in base level JSON directly (convenience)
app.get('/levels/base-level.json', (req, res) => {
  const filePath = path.join(LEVELS_DIR, 'base-level.json');
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Base level not found' });
  }
  res.sendFile(filePath);
});

// --- API endpoints ---

// GET /api/levels -> list of { id, name, author, createdAt }
app.get('/api/levels', (req, res) => {
  try {
    const files = fs.readdirSync(LEVELS_DIR).filter(f => f.endsWith('.json'));
    const list = [];
    for (const file of files) {
      try {
        const raw = fs.readFileSync(path.join(LEVELS_DIR, file), 'utf8');
        const data = JSON.parse(raw);
        const stat = fs.statSync(path.join(LEVELS_DIR, file));
        list.push({
          id: data.id || path.basename(file, '.json'),
          name: data.name || 'Untitled',
          author: data.author || 'Unknown',
          createdAt: data.createdAt || stat.mtime.toISOString()
        });
      } catch (e) {
        // skip bad files
      }
    }
    // Sort newest first
    list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/levels/:id -> full level JSON
app.get('/api/levels/:id', (req, res) => {
  const id = req.params.id;
  // Basic sanitization: only allow alphanumeric, dash, underscore
  if (!/^[A-Za-z0-9_\-]+$/.test(id)) {
    return res.status(400).json({ error: 'Invalid level id' });
  }
  const filePath = path.join(LEVELS_DIR, `${id}.json`);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Level not found' });
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const data = JSON.parse(raw);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/levels -> save new level
app.post('/api/levels', (req, res) => {
  const level = req.body;
  // Validate required fields
  if (!level || typeof level !== 'object') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  const required = ['name', 'author', 'width', 'height', 'tiles'];
  for (const key of required) {
    if (!(key in level)) {
      return res.status(400).json({ error: `Missing required field: ${key}` });
    }
  }
  if (!Array.isArray(level.tiles)) {
    return res.status(400).json({ error: 'tiles must be an array' });
  }
  // Size limit: 100 cols x 60 rows
  if (level.tiles.length > 60) {
    return res.status(400).json({ error: 'Level too tall (max 60 rows)' });
  }
  for (const row of level.tiles) {
    if (!Array.isArray(row) || row.length > 100) {
      return res.status(400).json({ error: 'Level too wide (max 100 cols)' });
    }
  }
  // Generate id
  const id = nanoid(6);
  level.id = id;
  level.createdAt = new Date().toISOString();
  const filePath = path.join(LEVELS_DIR, `${id}.json`);
  try {
    fs.writeFileSync(filePath, JSON.stringify(level, null, 2), 'utf8');
    res.json({ id, name: level.name, author: level.author, createdAt: level.createdAt });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`I Wanna Make It running on http://localhost:${PORT}`);
});
