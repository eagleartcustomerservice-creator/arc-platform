import type { FastifyInstance } from 'fastify';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);

const STOPPED = { ok: true, data: { state: 'stopped', name: null, artist: null, album: null, volume: 50, position: 0, duration: 0 } };

async function osa(script: string): Promise<string> {
  try {
    const { stdout } = await exec('osascript', ['-e', script], { timeout: 5000 });
    return stdout.trim();
  } catch {
    return '';
  }
}

export default async function musicControlRoutes(fastify: FastifyInstance) {
  fastify.get('/music/now-playing', async (_req, reply) => {
    try {
      const state = await osa('tell application "Music" to get player state as string');
      if (!state || state === 'stopped') return reply.send(STOPPED);
      const info = await osa(
        'tell application "Music"\n' +
        'set t to current track\n' +
        'set n to name of t\n' +
        'set a to artist of t\n' +
        'set al to album of t\n' +
        'set v to sound volume\n' +
        'set p to player position\n' +
        'set d to duration of t\n' +
        'return n & "||" & a & "||" & al & "||" & v & "||" & p & "||" & d\n' +
        'end tell',
      );
      const [name, artist, album, vol, pos, dur] = info.split('||');
      return reply.send({
        ok: true,
        data: { state, name: name || null, artist: artist || null, album: album || null, volume: Number(vol) || 50, position: Number(pos) || 0, duration: Number(dur) || 0 },
      });
    } catch {
      return reply.send(STOPPED);
    }
  });

  fastify.post('/music/playpause', async (_req, reply) => {
    try { await osa('tell application "Music" to playpause'); } catch { /* ignore */ }
    return reply.send({ ok: true });
  });

  fastify.post('/music/next', async (_req, reply) => {
    try { await osa('tell application "Music" to next track'); } catch { /* ignore */ }
    return reply.send({ ok: true });
  });

  fastify.post('/music/previous', async (_req, reply) => {
    try { await osa('tell application "Music" to previous track'); } catch { /* ignore */ }
    return reply.send({ ok: true });
  });

  fastify.post('/music/volume', async (req, reply) => {
    try {
      const { volume } = req.body as { volume: number };
      const v = Math.max(0, Math.min(100, Math.round(volume)));
      await osa(`tell application "Music" to set sound volume to ${v}`);
    } catch { /* ignore */ }
    return reply.send({ ok: true });
  });
}
