const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = 3000;

// Middleware для парсинга входящего JSON (аналог file_get_contents("php://input"))
app.use(express.json());

// Обработка ошибок некорректного JSON от клиента
app.use((err, req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
        return res.status(400).json({
            status: false,
            message: "Invalid JSON"
        });
    }
    next();
});

// Пути к файлам
const SESSION_FILE = path.join(__dirname, 'session.json');
const COUNT_FILE = path.join(__dirname, 'Count.txt');
const SIGN_OUT_COUNT_FILE = path.join(__dirname, 'Sign_Out_Count.txt');
const TIME_CHECK_FILE = path.join(__dirname, 'timeCheckRes');

// Вспомогательная функция для счетчиков
function incrementCounter(filePath) {
    let count = 0;
    if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf8');
        count = parseInt(content, 10) || 0;
    }
    count++;
    fs.writeFileSync(filePath, count.toString(), 'utf8');
}

// ==========================================
// 1. Роут проверки сессии и времени (бывший timeCheck.php)
// ==========================================
app.post('/timeCheck', (req, res) => {
    const data = req.body;

    // Валидация запроса
    if (!data || typeof data !== 'object' || !data.sessionToken) {
        return res.json({
            status: false,
            message: "Invalid request"
        });
    }

    // Проверка существования файла сессии
    if (!fs.existsSync(SESSION_FILE)) {
        return res.json({
            status: false,
            message: "No active session"
        });
    }

    // Чтение сессии
    let session;
    try {
        session = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));
    } catch (e) {
        return res.json({
            status: false,
            message: "Corrupted session file"
        });
    }

    // Проверка токена
    if (data.sessionToken !== session.sessionToken) {
        return res.json({
            status: false,
            message: "Invalid session token"
        });
    }

    // Проверка истечения сессии (1 час = 3600 секунд)
    const currentTime = Math.floor(Date.now() / 1000);
    if ((currentTime - session.time) > 3600) {
        if (fs.existsSync(SESSION_FILE)) {
            fs.unlinkSync(SESSION_FILE); // Удаляем просроченную сессию
        }
        return res.json({
            status: false,
            message: "Session expired"
        });
    }

    // Проверка наличия файла timeCheckRes
    if (!fs.existsSync(TIME_CHECK_FILE)) {
        return res.json({
            status: false,
            message: "timeCheckRes file missing"
        });
    }

    // Чтение и отправка ответа из файла
    const responseText = fs.readFileSync(TIME_CHECK_FILE, 'utf8').trim();
    
    // Отправляем как JSON (устанавливаем заголовок вручную, так как читаем сырой текст)
    res.setHeader('Content-Type', 'application/json');
    return res.send(responseText);
});

// ==========================================
// 2. Роут авторизации / входа (бывший login.php)
// ==========================================
app.post('/login', (req, res) => {
    // Увеличиваем счетчик входов
    incrementCounter(COUNT_FILE);

    const data = req.body;

    if (!data || Object.keys(data).length === 0) {
        return res.json({
            status: false,
            message: "Invalid JSON"
        });
    }

    const username = data.email || "UNKNOWN";

    const response = {
        message: "Successful!!",
        offerCode: false,
        paidUser: true,
        saveCookie: true,
        // sessionToken: crypto.randomUUID(), // Раскомментируйте для генерации нового UUID
        sessionToken: "99ea8156-3cf6-458c-9e6d-33615dde60b7",
        status: true,
        username: username
    };

    // Сохраняем сессию
    const sessionData = {
        sessionToken: response.sessionToken,
        localSessionNum: data.localSessionNum ?? 0,
        time: Math.floor(Date.now() / 1000)
    };

    fs.writeFileSync(SESSION_FILE, JSON.stringify(sessionData), 'utf8');

    // Отправка отформатированного JSON
    res.setHeader('Content-Type', 'application/json');
    return res.send(JSON.stringify(response, null, 4));
});

// ==========================================
// 3. Роут выхода (бывший signOut.php)
// ==========================================
app.post('/signOut', (req, res) => {
    // Увеличиваем счетчик выходов
    incrementCounter(SIGN_OUT_COUNT_FILE);

    // Примечание: в оригинальном PHP удалялась PHP-сессия ($_SESSION), но файл session.json не трогался.
    // Если нужно удалять и session.json при выходе, раскомментируйте строки ниже:
    /*
    if (fs.existsSync(SESSION_FILE)) {
        fs.unlinkSync(SESSION_FILE);
    }
    */

    const response = {
        message: "Signed Out",
        status: true
    };

    res.setHeader('Content-Type', 'application/json');
    return res.send(JSON.stringify(response, null, 4));
});

// Запуск сервера
app.listen(PORT, () => {
    console.log(`Сервер запущен на http://localhost:${PORT}`);
});
