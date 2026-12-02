const express = require('express');
const app = express();

app.use(express.json());

// 1. Логируем все входящие запросы
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  if (Object.keys(req.body || {}).length > 0) {
    console.log('Body:', req.body);
  }
  next();
});

// 2. Проверка версии
app.get('/version', (req, res) => {
  res.status(200).json({
    status: "ok",
    version: 7
  });
});

// 3. Авторизация
app.post('/sign-in', (req, res) => {
  const { email, password } = req.body;

  // Отдаем расширенный набор типичных полей для авторизации
  res.status(200).json({
    status: "ok",
    success: true,
    licensed: true,
    active: true,
    token: "mock-jwt-token-1234567890",
    session: "mock-session-1234567890",
    user: {
      id: 1,
      email: email || "admin",
      username: email || "admin"
    }
  });
});

// 4. Ловушка для всех остальных неизвестных запросов (поможет увидеть, что клиент запросит дальше)
app.all('*', (req, res) => {
  console.log(`⚠️ Неизвестный роут: ${req.method} ${req.originalUrl}`);
  res.status(200).json({
    status: "ok",
    licensed: true,
    active: true
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server started on port ${PORT}`);
});
