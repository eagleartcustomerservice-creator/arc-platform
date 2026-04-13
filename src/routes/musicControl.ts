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
      // Single osascript call — avoids multiple Apple Event round-trips which can interrupt playback
      const result = await osa(
        'tell application "Music"\n' +
        'set ps to player state as string\n' +
        'if ps is "stopped" then return "stopped||||||0||0||off"\n' +
        'set t to current track\n' +
        'set shuf to shuffle mode as string\n' +
        'return ps & "||" & (name of t) & "||" & (artist of t) & "||" & (album of t) & "||" & (sound volume as string) & "||" & (player position as string) & "||" & (duration of t as string) & "||" & shuf\n' +
        'end tell',
      );
      if (!result || result.startsWith('stopped')) return reply.send(STOPPED);
      const [state, name, artist, album, vol, pos, dur, shuffleMode] = result.split('||');
      return reply.send({
        ok: true,
        data: { state: state || 'stopped', name: name || null, artist: artist || null, album: album || null, volume: Number(vol) || 50, position: Number(pos) || 0, duration: Number(dur) || 0, shuffle: shuffleMode !== 'off' && shuffleMode !== '' },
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

  fastify.post('/music/shuffle', async (_req, reply) => {
    try {
      const result = await osa(
        'tell application "Music"\n' +
        'if shuffle mode is songs then\n' +
        'set shuffle mode to off\n' +
        'else\n' +
        'set shuffle mode to songs\n' +
        'end if\n' +
        'return shuffle mode as string\n' +
        'end tell',
      );
      return reply.send({ ok: true, data: { shuffle: result !== 'off' && result !== '' } });
    } catch {
      return reply.send({ ok: true, data: { shuffle: false } });
    }
  });

  fastify.get('/music/queue', async (_req, reply) => {
    try {
      const state = await osa('tell application "Music" to get player state as string');
      if (!state || state === 'stopped') return reply.send({ ok: true, data: { tracks: [] } });
      const raw = await osa(
        'tell application "Music"\n' +
        'set pt to current track\n' +
        'set ptName to name of pt\n' +
        'set ptArtist to artist of pt\n' +
        'set cpl to current playlist\n' +
        'set tcount to count of tracks of cpl\n' +
        // If playing from Library (huge), just return the current track
        'if tcount > 500 then\n' +
        'return ptName & "|||" & ptArtist & "|||" & "true~~"\n' +
        'end if\n' +
        // Bulk-read all names + artists in two calls (fast vs. per-object reads)
        'set allNames to name of tracks of cpl\n' +
        'set allArtists to artist of tracks of cpl\n' +
        'set pidx to 0\n' +
        'repeat with i from 1 to tcount\n' +
        'if item i of allNames is ptName then\n' +
        'set pidx to i\n' +
        'exit repeat\n' +
        'end if\n' +
        'end repeat\n' +
        'if pidx is 0 then return ptName & "|||" & ptArtist & "|||" & "true~~"\n' +
        'set startIdx to pidx - 2\n' +
        'if startIdx < 1 then set startIdx to 1\n' +
        'set endIdx to pidx + 9\n' +
        'if endIdx > tcount then set endIdx to tcount\n' +
        'set qOut to ""\n' +
        'repeat with i from startIdx to endIdx\n' +
        'set isCur to (i = pidx) as string\n' +
        'set qOut to qOut & item i of allNames & "|||" & item i of allArtists & "|||" & isCur & "~~"\n' +
        'end repeat\n' +
        'return qOut\n' +
        'end tell',
      );
      const tracks = raw.split('~~').filter(Boolean).map(entry => {
        const [name, artist, isCurrent] = entry.split('|||');
        return { name: name ?? '', artist: artist ?? null, isCurrent: isCurrent === 'true' };
      });
      return reply.send({ ok: true, data: { tracks } });
    } catch {
      return reply.send({ ok: true, data: { tracks: [] } });
    }
  });
}
