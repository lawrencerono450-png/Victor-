module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const CHAT_ID = (process.env.TELEGRAM_CHAT_ID || '').trim();

  // Test endpoint: /api/telegram?test=1
  if (req.method === 'GET' && req.query && req.query.test) {
    if (!BOT_TOKEN || !CHAT_ID) {
      return res.status(500).json({ ok: false, error: 'Missing env vars', hasToken: !!BOT_TOKEN, hasChatId: !!CHAT_ID });
    }
    try {
      const tgRes = await fetch('https://api.telegram.org/bot' + BOT_TOKEN + '/sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: CHAT_ID, text: '✅ TEST OK from Vercel — your Telegram bot is connected!' })
      });
      const data = await tgRes.json();
      return res.status(tgRes.ok ? 200 : 502).json({ ok: !!(data && data.ok), telegram: data });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  }

  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  if (!BOT_TOKEN || !CHAT_ID) {
    console.error('ENV MISSING', { hasToken: !!BOT_TOKEN, hasChatId: !!CHAT_ID });
    return res.status(500).json({ ok: false, error: 'Missing env vars' });
  }

  let raw = '';
  try {
    if (typeof req.body === 'string') raw = req.body;
    else if (req.body && typeof req.body === 'object') raw = JSON.stringify(req.body);
    else {
      raw = await new Promise(function (resolve, reject) {
        let data = '';
        req.on('data', function (chunk) { data += chunk; });
        req.on('end', function () { resolve(data); });
        req.on('error', reject);
      });
    }
  } catch (err) {
    return res.status(400).json({ ok: false, error: 'Could not read body' });
  }

  let payload = {};
  try { payload = raw ? JSON.parse(raw) : {}; }
  catch (e) { return res.status(400).json({ ok: false, error: 'Invalid JSON' }); }

  let text = payload.text ? String(payload.text) : '';
  if (!text) return res.status(400).json({ ok: false, error: 'No text' });
  if (text.length > 4096) text = text.slice(0, 4093) + '...';

  const parseMode = payload.parse_mode || null;
  const tgUrl = 'https://api.telegram.org/bot' + BOT_TOKEN + '/sendMessage';

  const attempts = parseMode
    ? [{ parse_mode: parseMode, text: text }, { text: text }]
    : [{ text: text }];

  let lastResult = null;

  for (let i = 0; i < attempts.length; i++) {
    try {
      const body = { chat_id: CHAT_ID, text: attempts[i].text };
      if (attempts[i].parse_mode) body.parse_mode = attempts[i].parse_mode;

      const tgRes = await fetch(tgUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await tgRes.json();
      lastResult = data;
      console.log('Telegram response:', JSON.stringify(data));

      if (tgRes.ok && data && data.ok) {
        return res.status(200).json({ ok: true, telegram: data });
      }
    } catch (err) {
      console.error('Telegram fetch error attempt ' + (i + 1) + ':', err.message);
    }
  }

  return res.status(502).json({ ok: false, telegram: lastResult });
};
