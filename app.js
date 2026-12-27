const App = {
  STORAGE_KEY: 'saved_bookmarks',
  BIO_KEY: 'bio_vault_v1',
  PIN_MIN: 4,
  LENGTH_MIN: 8,
  LENGTH_MAX: 32,
  LENGTH_DEFAULT: 17,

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

    // Читаем хранилище один раз, собираем итог в Set, пишем один раз в конце.
    const merged = new Set(this.getBookmarks());
    let addedCount = 0;

    parsed.items.forEach(raw => {
      if (typeof raw === 'string') {
        const key = this.extractDomain(raw);
        if (key && !merged.has(key)) {
          merged.add(key);
          addedCount++;
        }
      }
    });

    if (addedCount > 0) {
      const list = [...merged].sort((a, b) => a.localeCompare(b, 'ru'));
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(list));
    }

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

    // 512 бит = 64 байта: хватает для init(4) + fill(до 28) + shuffle(до 32) при len<=32.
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

  // ---------- Биометрия (WebAuthn + AES-GCM) ----------

  _toB64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  },

  _fromB64(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  },

  async isBiometricSupported() {
    if (!window.PublicKeyCredential || !navigator.credentials || !window.isSecureContext) {
      return false;
    }
    try {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch {
      return false;
    }
  },

  hasBiometric() {
    return Boolean(localStorage.getItem(this.BIO_KEY));
  },

  disableBiometric() {
    localStorage.removeItem(this.BIO_KEY);
  },

  async _deriveVaultKey(rawIdBytes, saltBytes) {
    const material = await crypto.subtle.importKey(
      'raw',
      rawIdBytes,
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  },

  async enableBiometric(pinCode) {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = crypto.getRandomValues(new Uint8Array(16));

    const cred = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'Генератор паролей' },
        user: {
          id: userId,
          name: 'offline-user',
          displayName: 'Пользователь'
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 }
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'discouraged'
        },
        timeout: 60000,
        attestation: 'none'
      }
    });

    if (!cred) throw new Error('Не удалось зарегистрировать биометрию');

    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await this._deriveVaultKey(cred.rawId, salt);
    const cipher = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(pinCode)
    );

    localStorage.setItem(this.BIO_KEY, JSON.stringify({
      id: this._toB64(cred.rawId),
      salt: this._toB64(salt),
      iv: this._toB64(iv),
      data: this._toB64(cipher)
    }));
  },

  async unlockPinWithBiometric() {
    const raw = localStorage.getItem(this.BIO_KEY);
    if (!raw) throw new Error('Биометрия не настроена');

    const vault = JSON.parse(raw);
    const credId = this._fromB64(vault.id);
    const challenge = crypto.getRandomValues(new Uint8Array(32));

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [{ type: 'public-key', id: credId }],
        userVerification: 'required',
        timeout: 60000
      }
    });

    if (!assertion) throw new Error('Проверка отменена');

    const key = await this._deriveVaultKey(assertion.rawId, this._fromB64(vault.salt));
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: this._fromB64(vault.iv) },
      key,
      this._fromB64(vault.data)
    );

    return new TextDecoder().decode(plain);
  }
};