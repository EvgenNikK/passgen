function extractDomain(input) {
    let str = input.replace(/\s+/g, '').toLowerCase();
    if (!str) return "";

    if (str.includes('@') && !str.includes('/')) {
        return str;
    }

    str = str
        .replace(/^https?:\/\//, '')
        .replace(/[/?#].*$/, '')
        .split(':')[0];

    const parts = str.split('.').filter(Boolean);
    if (parts.length < 2) return str;

    const doubleZones = ['co.uk', 'org.uk', 'com.ua', 'com.ru', 'net.ru', 'org.ru', 'msk.ru', 'spb.ru'];
    const lastTwo = parts.slice(-2).join('.');

    if (parts.length >= 3 && doubleZones.includes(lastTwo)) {
        return parts.slice(-3).join('.');
    }

    return lastTwo;
}

function updatePreview() {
    const domain = extractDomain(document.getElementById('urlInput').value);
    document.getElementById('domainPreview').textContent = domain ? `Домен: ${domain}` : '';
}

// Чистый криптографический генератор (PBKDF2 + SHA-256)
async function generateDeterministicPassword(domain, salt, length = 17) {
    const enc = new TextEncoder();

    // 1. Превращаем соль в криптографический ключ
    const keyMaterial = await crypto.subtle.importKey(
        'raw',
        enc.encode(salt),
        { name: 'PBKDF2' },
        false,
        ['deriveBits']
    );

    // 2. Генерируем 64 байта (512 бит) на основе домена и 100 000 итераций
    const derivedBits = await crypto.subtle.deriveBits(
        {
            name: 'PBKDF2',
            salt: enc.encode(domain),
            iterations: 100000,
            hash: 'SHA-256'
        },
        keyMaterial,
        512
    );

    const bytes = new Uint8Array(derivedBits);

    // 3. Наборы символов
    const upper   = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const lower   = 'abcdefghijklmnopqrstuvwxyz';
    const digits  = '0123456789';
    const special = '~}{^[]@?>=<:-+)(&%"!';
    const all     = upper + lower + digits + special;

    // 4. Гарантируем наличие всех 4 типов символов
    let chars = [
        upper[bytes[0] % upper.length],
        lower[bytes[1] % lower.length],
        digits[bytes[2] % digits.length],
        special[bytes[3] % special.length]
    ];

    // 5. Заполняем оставшуюся длину из общего алфавита
    for (let i = 4; i < length; i++) {
        chars.push(all[bytes[i] % all.length]);
    }

    // 6. Детерминированно перемешиваем символы (алгоритм Фишера — Йетса),
    // чтобы спецсимвол и заглавная буква не стояли всегда в самом начале
    for (let i = chars.length - 1; i > 0; i--) {
        const j = bytes[i + length] % (i + 1);
        [chars[i], chars[j]] = [chars[j], chars[i]];
    }

    return chars.join('');
}

async function generate() {
    const rawUrl = document.getElementById('urlInput').value;
    const salt = document.getElementById('saltInput').value;
    const domain = extractDomain(rawUrl);

    if (!domain) {
        alert('Введите ссылку или домен');
        return;
    }

    if (!salt) {
        alert('Введите секретное слово (соль)');
        return;
    }

    const password = await generateDeterministicPassword(domain, salt, 17);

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
