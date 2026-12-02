const express = require('express');
const zlib = require('zlib');
const app = express();

// 1. Защита от обрывов соединения на уровне сокета
app.use((req, res, next) => {
  req.on('error', (err) => {
    console.error('⚠️ Ошибка входящего потока запроса:', err.message);
  });
  res.on('error', (err) => {
    console.error('⚠️ Ошибка исходящего потока ответа:', err.message);
  });
  next();
});

// 2. Безопасная распаковка сжатых запросов (gzip / deflate)
app.use((req, res, next) => {
  const encoding = req.headers['content-encoding'];
  if (encoding === 'gzip' || encoding === 'deflate') {
    const stream = encoding === 'gzip' ? zlib.createGunzip() : zlib.createInflate();
    let buffer = [];

    req.on('error', () => { req.body = {}; next(); });
    stream.on('error', (err) => {
      console.log(`⚠️ Ошибка распаковки ${encoding} на ${req.originalUrl}:`, err.message);
      req.body = {};
      next();
    });

    req.pipe(stream);

    stream.on('data', (chunk) => buffer.push(chunk));
    stream.on('end', () => {
      const raw = Buffer.concat(buffer).toString();
      try {
        req.body = JSON.parse(raw);
      } catch (e) {
        req.body = raw;
      }
      next();
    });
  } else {
    next();
  }
});

// 3. Парсеры для обычных запросов
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Перехватчик ошибок кривого JSON
app.use((err, req, res, next) => {
  if (err) {
    console.log(`⚠️ Ошибка парсинга тела запроса на ${req.originalUrl}:`, err.message);
    req.body = {};
    return next();
  }
  next();
});

// 4. Логирование
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
    console.log('Body:', req.body);
  }
  next();
});

// Роут версии
app.get('/version', (req, res) => {
  res.status(200).json({ status: true, version: 7 });
});

// Авторизация
app.post('/sign-in', (req, res) => {
  const { email } = req.body || {};
  res.status(200).json({
    status: true,
    saveCookie: true,
    sessionToken: "mock-session-token-1234567890",
    username: email || "admin222",
    paidUser: true,
    offerCode: false
  });
});

// Заглушка для логов активности
app.post('/updateActivityLog', (req, res) => {
  res.status(200).json({ status: true });
});

// Заглушка для ассетов (отдаем пустой валидный zlib/deflate поток, чтобы убрать Stream terminator missing)
app.get('/extensionDoc', (req, res) => {
  const emptyJson = Buffer.from(JSON.stringify({ status: true }));
  zlib.deflate(emptyJson, (err, compressed) => {
    if (err) return res.status(200).json({ status: true });
    res.set('Content-Type', 'application/octet-stream');
    res.status(200).send(compressed);
  });
});

// Универсальная ловушка
app.use((req, res) => {
  console.log(`⚠️ Неизвестный роут: ${req.method} ${req.originalUrl}`);
  res.status(200).json({ status: true });
});

// Глобальный перехватчик ошибок Express
app.use((err, req, res, next) => {
  console.error('❌ Внутренняя ошибка сервера:', err.message);
  if (!res.headersSent) {
    res.status(200).json({ status: true });
  }
});

// 5. ГЛОБАЛЬНАЯ ЗАЩИТА ОТ ПАДЕНИЯ NODE.JS
process.on('uncaughtException', (err) => {
  console.error('🔥 Критическая ошибка (сервер удержан от падения):', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('🔥 Необработанный промис (сервер удержан от падения):', reason);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server started on port ${PORT}`);
});
