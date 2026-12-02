const http = require('http');
const https = require('https');
const zlib = require('zlib');

// ==========================================
// НАСТРОЙКИ И ВШИТЫЕ ДАННЫЕ
// ==========================================
// URL к текстовому файлу с версией (аналог $url в PHP). Если пусто — вернет DEFAULT_VERSION
const VERSION_TXT_URL = '';
const DEFAULT_VERSION = '1.5.10';

// Вставьте сюда содержимое файла timeCheckRes в формате Base64
const TIME_CHECK_BASE64 = 'https://raw.githubusercontent.com/NewAgent2025/UMT_Cracked/refs/heads/main/UMT_Overlay_C_Sharp/Version_Number.txt';
const TIME_CHECK_BUFFER = Buffer.from(TIME_CHECK_BASE64, 'base64');

// Хранение данных в оперативной памяти
const state = {
  session: null,
  signInCount: 0,
  signOutCount: 0
};

// ==========================================
// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ==========================================
function sendJson(res, data, statusCode = 200) {
  if (res.headersSent) return;
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

// Аналог @file_get_contents($url) из PHP с фолбэком
function fetchRemoteVersion(url, fallback) {
  return new Promise((resolve) => {
    if (!url) return resolve(fallback);

    const client = url.startsWith('https') ? https : http;
    const req = client.get(url, { timeout: 5000 }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return resolve(fallback);
      }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        const trimmed = data.trim();
        resolve(trimmed || fallback);
      });
    });

    req.on('error', () => resolve(fallback));
    req.on('timeout', () => {
      req.destroy();
      resolve(fallback);
    });
  });
}

function parseRequestBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('error', () => resolve({}));
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      const buffer = Buffer.concat(chunks);
      const encoding = (req.headers['content-encoding'] || '').toLowerCase();

      const handleRaw = (rawBuffer) => {
        const text = rawBuffer.toString('utf8').trim();
        try {
          resolve(JSON.parse(text));
        } catch {
          const params = new URLSearchParams(text);
          const obj = {};
          for (const [k, v] of params.entries()) obj[k] = v;
          resolve(Object.keys(obj).length > 0 ? obj : { raw: text });
        }
      };

      const isGzip = encoding === 'gzip' || (buffer.length >= 2 && buffer[0] === 0x1f && buffer[1] === 0x8b);
      const isDeflate = encoding === 'deflate' || (buffer.length >= 2 && buffer[0] === 0x78);

      if (isGzip) {
        zlib.gunzip(buffer, (err, decoded) => {
          if (err) {
            console.log('⚠️ Ошибка gunzip:', err.message);
            return resolve({});
          }
          handleRaw(decoded);
        });
      } else if (isDeflate) {
        zlib.inflate(buffer, (err, decoded) => {
          if (err) {
            console.log('⚠️ Ошибка inflate:', err.message);
            return resolve({});
          }
          handleRaw(decoded);
        });
      } else {
        handleRaw(buffer);
      }
    });
  });
}

// ==========================================
// СОЗДАНИЕ HTTP-СЕРВЕРА
// ==========================================
const server = http.createServer(async (req, res) => {
  req.on('error', (err) => console.error('⚠️ Ошибка входящего потока:', err.message));
  res.on('error', (err) => console.error('⚠️ Ошибка исходящего потока:', err.message));

  const urlPath = req.url.split('?')[0];
  const method = req.method;
  const body = (method === 'POST' || method === 'PUT') ? await parseRequestBody(req) : {};

  // Логирование
  if (urlPath !== '/') {
    console.log(`[${new Date().toISOString()}] ${method} ${req.url}`);
    if (urlPath !== '/updateActivityLog' && Object.keys(body).length > 0 && !body.raw) {
      console.log('Body:', body);
    }
  }

  // Health-check (HEAD / и GET /)
  if ((method === 'HEAD' || method === 'GET') && urlPath === '/') {
    return sendJson(res, {
      status: true,
      message: "Server is live",
      stats: { signIns: state.signInCount, signOuts: state.signOutCount }
    });
  }

  // 1. Проверка версии (интегрировано из PHP-скрипта)
  if (urlPath === '/version' || urlPath.endsWith('/version') || urlPath.endsWith('/version.php')) {
    const version = await fetchRemoteVersion(VERSION_TXT_URL, DEFAULT_VERSION);
    return sendJson(res, {
      status: true,
      message: "Version grabbed.",
      version: version
    });
  }

  // 2. Авторизация (/sign-in или /login)
  if (method === 'POST' && (urlPath === '/sign-in' || urlPath === '/login')) {
    state.signInCount += 1;

    if (!body || Object.keys(body).length === 0) {
      return sendJson(res, { status: false, message: "Invalid JSON" });
    }

    const username = body.email || "UNKNOWN";
    const response = {
      message: "Successful!!",
      offerCode: false,
      paidUser: true,
      saveCookie: true,
      sessionToken: "99ea8156-3cf6-458c-9e6d-33615dde60b7",
      status: true,
      username: username
    };

    state.session = {
      sessionToken: response.sessionToken,
      localSessionNum: body.localSessionNum ?? 0,
      time: Math.floor(Date.now() / 1000)
    };

    return sendJson(res, response);
  }

  // 3. Проверка сессии и отдача бинарного timeCheckRes из памяти
  if (method === 'POST' && (urlPath === '/timeCheck' || urlPath === '/time-check')) {
    if (!body || !body.sessionToken) {
      return sendJson(res, { status: false, message: "Invalid request" });
    }

    if (!state.session) {
      return sendJson(res, { status: false, message: "No active session" });
    }

    if (body.sessionToken !== state.session.sessionToken) {
      return sendJson(res, { status: false, message: "Invalid session token" });
    }

    const currentTime = Math.floor(Date.now() / 1000);
    if ((currentTime - state.session.time) > 3600) {
      state.session = null;
      return sendJson(res, { status: false, message: "Session expired" });
    }

    if (TIME_CHECK_BUFFER.length === 0) {
      console.error('❌ Буфер TIME_CHECK_BUFFER пуст!');
      return sendJson(res, { status: false, message: "timeCheckRes data missing" });
    }

    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': TIME_CHECK_BUFFER.length
    });
    return res.end(TIME_CHECK_BUFFER);
  }

  // 4. Выход
  if (method === 'POST' && (urlPath === '/sign-out' || urlPath === '/signOut')) {
    state.signOutCount += 1;
    state.session = null;
    return sendJson(res, { message: "Signed Out", status: true });
  }

  // 5. Логи активности
  if (method === 'POST' && urlPath === '/updateActivityLog') {
    return sendJson(res, { status: true });
  }

  // 6. Ассеты (/extensionDoc) в формате Qt qUncompress
  if (urlPath === '/extensionDoc' || urlPath.endsWith('/extensionDoc')) {
    const assetsPayload = JSON.stringify({
      status: true,
      extensions: [],
      assets: [],
      models: [],
      brands: [],
      data: {}
    });

    const rawBuf = Buffer.from(assetsPayload, 'utf8');
    return zlib.deflate(rawBuf, (err, compressed) => {
      if (err) return sendJson(res, { status: true });

      const sizeHeader = Buffer.alloc(4);
      sizeHeader.writeUInt32BE(rawBuf.length, 0);
      const qtPayload = Buffer.concat([sizeHeader, compressed]);

      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': qtPayload.length
      });
      res.end(qtPayload);
    });
  }

  // Универсальная ловушка остальных запросов
  console.log(`⚠️ Неизвестный роут: ${method} ${req.url}`);
  return sendJson(res, { status: true });
});

// ==========================================
// ГЛОБАЛЬНАЯ ЗАЩИТА ОТ ПАДЕНИЯ
// ==========================================
process.on('uncaughtException', (err) => console.error('🔥 Критическая ошибка:', err));
process.on('unhandledRejection', (reason) => console.error('🔥 Необработанный промис:', reason));

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server started on port ${PORT}`);
});
