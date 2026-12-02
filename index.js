const express = require('express');
const zlib = require('zlib');
const app = express();

// 1. Обработка сжатых запросов (gzip) до парсинга JSON
app.use((req, res, next) => {
  if (req.headers['content-encoding'] === 'gzip') {
    const gunzip = zlib.createGunzip();
    let buffer = [];
    req.pipe(gunzip);

    gunzip.on('data', (chunk) => buffer.push(chunk));
    gunzip.on('end', () => {
      const raw = Buffer.concat(buffer).toString();
      try {
        req.body = JSON.parse(raw);
      } catch (e) {
        req.body = raw;
      }
      next();
    });
    gunzip.on('error', () => {
      req.body = {};
      next();
    });
  } else {
    next();
  }
});

// 2. Обычные парсеры для несжатых запросов
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Перехватчик ошибок JSON (без вывода бинарного мусора)
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    console.log(`⚠️ Невалидный JSON на роуте ${req.originalUrl}`);
    req.body = {};
    return next();
  }
  next();
});

// 3. Логирование входящих запросов
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
    console.log('Body:', req.body);
  }
  next();
});

// Проверка версии
app.get('/version', (req, res) => {
  res.status(200).json({ status: true, version: 7 });
});

// Авторизация
app.post('/sign-in', (req, res) => {
  const { email } = req.body || {};
  const responsePayload = {
    status: true,
    saveCookie: true,
    sessionToken: "mock-session-token-1234567890",
    username: email || "admin222",
    paidUser: true,
    offerCode: false
  };
  console.log('✅ Отправляю ответ /sign-in');
  res.status(200).json(responsePayload);
});

// Заглушка для логов активности
app.post('/updateActivityLog', (req, res) => {
  console.log('📝 Получен /updateActivityLog (игнорируем и отвечаем ОК)');
  res.status(200).json({ status: true });
});

// Универсальная ловушка
app.use((req, res) => {
  console.log(`⚠️ Неизвестный роут: ${req.method} ${req.originalUrl}`);
  res.status(200).json({ status: true });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server started on port ${PORT}`);
});
