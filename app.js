const App = {
  STORAGE_KEY: 'saved_bookmarks',
  PIN_MIN: 4,
  LENGTH_MIN: 8,
  LENGTH_MAX: 32,
  LENGTH_DEFAULT: 17,

  BIO_KEYS: {
    ENABLED: 'bio_enabled',
    PIN: 'bio_pin',
    CRED_ID: 'bio_cred_id',
    USER_ID: 'bio_user_id'
  },

  KNOWN_BRANDS: {
    'госуслуги': { bg: '#0d4cd3', text: 'Г' },
    'google':    { bg: '#ea4335', text: 'G' },
    'яндекс':    { bg: '#fc3f1d', text: 'Я' },
    'mail.ru':   { bg: '#005ff9', text: '@' },
    'вконтакте': { bg: '#0077ff', text: 'VK' },
    'сбербанк':  { bg: '#21a038', text: 'С' }
  },

  getLength() {
    const v = Number(localStorage.getItem('pwd_length'));
    return (v >= this.LENGTH_MIN && v <= this.LENGTH_MAX) ? v : this.LENGTH_DEFAULT;
  },

  setLength(len) {
    const v = Math.max(this.LENGTH_MIN, Math.min(this.LENGTH_MAX, Number(len) || this.LENGTH_DEFAULT));
    localStorage.setItem('pwd_length', String(v));
  },

  extractDomain(input) {
    let str = String(input ?? '').trim().toLowerCase();
    if (!str) return '';

    if (str.includes('@') && !str.includes('/')) {
      return str.replace(/\s+/g, '');
    }

    if (str.includes('://') || str.includes('/') || (str.includes('.') && !str.includes(' '))) {
      str = str
        .replace(/\s+/g, '')
        .replace(/^https?:\/\//, '')
        .replace(/^www\./, '')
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

    return str.replace(/\s+/g, ' ');
  },

  formatTitle(key) {
    return key ? key.charAt(0).toUpperCase() + key.slice(1) : '';
  },

  getBadgeStyle(key) {
    if (this.KNOWN_BRANDS[key]) return this.KNOWN_BRANDS[key];

    const palette = ['#0070ff', '#0d9488', '#7c3aed', '#db2777', '#ea580c', '#2563eb', '#059669'];
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
      hash = key.charCodeAt(i) + ((hash << 5) - hash);
    }
    return {
      bg: palette[Math.abs(hash) % palette.length],
      text: key.charAt(0).toUpperCase()
    };
  },

  getBookmarks() {
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(list)) return [];
      return list
        .filter(x => typeof x === 'string' && x.length > 0)
        .sort((a, b) => a.localeCompare(b, 'ru'));
    } catch {
      return [];
    }
  },

  hasBookmark(key) {
    return this.getBookmarks().includes(key);
  },

  addBookmark(key) {
    if (typeof key !== 'string' || !key) return;
    const list = this.getBookmarks();
    if (!list.includes(key)) {
      list.push(key);
      list.sort((a, b) => a.localeCompare(b, 'ru'));
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(list));
    }
  },

  removeBookmark(key) {
    const list = this.getBookmarks().filter(item => item !== key);
    localStorage.setItem(this.STORAGE_KEY, JSON.stringify(list));
  },

  exportData() {
    const payload = { v: 1, len: this.getLength(), items: this.getBookmarks() };
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  },

  importData(code) {
    const clean = String(code ?? '').trim();
    if (!clean) throw new Error('Вставьте код для загрузки');

    let parsed;
    try {
      const binary = atob(clean);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      parsed = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new Error('Неверный формат кода');
    }

    if (!parsed || !Array.isArray(parsed.items)) {
      throw new Error('В коде не найдены закладки');
    }

    let addedCount = 0;
    parsed.items.forEach(raw => {
      if (typeof raw === 'string') {
        const key = this.extractDomain(raw);
        if (key && !this.hasBookmark(key)) {
          this.addBookmark(key);
          addedCount++;
        }
      }
    });

    const len = Number(parsed.len);
    if (len >= this.LENGTH_MIN && len <= this.LENGTH_MAX) {
      this.setLength(len);
    }

    return addedCount;
  },

  async generatePassword(domain, salt, length = this.getLength()) {
    const len = Math.max(this.LENGTH_MIN, Math.min(this.LENGTH_MAX, Number(length) || this.LENGTH_DEFAULT));
    const enc = new TextEncoder();

    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(String(salt ?? '')),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );

    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: enc.encode(String(domain ?? '')),
        iterations: 100000,
        hash: 'SHA-256'
      },
      keyMaterial,
      512
    );

    const bytes = new Uint8Array(derivedBits);
    const upper   = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const lower   = 'abcdefghijklmnopqrstuvwxyz';
    const digits  = '0123456789';
    const special = '~}{^[]@?>=<:-+)(&%"!';
    const all     = upper + lower + digits + special;

    const chars = [
      upper[bytes[0] % upper.length],
      lower[bytes[1] % lower.length],
      digits[bytes[2] % digits.length],
      special[bytes[3] % special.length]
    ];

    for (let i = 4; i < len; i++) {
      chars.push(all[bytes[i] % all.length]);
    }

    for (let i = chars.length - 1; i > 0; i--) {
      const j = bytes[i + len] % (i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }

    return chars.join('');
  },

  async copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  },

  // ---------- БИОМЕТРИЯ (WebAuthn) ----------

  isBiometricSupported() {
    return Boolean(window.PublicKeyCredential && navigator.credentials);
  },

  async isBiometricAvailable() {
    if (!this.isBiometricSupported()) return false;
    try {
      if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
        return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      }
      return false;
    } catch {
      return false;
    }
  },

  isBiometricEnabled() {
    return (
      localStorage.getItem(this.BIO_KEYS.ENABLED) === '1' &&
      Boolean(localStorage.getItem(this.BIO_KEYS.PIN)) &&
      Boolean(localStorage.getItem(this.BIO_KEYS.CRED_ID))
    );
  },

  _xorObfuscate(str, key) {
    const s = new TextEncoder().encode(str);
    const k = new TextEncoder().encode(key);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s[i] ^ k[i % k.length];
    let bin = '';
    for (let i = 0; i < out.length; i++) bin += String.fromCharCode(out[i]);
    return btoa(bin);
  },

  _xorDeobfuscate(b64, key) {
    const bin = atob(b64);
    const s = Uint8Array.from(bin, c => c.charCodeAt(0));
    const k = new TextEncoder().encode(key);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s[i] ^ k[i % k.length];
    return new TextDecoder().decode(out);
  },

  _getOrCreateUserId() {
    let b64 = localStorage.getItem(this.BIO_KEYS.USER_ID);
    if (!b64) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      b64 = btoa(String.fromCharCode(...bytes));
      localStorage.setItem(this.BIO_KEYS.USER_ID, b64);
    }
    return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  },

  async registerBiometric(pin) {
    if (typeof pin !== 'string' || pin.length < this.PIN_MIN) {
      throw new Error('ПИН-код слишком короткий');
    }
    if (!this.isBiometricSupported()) {
      throw new Error('Биометрия не поддерживается браузером');
    }

    const challenge = crypto.getRandomValues(new Uint8Array(32));

    let cred;
    try {
      cred = await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'Генератор паролей' },
          user: {
            id: this._getOrCreateUserId(),
            name: 'local-user',
            displayName: 'Локальный пользователь'
          },
          pubKeyCredParams: [
            { alg: -7, type: 'public-key' },
            { alg: -257, type: 'public-key' }
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
            residentKey: 'preferred'
          },
          timeout: 60000,
          attestation: 'none'
        }
      });
    } catch (err) {
      if (err && err.name === 'NotAllowedError') {
        throw new Error('Подтверждение отменено или биометрия недоступна');
      }
      throw new Error(err && err.message ? err.message : 'Не удалось создать ключ');
    }

    if (!cred || !cred.rawId) {
      throw new Error('Браузер не вернул идентификатор ключа');
    }

    const credIdB64 = btoa(String.fromCharCode(...new Uint8Array(cred.rawId)));
    const obfPin = this._xorObfuscate(pin, credIdB64);

    localStorage.setItem(this.BIO_KEYS.ENABLED, '1');
    localStorage.setItem(this.BIO_KEYS.CRED_ID, credIdB64);
    localStorage.setItem(this.BIO_KEYS.PIN, obfPin);
  },

  async authenticateBiometric() {
    if (!this.isBiometricEnabled()) return false;

    const credIdB64 = localStorage.getItem(this.BIO_KEYS.CRED_ID);
    if (!credIdB64) return false;

    try {
      const credId = Uint8Array.from(atob(credIdB64), c => c.charCodeAt(0));
      const challenge = crypto.getRandomValues(new Uint8Array(32));

      await navigator.credentials.get({
        publicKey: {
          challenge,
          allowCredentials: [{ type: 'public-key', id: credId }],
          userVerification: 'required',
          timeout: 60000
        }
      });
      return true;
    } catch {
      return false;
    }
  },

  getBiometricPin() {
    if (!this.isBiometricEnabled()) return null;
    const credId = localStorage.getItem(this.BIO_KEYS.CRED_ID);
    const obf = localStorage.getItem(this.BIO_KEYS.PIN);
    if (!credId || !obf) return null;
    try {
      return this._xorDeobfuscate(obf, credId);
    } catch {
      return null;
    }
  },

  disableBiometric() {
    localStorage.removeItem(this.BIO_KEYS.ENABLED);
    localStorage.removeItem(this.BIO_KEYS.PIN);
    localStorage.removeItem(this.BIO_KEYS.CRED_ID);
  }
};