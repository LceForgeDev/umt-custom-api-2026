const express = require('express');
const app = express();

// 1. Поддержка данных из форм (application/x-www-form-urlencoded)
app.use(express.urlencoded({ extended: true }));

// 2. Парсинг JSON с сохранением сырых данных на случай ошибки
app.use(express.json({
  verify: (req, res, buf) => {
    req.rawBody = buf.toString();
  }
}));

// 3. Перехватчик ошибки невалидного JSON (чтобы сервер не падал и не отдавал 400)
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    console.log('⚠️ Пришел невалидный JSON. Сырые данные:', req.rawBody);
    req.body = {}; 
    return next();
  }
  next();
});

// 4. Логирование всех входящих запросов
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  if (req.body && Object.keys(req.body).length > 0) {
    console.log('Body:', req.body);
  }
  next();
});

// Проверка версии
app.get('/version', (req, res) => {
  res.status(200).json({
    status: true,
    version: 7
  });
});

// Авторизация
app.post('/sign-in', (req, res) => {
  // Безопасное извлечение email (не упадет, если body пустой)
  const { email } = req.body || {};

  const responsePayload = {
    status: true,
    saveCookie: true,
    sessionToken: "mock-session-token-1234567890",
    username: email || "admin222",
    paidUser: true,
    offerCode: false
  };

  console.log('✅ Отправляю ответ /sign-in:', JSON.stringify(responsePayload));
  res.status(200).json(responsePayload);
});

// 5. Универсальная ловушка для всех остальных запросов (работает в Express 4 и 5)
app.use((req, res) => {
  console.log(`⚠️ Следующий роут: ${req.method} ${req.originalUrl}`);
  res.status(200).json({
    status: true
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server started on port ${PORT}`);
});
