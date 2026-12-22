// --- ТЕМА BOOTSTRAP 5.3 (light / dark / auto) ---
const THEMES = ['light', 'dark', 'auto'];
const THEME_NAMES = { light: 'Светлая', dark: 'Тёмная', auto: 'Авто' };

function applyTheme(mode) {
    localStorage.setItem('app_theme', mode);
    const resolved = mode === 'auto'
        ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : mode;
    document.documentElement.setAttribute('data-bs-theme', resolved);
    const btn = document.getElementById('themeBtn');
    if (btn) btn.title = `Тема: ${THEME_NAMES[mode]}`;
}

function cycleTheme() {
    const current = localStorage.getItem('app_theme') || 'light';
    const next = THEMES[(THEMES.indexOf(current) + 1) % THEMES.length];
    applyTheme(next);
}

applyTheme(localStorage.getItem('app_theme') || 'light');

// --- МЕНЮ И ВКЛАДКИ ---
function toggleDrawer(open) {
    document.getElementById('androidDrawer').classList.toggle('show', open);
    document.getElementById('drawerBackdrop').classList.toggle('show', open);
}

function drawerAction(name) {
    toggleDrawer(false);
    alert(`Раздел «${name}» пока в разработке.`);
}

function switchTab(tabNum) {
    document.getElementById('tab-btn-1').classList.toggle('active', tabNum === 1);
    document.getElementById('tab-btn-2').classList.toggle('active', tabNum === 2);
    document.getElementById('tab-content-1').classList.toggle('d-none', tabNum !== 1);
    document.getElementById('tab-content-2').classList.toggle('d-none', tabNum !== 2);
    if (tabNum === 2) renderSites();
}

// --- ПИН-КОД ПО ЗАПРОСУ ---
const SAVED_PIN = localStorage.getItem('app_pin') || '1234';
let currentPin = '';
let onPinSuccess = null;

function requestPin(callback) {
    onPinSuccess = callback;
    currentPin = '';
    updateDots();
    document.getElementById('pin-error').classList.add('d-none');
    document.getElementById('pin-lock-screen').classList.remove('d-none');
}

function cancelPin() {
    onPinSuccess = null;
    currentPin = '';
    updateDots();
    document.getElementById('pin-lock-screen').classList.add('d-none');
}

function updateDots() {
    document.querySelectorAll('#pin-dots .pin-dot').forEach((dot, idx) => {
        dot.classList.toggle('filled', idx < currentPin.length);
    });
}

function pressNum(num) {
    if (currentPin.length < 4) {
        currentPin += num;
        updateDots();
        document.getElementById('pin-error').classList.add('d-none');
    }
    if (currentPin.length === 4) {
        setTimeout(() => {
            if (currentPin === SAVED_PIN) {
                document.getElementById('pin-lock-screen').classList.add('d-none');
                if (typeof onPinSuccess === 'function') onPinSuccess();
                onPinSuccess = null;
            } else {
                document.getElementById('pin-error').classList.remove('d-none');
            }
            currentPin = '';
            updateDots();
        }, 120);
    }
}

function backspacePin() {
    currentPin = currentPin.slice(0, -1);
    updateDots();
}

// --- WEBAUTHN ---
async function triggerWebAuthn() {
    if (!window.PublicKeyCredential) {
        alert('WebAuthn не поддерживается в этом браузере.');
        return;
    }
    try {
        let credId = localStorage.getItem('webauthn_cred_id');
        if (!credId) {
            const cred = await navigator.credentials.create({
                publicKey: {
                    challenge: crypto.getRandomValues(new Uint8Array(32)),
                    rp: { name: "Генератор паролей" },
                    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "user@local", displayName: "Владелец" },
                    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
                    authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required" },
                    timeout: 60000
                }
            });
            localStorage.setItem('webauthn_cred_id', btoa(String.fromCharCode(...new Uint8Array(cred.rawId))));
        } else {
            const rawBytes = Uint8Array.from(atob(credId), c => c.charCodeAt(0));
            await navigator.credentials.get({
                publicKey: {
                    challenge: crypto.getRandomValues(new Uint8Array(32)),
                    allowCredentials: [{ type: "public-key", id: rawBytes }],
                    userVerification: "required",
                    timeout: 60000
                }
            });
        }
        document.getElementById('pin-lock-screen').classList.add('d-none');
        if (typeof onPinSuccess === 'function') onPinSuccess();
        onPinSuccess = null;
    } catch {
        alert('Биометрия не подтверждена или отменена.');
    }
}

// --- СПИСОК САЙТОВ В LOCALSTORAGE ---
function getSavedSites() {
    return JSON.parse(localStorage.getItem('passgen_sites') || '[]');
}

function generateAndSave() {
    const site = document.getElementById('urlInput').value.trim();
    if (!site) {
        if (typeof generate === 'function') generate();
        return;
    }
    // Запрашиваем ПИН-код после ввода сайта перед генерацией и сохранением
    requestPin(() => {
        const sites = getSavedSites();
        if (!sites.includes(site)) {
            sites.unshift(site);
            localStorage.setItem('passgen_sites', JSON.stringify(sites));
        }
        if (typeof generate === 'function') generate();
    });
}

function selectSite(site) {
    document.getElementById('urlInput').value = site;
    if (typeof updatePreview === 'function') updatePreview();
    switchTab(1);
}

function deleteSite(e, site) {
    e.stopPropagation();
    const sites = getSavedSites().filter(s => s !== site);
    localStorage.setItem('passgen_sites', JSON.stringify(sites));
    renderSites();
}

function renderSites() {
    const container = document.getElementById('savedSitesList');
    const sites = getSavedSites();
    if (!sites.length) {
        container.innerHTML = '<div class="text-center text-secondary py-4 small">Список пуст. Сгенерируйте пароль на первой вкладке, и сайт сохранится здесь.</div>';
        return;
    }
    container.innerHTML = '';
    sites.forEach(site => {
        const row = document.createElement('div');
        row.className = 'list-group-item list-group-item-action d-flex justify-content-between align-items-center px-2 py-3';
        row.style.cursor = 'pointer';
        row.onclick = () => selectSite(site);

        const title = document.createElement('span');
        title.className = 'text-truncate fw-medium me-2';
        title.textContent = site;

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-sm btn-outline-danger border-0';
        delBtn.textContent = '✕';
        delBtn.onclick = (e) => deleteSite(e, site);

        row.append(title, delBtn);
        container.appendChild(row);
    });
}

// --- КНОПКИ ВСТАВКИ И СОЛИ ---
async function pasteUrl() {
    try {
        document.getElementById('urlInput').value = await navigator.clipboard.readText();
        if (typeof updatePreview === 'function') updatePreview();
    } catch {
        alert('Браузер заблокировал авто-вставку. Вставьте ссылку вручную.');
    }
}

function toggleSalt() {
    const input = document.getElementById('saltInput');
    const btn = document.getElementById('toggleSaltBtn');
    const isPass = input.type === 'password';
    input.type = isPass ? 'text' : 'password';
    btn.textContent = isPass ? 'Скрыть' : 'Показать';
}