const http = require('http');
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

// Пути к файлам (timeCheckRes должен лежать рядом с index.js)
const SESSION_FILE = path.join(__dirname, 'session.json');
const COUNT_FILE = path.join(__dirname, 'Count.txt');
const SIGN_OUT_COUNT_FILE = path.join(__dirname, 'Sign_Out_Count.txt');
const TIME_CHECK_FILE = path.join(__dirname, 'timeCheckRes');

// Вспомогательная функция для счетчиков
function incrementCounter(filePath) {
  try {
    let count = 0;
    if (fs.existsSync(filePath)) {
      count = parseInt(fs.readFileSync(filePath, 'utf8'), 10) || 0;
    }
    fs.writeFileSync(filePath, (count + 1).toString(), 'utf8');
  } catch (e) {
    console.error('⚠️ Ошибка записи счетчика:', e.message);
  }
}

// Вспомогательная функция отправки JSON
function sendJson(res, data, statusCode = 200) {
  if (res.headersSent) return;
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

// Автоматическая распаковка входящего тела (Gzip по байтам 0x1f 0x8b, Deflate по 0x78 или обычный текст)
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

  // Чистое логирование (игнорируем бинарный мусор от updateActivityLog и health-check от Render)
  if (urlPath !== '/') {
    console.log(`[${new Date().toISOString()}] ${method} ${req.url}`);
    if (urlPath !== '/updateActivityLog' && Object.keys(body).length > 0 && !body.raw) {
      console.log('Body:', body);
    }
  }

  // Health-check для Render (HEAD / и GET /)
  if ((method === 'HEAD' || method === 'GET') && urlPath === '/') {
    return sendJson(res, { status: true, message: "Server is live" });
  }

  // 1. Проверка версии
  if (urlPath === '/version' || urlPath.endsWith('/version')) {
    return sendJson(res, { status: true, version: 7 });
  }

  // 2. Авторизация (/sign-in или /login)
  if (method === 'POST' && (urlPath === '/sign-in' || urlPath === '/login')) {
    incrementCounter(COUNT_FILE);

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

    try {
      fs.writeFileSync(SESSION_FILE, JSON.stringify({
        sessionToken: response.sessionToken,
        localSessionNum: body.localSessionNum ?? 0,
        time: Math.floor(Date.now() / 1000)
      }), 'utf8');
    } catch (e) {
      console.error('⚠️ Ошибка записи session.json:', e.message);
    }

    return sendJson(res, response);
  }

  // 3. Проверка сессии и отдача бинарного timeCheckRes
  if (method === 'POST' && (urlPath === '/timeCheck' || urlPath === '/time-check')) {
    if (!body || !body.sessionToken) {
      return sendJson(res, { status: false, message: "Invalid request" });
    }

    if (!fs.existsSync(SESSION_FILE)) {
      return sendJson(res, { status: false, message: "No active session" });
    }

    let session;
    try {
      session = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));
    } catch {
      return sendJson(res, { status: false, message: "Corrupted session file" });
    }

    if (body.sessionToken !== session.sessionToken) {
      return sendJson(res, { status: false, message: "Invalid session token" });
    }

    const currentTime = Math.floor(Date.now() / 1000);
    if ((currentTime - session.time) > 3600) {
      try { fs.unlinkSync(SESSION_FILE); } catch {}
      return sendJson(res, { status: false, message: "Session expired" });
    }

    if (!fs.existsSync(TIME_CHECK_FILE)) {
      console.error('❌ Файл timeCheckRes не найден рядом с index.js!');
      return sendJson(res, { status: false, message: "timeCheckRes file missing" });
    }

    // Отдаем сырой бинарный файл без искажений
    const rawBuffer = fs.readFileSync(TIME_CHECK_FILE);
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': rawBuffer.length
    });
    return res.end(rawBuffer);
  }

  // 4. Выход
  if (method === 'POST' && (urlPath === '/sign-out' || urlPath === '/signOut')) {
    incrementCounter(SIGN_OUT_COUNT_FILE);
    return sendJson(res, { message: "Signed Out", status: true });
  }

  // 5. Логи активности
  if (method === 'POST' && urlPath === '/updateActivityLog') {
    return sendJson(res, { status: true });
  }

  // 6. Ассеты (/extensionDoc) в формате Qt qUncompress (4 байта длины + zlib.deflate)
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
