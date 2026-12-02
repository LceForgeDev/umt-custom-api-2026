const express = require('express');
const app = express();
app.use(express.json());

// Обработка любых маршрутов (GET, POST и др.)
app.all('*', (req, res) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  console.log('Body:', req.body);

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
