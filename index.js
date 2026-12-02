const express = require('express');
const app = express();

app.use(express.json());

// Логирование всех входящих запросов
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  if (Object.keys(req.body || {}).length > 0) {
    console.log('Body:', req.body);
  }
  next();
});

// Проверка версии
app.get('/version', (req, res) => {
  res.status(200).json({
    status: "ok",
    version: 7
  });
});

// Авторизация
app.post('/sign-in', (req, res) => {
  const { email } = req.body;

  const responsePayload = {
    status: "ok",
    saveCookie: true,
    sessionToken: "mock-session-token-1234567890",
    username: email || "admin222",
    paidUser: true,
    offerCode: false
  };

  console.log('✅ Отправляю ответ /sign-in:', JSON.stringify(responsePayload));
  res.status(200).json(responsePayload);
});

// Ловушка для всех остальных запросов после входа
app.all('*', (req, res) => {
  console.log(`⚠️ Следующий роут: ${req.method} ${req.originalUrl}`);
  res.status(200).json({
    status: "ok"
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server started on port ${PORT}`);
});
