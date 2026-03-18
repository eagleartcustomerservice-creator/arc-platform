import http from 'node:http';

function post(path, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({ hostname: '127.0.0.1', port: 3000, path, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => resolve(JSON.parse(buf)));
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function get(path, token) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port: 3000, path, method: 'GET', headers: { 'Authorization': 'Bearer ' + token } }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => resolve(JSON.parse(buf)));
    });
    req.on('error', reject);
    req.end();
  });
}

async function main() {
  // Auth
  const auth = await post('/v1/auth/token', { person_id: 'tech1', password: 'LabTech!2026' });
  const token = auth.access_token || auth.data?.token || auth.token || auth.data?.access_token;
  console.log('Auth:', auth.ok, token ? 'token OK' : 'no token');
  if (!token) {
    console.log(JSON.stringify(auth).substring(0, 300));
    return;
  }

  // ICC profiles
  const icc = await get('/v1/efos/color/icc/profiles?role=device&approval_status=approved', token);
  console.log('ICC profiles:', icc.ok, 'rows:', icc.data?.rows?.length ?? 0);
  if (!icc.ok) console.log('  Error:', icc.error, icc.reason);
  if (icc.ok && icc.data?.rows) {
    console.log('  First 5:');
    for (const r of icc.data.rows.slice(0, 5)) console.log('   ', r.name);
    const moab = icc.data.rows.filter(r => r.name.includes('MOAB'));
    const epson = icc.data.rows.filter(r => r.name.includes('Epson P9570'));
    console.log('  MOAB:', moab.length, '| Epson P9570:', epson.length, '| Total:', icc.data.rows.length);
  }

  // Transport profiles
  const tp = await get('/v1/efos/rip/transport-profiles?status=active', token);
  console.log('Transport profiles:', tp.ok, 'count:', tp.data?.profiles?.length ?? tp.data?.rows?.length ?? 0);
  if (!tp.ok) console.log('  Error:', tp.error, tp.reason);
  if (tp.ok) {
    const profiles = tp.data?.profiles || tp.data?.rows || [];
    for (const p of profiles) {
      console.log('  ', p.transport_profile_id, '|', p.printer_model, '|', p.status);
    }
  }
}

main().catch(console.error);
