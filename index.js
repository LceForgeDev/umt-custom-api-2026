const http = require('http');
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

// ==========================================
// 1. ВШИТЫЙ ОТВЕТ ДЛЯ /timeCheck (бывший timeCheckRes)
// Вставьте сюда точный JSON из вашего timeCheckRes, если он отличается
// ==========================================
const TIME_CHECK_RESPONSE = {
  status: true,
  message: "Valid session",
  paidUser: true,
  daysLeft: 999
};

// Пути к файлам счетчиков и сессии (создадутся автоматически рядом с index.js)
const SESSION_FILE = path.join(__dirname, 'session.json');
const COUNT_FILE = path.join(__dirname, 'Count.txt');
const SIGN_OUT_COUNT_FILE = path.join(__dirname, 'Sign_Out_Count.txt');

// Вспомогательная функция для счетчиков
function incrementCounter(filePath) {
  try {
    let count = 0;
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf8');
      count = parseInt(content, 10) || 0;
    }
    count++;
    fs.writeFileSync(filePath, count.toString(), 'utf8');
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

// Вспомогательная функция чтения и распаковки тела запроса (gzip / deflate / plain)
function parseRequestBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('error', () => resolve({}));
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      const buffer = Buffer.concat(chunks);
      const encoding = req.headers['content-encoding'];

      const handleRaw = (rawBuffer) => {
        const text = rawBuffer.toString('utf8');
        try {
          resolve(JSON.parse(text));
        } catch {
          // Пробуем разобрать URL-encoded (email=test&pass=123)
          const params = new URLSearchParams(text);
          const obj = {};
          for (const [k, v] of params.entries()) obj[k] = v;
          resolve(Object.keys(obj).length > 0 ? obj : {});
        }
      };

      if (encoding === 'gzip') {
        zlib.gunzip(buffer, (err, decoded) => {
          if (err) {
            console.log(`⚠️ Ошибка распаковки gzip:`, err.message);
            return resolve({});
          }
          handleRaw(decoded);
        });
      } else if (encoding === 'deflate') {
        zlib.inflate(buffer, (err, decoded) => {
          if (err) {
            console.log(`⚠️ Ошибка распаковки deflate:`, err.message);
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
// 2. СОЗДАНИЕ СЕРВЕРА
// ==========================================
const server = http.createServer(async (req, res) => {
  // Защита сокетов от обрывов
  req.on('error', (err) => console.error('⚠️ Ошибка входящего потока:', err.message));
  res.on('error', (err) => console.error('⚠️ Ошибка исходящего потока:', err.message));

  // Получаем чистый путь без query-параметров (например, /sign-in?v=1 -> /sign-in)
  const urlPath = req.url.split('?')[0];
  const method = req.method;

  // Читаем тело запроса для POST/PUT
  const body = (method === 'POST' || method === 'PUT') ? await parseRequestBody(req) : {};

  // Логирование
  console.log(`[${new Date().toISOString()}] ${method} ${req.url}`);
  if (Object.keys(body).length > 0) {
    console.log('Body:', body);
  }

  // --- РОУТ: /version ---
  if (method === 'GET' && urlPath === '/version') {
    return sendJson(res, { status: true, version: 7 });
  }

  // --- РОУТ: /sign-in или /login ---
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
      const sessionData = {
        sessionToken: response.sessionToken,
        localSessionNum: body.localSessionNum ?? 0,
        time: Math.floor(Date.now() / 1000)
      };
      fs.writeFileSync(SESSION_FILE, JSON.stringify(sessionData), 'utf8');
    } catch (e) {
      console.error('⚠️ Ошибка сохранения session.json:', e.message);
    }

    return sendJson(res, response);
  }

  // --- РОУТ: /timeCheck или /time-check ---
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
    } catch (e) {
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

    // Отдаем вшитый ответ
    return sendJson(res, TIME_CHECK_RESPONSE);
  }

  // --- РОУТ: /sign-out или /signOut ---
  if (method === 'POST' && (urlPath === '/sign-out' || urlPath === '/signOut')) {
    incrementCounter(SIGN_OUT_COUNT_FILE);
    return sendJson(res, { message: "Signed Out", status: true });
  }

  // --- РОУТ: /updateActivityLog ---
  if (method === 'POST' && urlPath === '/updateActivityLog') {
    return sendJson(res, { status: true });
  }

  // --- РОУТ: /extensionDoc ---
  if (method === 'GET' && urlPath === '/extensionDoc') {
    const emptyJson = Buffer.from(JSON.stringify({ status: true }));
    return zlib.deflate(emptyJson, (err, compressed) => {
      if (err) return sendJson(res, { status: true });
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      res.end(compressed);
    });
  }

  // --- УНИВЕРСАЛЬНАЯ ЛОВУШКА ---
  console.log(`⚠️ Неизвестный роут: ${method} ${req.url}`);
  return sendJson(res, { status: true });
});

// ==========================================
// 3. ГЛОБАЛЬНАЯ ЗАЩИТА ОТ ПАДЕНИЯ
// ==========================================
process.on('uncaughtException', (err) => {
  console.error('🔥 Критическая ошибка (сервер удержан от падения):', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('🔥 Необработанный промис (сервер удержан от падения):', reason);
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server started on port ${PORT} (Standalone mode, no node_modules)`);
});
