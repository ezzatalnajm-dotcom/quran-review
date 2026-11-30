const webpush = require('web-push');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  let b = {};
  try { b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); } catch (e) {}
  if (!process.env.TICK_KEY || b.key !== process.env.TICK_KEY) return res.status(401).json({ ok: false });
  webpush.setVapidDetails('mailto:ezzat.alnajm@gmail.com', process.env.VAPID_PUBLIC, process.env.VAPID_PRIVATE);
  const post = async (o) => {
    const r = await fetch(process.env.STORE_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(o), redirect: 'follow' });
    return r.json();
  };
  let items = [];
  try { items = (await post({ action: 'due', key: process.env.STORE_KEY })).items || []; } catch (e) { return res.status(502).json({ ok: false }); }
  let sent = 0; const gone = [];
  await Promise.all(items.map(async (it) => {
    try {
      const payload = JSON.stringify({ title: it.ti, body: it.b, tag: it.g, t: it.t });
      await webpush.sendNotification(JSON.parse(it.sub), payload, { TTL: 3600, urgency: 'high' });
      sent++;
    } catch (e) { if (e.statusCode === 404 || e.statusCode === 410) gone.push(it.id); }
  }));
  if (gone.length) { try { await post({ action: 'del', key: process.env.STORE_KEY, ids: gone }); } catch (e) {} }
  res.status(200).json({ ok: true, due: items.length, sent, removed: gone.length });
};
