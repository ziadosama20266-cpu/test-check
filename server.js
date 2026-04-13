const express = require('express');
const crypto = require('crypto');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);

app.use(express.json());
app.use(express.static('public'));

// ====== نظام التوكنات (Access مرة واحدة) ======
const validTokens = new Map(); // token → { created, used }

// إنشاء توكن جديد (يستخدم مرة واحدة)
app.get('/api/generate-token', (req, res) => {
    const token = crypto.randomBytes(32).toString('hex');
    validTokens.set(token, {
        created: Date.now(),
        used: false,
        expires: Date.now() + (30 * 60 * 1000) // صالح 30 دقيقة
    });

    const link = `${req.protocol}://${req.get('host')}/report?token=${token}`;

    console.log('🔑 توكن جديد:', token.substring(0, 10) + '...');
    res.json({ success: true, token, link });
});

// صفحة الإبلاغ (مع التحقق من التوكن)
app.get('/report', (req, res) => {
    const token = req.query.token;

    if (!token || !validTokens.has(token)) {
        return res.status(403).send(getForbiddenPage('اللينك غير صالح أو منتهي'));
    }

    const tokenData = validTokens.get(token);

    if (tokenData.used) {
        return res.status(403).send(getForbiddenPage('اللينك ده اتستخدم قبل كده'));
    }

    if (Date.now() > tokenData.expires) {
        validTokens.delete(token);
        return res.status(403).send(getForbiddenPage('اللينك انتهت صلاحيته'));
    }

    res.sendFile(__dirname + '/report.html');
});

// صفحة الرفض
function getForbiddenPage(message) {
    return `
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>⛔ غير مسموح</title>
        <style>
            * { margin: 0; padding: 0; box-sizing: border-box; font-family: 'Segoe UI', Tahoma, sans-serif; }
            body {
                background: linear-gradient(135deg, #1a1a2e, #16213e, #0f3460);
                min-height: 100vh; display: flex; align-items: center;
                justify-content: center; padding: 20px;
            }
            .box {
                background: rgba(255,255,255,0.05); backdrop-filter: blur(20px);
                border: 1px solid rgba(255,0,0,0.3); border-radius: 20px;
                padding: 40px 30px; text-align: center; color: white; max-width: 400px;
            }
            .icon { font-size: 60px; margin-bottom: 15px; }
            h1 { font-size: 20px; color: #ff6b6b; margin-bottom: 10px; }
            p { font-size: 14px; color: #aaa; line-height: 1.8; }
        </style>
    </head>
    <body>
        <div class="box">
            <div class="icon">⛔</div>
            <h1>${message}</h1>
            <p>لو محتاج تبلّغ عن حالة طوارئ<br>تواصل مع الجهة المختصة للحصول على لينك جديد</p>
        </div>
    </body>
    </html>`;
}

// ====== استقبال البلاغ ======
app.post('/api/emergency', (req, res) => {
    const { token, latitude, longitude, accuracy, gpsAccuracy, userAdjusted, timestamp } = req.body;

    // التحقق من التوكن
    if (!token || !validTokens.has(token)) {
        return res.status(403).json({ success: false, message: 'توكن غير صالح' });
    }

    const tokenData = validTokens.get(token);

    if (tokenData.used) {
        return res.status(403).json({ success: false, message: 'البلاغ اتبعت قبل كده' });
    }

    if (Date.now() > tokenData.expires) {
        validTokens.delete(token);
        return res.status(403).json({ success: false, message: 'انتهت صلاحية اللينك' });
    }

    // ====== تسجيل التوكن كـ "مستخدم" ======
    tokenData.used = true;
    tokenData.usedAt = Date.now();

    const emergency = {
        id: Date.now(),
        lat: latitude,
        lng: longitude,
        accuracy: accuracy,
        gpsAccuracy: gpsAccuracy,
        userAdjusted: userAdjusted,
        time: timestamp,
        status: 'جديد',
        navigationUrl: `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving`,
        wazeUrl: `https://waze.com/ul?ll=${latitude},${longitude}&navigate=yes`
    };

    console.log('🚨 بلاغ جديد:', emergency);
    console.log(userAdjusted ? '✏️ المستخدم عدّل الموقع يدوي' : `🎯 GPS دقة: ${gpsAccuracy}م`);

    io.emit('new-emergency', emergency);
    res.json({ success: true, message: 'تم استلام البلاغ' });
});

// ====== Dashboard ======
app.get('/dashboard', (req, res) => {
    res.sendFile(__dirname + '/dashboard.html');
});

app.get('/', (req, res) => {
    res.sendFile(__dirname + '/index.html');
});

// ====== تنظيف التوكنات المنتهية كل 10 دقايق ======
setInterval(() => {
    const now = Date.now();
    let cleaned = 0;
    for (const [token, data] of validTokens) {
        if (now > data.expires + (60 * 60 * 1000)) { // بعد ساعة من الانتهاء
            validTokens.delete(token);
            cleaned++;
        }
    }
    if (cleaned > 0) console.log(`🧹 تم تنظيف ${cleaned} توكن منتهي`);
}, 10 * 60 * 1000);

io.on('connection', (socket) => {
    console.log('🚒 جهاز إطفاء متصل');
});

http.listen(3000, () => {
    console.log('🚒 السيرفر شغال على http://localhost:3000');
});
