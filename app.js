function extractDomain(input) {
    // 1. Убираем пробелы и приводим к нижнему регистру
    let str = input.replace(/\s+/g, '').toLowerCase();
    if (!str) return "";

    // 2. Если это чистый email (нет слэшей и протокола, но есть @), возвращаем как есть
    if (str.includes('@') && !str.includes('/')) {
        return str;
    }

    // 3. Отрезаем протокол, пути (/), параметры (?), якоря (#) и порт (:)
    str = str
        .replace(/^https?:\/\//, '')
        .replace(/[/?#].*$/, '')
        .split(':')[0];

    // 4. Разбиваем по точкам
    const parts = str.split('.').filter(Boolean);

    // Если точек нет (например, "госуслуги") — возвращаем слово
    if (parts.length < 2) {
        return str;
    }

    // 5. Учитываем популярные двойные зоны (если частей >= 3)
    const doubleZones = ['co.uk', 'org.uk', 'com.ua', 'com.ru', 'net.ru', 'org.ru', 'msk.ru', 'spb.ru'];
    const lastTwo = parts.slice(-2).join('.');

    if (parts.length >= 3 && doubleZones.includes(lastTwo)) {
        return parts.slice(-3).join('.');
    }

    return lastTwo;
}

function updatePreview() {
    const domain = extractDomain(document.getElementById('urlInput').value);
    document.getElementById('domainPreview').textContent = domain ? `${domain}` : '';
}

function transformPassword(rawPwd) {
    // Разбиваем 17 символов в массив
    let chars = rawPwd.split('');
    
    // Наборы спецсимволов (по 10 символов, индексы 0..9)
    const startSpecials = '~}{^[]@?>=';
    const endSpecials   = '<:-+)(&%"!';

    // --- 1. ПРОХОД С НАЧАЛА (индексы от 1 до 15, первый [0] и последний [16] не трогаем) ---
    let startLetterDone = false;
    let startDigitDone = false;

    for (let i = 1; i < chars.length - 1; i++) {
        const ch = chars[i];
        const isDigit = /\d/.test(ch);

        if (!isDigit && !startLetterDone) {
            chars[i] = ch.toUpperCase();
            startLetterDone = true;
        } else if (isDigit && !startDigitDone) {
            // Берем спецсимвол по счетчику цикла (i % 10 защитит от выхода за пределы 10 символов)
            chars[i] = startSpecials[i % startSpecials.length];
            startDigitDone = true;
        }

        // Если и буква, и цифра в начале заменены — выходим из цикла
        if (startLetterDone && startDigitDone) break;
    }

    // --- 2. ПРОХОД С КОНЦА (индексы от 15 вниз до 1) ---
    let endLetterDone = false;
    let endDigitDone = false;
    let backStep = 1; // Счетчик шагов с конца (начинаем с 1, как при пропуске последнего символа)

    for (let i = chars.length - 2; i >= 1; i--) {
        const ch = chars[i];
        const isDigit = /\d/.test(ch);

        if (!isDigit && !endLetterDone) {
            chars[i] = ch.toUpperCase();
            endLetterDone = true;
        } else if (isDigit && !endDigitDone) {
            chars[i] = endSpecials[backStep % endSpecials.length];
            endDigitDone = true;
        }

        if (endLetterDone && endDigitDone) break;
        backStep++;
    }

    return chars.join('');
}

function generate() {
    const rawUrl = document.getElementById('urlInput').value;
    const salt = document.getElementById('saltInput').value;
    const domain = extractDomain(rawUrl);

    if (!domain) {
        alert('Введите ссылку или домен');
        return;
    }

    const hash = md5(domain + salt + '\n');
    const base17 = hash.slice(0, 17);
    
    // Применяем ваш алгоритм замены символов
    const password = transformPassword(base17);

    document.getElementById('passwordOutput').textContent = password;
    document.getElementById('copyBtn').textContent = 'Скопировать';
}

function copyPassword() {
    const pwd = document.getElementById('passwordOutput').textContent;
    if (pwd === 'Здесь появится пароль') return;

    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(pwd).then(() => {
            document.getElementById('copyBtn').textContent = 'Скопировано!';
        });
    } else {
        const textArea = document.createElement("textarea");
        textArea.value = pwd;
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand("copy");
        document.body.removeChild(textArea);
        document.getElementById('copyBtn').textContent = 'Скопировано!';
    }
}

// Компактная реализация MD5
function md5(str) {
    function cmn(q, a, b, x, s, t) {
        a = add32(add32(a, q), add32(x, t));
        return add32((a << s) | (a >>> (32 - s)), b);
    }
    function ff(a, b, c, d, x, s, t) { return cmn((b & c) | ((~b) & d), a, b, x, s, t); }
    function gg(a, b, c, d, x, s, t) { return cmn((b & d) | (c & (~d)), a, b, x, s, t); }
    function hh(a, b, c, d, x, s, t) { return cmn(b ^ c ^ d, a, b, x, s, t); }
    function ii(a, b, c, d, x, s, t) { return cmn(c ^ (b | (~d)), a, b, x, s, t); }

    function md5cycle(x, k) {
        let a = x[0], b = x[1], c = x[2], d = x[3];
        a = ff(a, b, c, d, k[0], 7, -680876936); d = ff(d, a, b, c, k[1], 12, -389564586); c = ff(c, d, a, b, k[2], 17, 606105819); b = ff(b, c, d, a, k[3], 22, -1044525330);
        a = ff(a, b, c, d, k[4], 7, -176418897); d = ff(d, a, b, c, k[5], 12, 1200080426); c = ff(c, d, a, b, k[6], 17, -1473231341); b = ff(b, c, d, a, k[7], 22, -45705983);
        a = ff(a, b, c, d, k[8], 7, 1770035416); d = ff(d, a, b, c, k[9], 12, -1958414417); c = ff(c, d, a, b, k[10], 17, -42063); b = ff(b, c, d, a, k[11], 22, -1990404162);
        a = ff(a, b, c, d, k[12], 7, 1804603682); d = ff(d, a, b, c, k[13], 12, -40341101); c = ff(c, d, a, b, k[14], 17, -1502002290); b = ff(b, c, d, a, k[15], 22, 1236535329);

        a = gg(a, b, c, d, k[1], 5, -165796510); d = gg(d, a, b, c, k[6], 9, -1069501632); c = gg(c, d, a, b, k[11], 14, 643717713); b = gg(b, c, d, a, k[0], 20, -373897302);
        a = gg(a, b, c, d, k[5], 5, -701558691); d = gg(d, a, b, c, k[10], 9, 38016083); c = gg(c, d, a, b, k[15], 14, -660478335); b = gg(b, c, d, a, k[4], 20, -405537848);
        a = gg(a, b, c, d, k[9], 5, 568446438); d = gg(d, a, b, c, k[14], 9, -1019803690); c = gg(c, d, a, b, k[3], 14, -187363961); b = gg(b, c, d, a, k[8], 20, 1163531501);
        a = gg(a, b, c, d, k[13], 5, -1444681467); d = gg(d, a, b, c, k[2], 9, -51403784); c = gg(c, d, a, b, k[7], 14, 1735328473); b = gg(b, c, d, a, k[12], 20, -1926607734);

        a = hh(a, b, c, d, k[5], 4, -378558); d = hh(d, a, b, c, k[8], 11, -2022574463); c = hh(c, d, a, b, k[11], 16, 1839030562); b = hh(b, c, d, a, k[14], 23, -35309556);
        a = hh(a, b, c, d, k[1], 4, -1530992060); d = hh(d, a, b, c, k[4], 11, 1272893353); c = hh(c, d, a, b, k[7], 16, -155497632); b = hh(b, c, d, a, k[10], 23, -1094730640);
        a = hh(a, b, c, d, k[13], 4, 681279174); d = hh(d, a, b, c, k[0], 11, -358537222); c = hh(c, d, a, b, k[3], 16, -722521979); b = hh(b, c, d, a, k[6], 23, 76029189);
        a = hh(a, b, c, d, k[9], 4, -640364487); d = hh(d, a, b, c, k[12], 11, -421815835); c = hh(c, d, a, b, k[15], 16, 530742520); b = hh(b, c, d, a, k[2], 23, -995338651);

        a = ii(a, b, c, d, k[0], 6, -198630844); d = ii(d, a, b, c, k[7], 10, 1126891415); c = ii(c, d, a, b, k[14], 15, -1416354905); b = ii(b, c, d, a, k[5], 21, -57434055);
        a = ii(a, b, c, d, k[12], 6, 1700485571); d = ii(d, a, b, c, k[3], 10, -1894986606); c = ii(c, d, a, b, k[10], 15, -1051523); b = ii(b, c, d, a, k[1], 21, -2054922799);
        a = ii(a, b, c, d, k[8], 6, 1873313359); d = ii(d, a, b, c, k[15], 10, -30611744); c = ii(c, d, a, b, k[6], 15, -1560198380); b = ii(b, c, d, a, k[13], 21, 1309151649);
        a = ii(a, b, c, d, k[4], 6, -145523070); d = ii(d, a, b, c, k[11], 10, -1120210379); c = ii(c, d, a, b, k[2], 15, 718787259); b = ii(b, c, d, a, k[9], 21, -343485551);

        x[0] = add32(a, x[0]); x[1] = add32(b, x[1]); x[2] = add32(c, x[2]); x[3] = add32(d, x[3]);
    }

    function md5blk(s) {
        let md5blks = [], i;
        for (i = 0; i < 64; i += 4) {
            md5blks[i >> 2] = s.charCodeAt(i) + (s.charCodeAt(i + 1) << 8) + (s.charCodeAt(i + 2) << 16) + (s.charCodeAt(i + 3) << 24);
        }
        return md5blks;
    }

    function add32(a, b) { return (a + b) & 0xFFFFFFFF; }

    str = unescape(encodeURIComponent(str));
    let n = str.length, state = [1732584193, -271733879, -1732584194, 271733878], i;
    for (i = 64; i <= str.length; i += 64) {
        md5cycle(state, md5blk(str.substring(i - 64, i)));
    }
    str = str.substring(i - 64);
   let tail = [];
    for (i = 0; i < str.length; i++) tail[i >> 2] |= str.charCodeAt(i) << ((i % 4) << 3);
    tail[i >> 2] |= 0x80 << ((i % 4) << 3);
    if (i > 55) { md5cycle(state, tail); for (i = 0; i < 16; i++) tail[i] = 0; }
    tail[14] = n * 8;
    md5cycle(state, tail);

    const hex_chr = '0123456789abcdef'.split('');
    let s = '';
    for (i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
            s += hex_chr[(state[i] >> (j * 8 + 4)) & 0x0F] + hex_chr[(state[i] >> (j * 8)) & 0x0F];
        }
    }
    return s;
}
