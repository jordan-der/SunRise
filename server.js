import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.join(__dirname, 'public');

const app = express();

app.disable('x-powered-by');
app.use(express.static(publicDir, { extensions: ['html'] }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', app: 'SunRise' });
});

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Not found' });
  }
  return res.sendFile(path.join(publicDir, 'index.html'));
});

const PORT = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(PORT, host, () => {
  console.log(`SunRise listening at http://localhost:${PORT}`);
});
