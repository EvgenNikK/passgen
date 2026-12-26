const $ = (sel, root = document) => root.querySelector(sel);

const drawer = $('#drawer');
const tabs = [...document.querySelectorAll('[role="tab"]')];
const genInput = $('#site-input');
const domainPreview = $('#domain-preview');
const presetsGrid = $('#presets-grid');

const savedWrap = $('.saved-wrap');
const savedBar = $('#saved-bar');
const savedCount = $('#saved-count');
const savedList = $('#saved-list');
const savedEmpty = $('#saved-empty');
const editToggle = $('#edit-toggle');

const pinModal = $('#pin-modal');
const pinSite = $('#pin-site');
const pinTitle = $('#pin-title');
const pinDots = $('#pin-dots');
const pinOk = $('#pin-ok');
const keypad = $('#keypad');
const keyDel = $('#key-del');
const bioPanel = $('#bio-panel');
const bioBtn = $('#bio-btn');
const bioHint = $('#bio-hint');

const saveDialog = $('#save-dialog');
const saveDialogText = $('#save-dialog-text');
const settingsModal = $('#settings-modal');
const lengthRange = $('#length-range');
const lengthVal = $('#length-val');
const bioToggle = $('#bio-toggle');
const bioCard = $('#bio-card');
const syncModal = $('#sync-modal');
const importInput = $('#import-input');
const aboutModal = $('#about-modal');
const toast = $('#toast');
const toastText = $('span', toast);

let page = 0;
let currentSiteKey = '';
let pendingSaveKey = '';
let pin = '';
let toastTimer;
let previewTimer;
let generating = false;
let bioAttempting = false;
let bioRetryMode = false;      // показывать ли отпечаток на кнопке «стереть»
let pinSetupMode = false;      // PIN-модалка открыта для настройки биометрии
let setupPhase = 0;            // 0 — не в setup, 1 — первый ввод, 2 — повтор
let setupFirstPin = '';

const fullscreenModals = [pinModal, settingsModal, syncModal, aboutModal];
let anyModalOpen = false;

function refreshModalState() {
  anyModalOpen = fullscreenModals.some(m => !m.hidden) || !saveDialog.hidden;
}

function openModal(modal) {
  modal.hidden = false;
  refreshModalState();
}

function closeModal(modal) {
  modal.hidden = true;
  if (modal === pinModal) {
    pin = '';
    bioRetryMode = false;
    if (pinSetupMode) {
      pinSetupMode = false;
      setupPhase = 0;
      setupFirstPin = '';
      bioToggle.checked = false;
    }
  }
  refreshModalState();
}

// ---------- Длина пароля ----------

function syncLengthUI() {
  const len = App.getLength();
  lengthRange.value = len;
  lengthVal.textContent = len;
}

syncLengthUI();

lengthRange.oninput = () => {
  const val = Number(lengthRange.value);
  lengthVal.textContent = val;
  App.setLength(val);
};

// ---------- Пресеты ----------

function renderPresets() {
  presetsGrid.innerHTML = Object.entries(App.KNOWN_BRANDS).map(([key, badge]) => {
    const title = App.formatTitle(key);
    return `
      <button type="button" class="preset-btn" data-name="${title}">
        <span class="brand-dot" style="background: ${badge.bg};">${badge.text}</span>
        <span>${title}</span>
      </button>
    `;
  }).join('');
}

// ---------- Закладки ----------

function renderBookmarks() {
  const list = App.getBookmarks();
  savedBar.hidden = list.length === 0;
  savedEmpty.hidden = list.length > 0;
  savedCount.textContent = `Закладок: ${list.length}`;

  if (list.length === 0) {
    editToggle.checked = false;
    savedWrap.classList.remove('editing');
  }

  const frag = document.createDocumentFragment();

  list.forEach(key => {
    const title = App.formatTitle(key);
    const badge = App.getBadgeStyle(key);

    const item = document.createElement('div');
    item.className = 'saved-item';
    item.dataset.savedSite = key;

    const info = document.createElement('div');
    info.className = 'saved-info';

    const dot = document.createElement('span');
    dot.className = 'brand-dot';
    dot.style.background = badge.bg;
    dot.textContent = badge.text;

    const name = document.createElement('span');
    name.className = 'saved-name';
    name.textContent = title;

    info.append(dot, name);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'del-btn';
    delBtn.dataset.delSite = key;
    delBtn.setAttribute('aria-label', `Удалить ${title}`);
    delBtn.innerHTML = '<svg><use href="icons.svg#trash"/></svg>';

    item.append(info, delBtn);
    frag.append(item);
  });

  savedList.replaceChildren(frag);
}

// ---------- Закрытие модалок по крестику ----------

document.addEventListener('click', (e) => {
  if (e.target.closest('[id$="-close"]')) {
    const modal = e.target.closest('.pin-modal');
    if (modal) closeModal(modal);
  }
});

// ---------- Синхронизация ----------

$('#export-btn').onclick = async () => {
  await App.copyText(App.exportData());
  showToast('Код закладок скопирован — отправьте его на другое устройство');
};

$('#import-btn').onclick = () => {
  try {
    const added = App.importData(importInput.value);
    renderBookmarks();
    syncLengthUI();
    importInput.value = '';
    closeModal(syncModal);
    showToast(added > 0 ? `Добавлено закладок: ${added}` : 'Все закладки из кода уже есть в списке');
  } catch (err) {
    alert(err.message);
  }
};

// ---------- Режим редактирования ----------

editToggle.onchange = () => {
  savedWrap.classList.toggle('editing', editToggle.checked);
};

// ---------- Тост ----------

function showToast(message = 'Пароль скопирован — можно вставить его в поле с паролем', duration = 3500) {
  toastText.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), duration);
}

// ---------- Превью ключа ----------

function updatePreview() {
  const key = App.extractDomain(genInput.value);
  domainPreview.textContent = key ? `Закладка: ${key}` : '';
}

genInput.addEventListener('input', () => {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(updatePreview, 120);
});

// ---------- Вкладки ----------

function setPage(index) {
  const next = Math.max(0, Math.min(tabs.length - 1, index));
  if (next === page) return;
  page = next;
  document.body.dataset.page = page;
  tabs.forEach((t, i) => t.setAttribute('aria-selected', i === page));

  if (page === 0 && editToggle.checked) {
    editToggle.checked = false;
    savedWrap.classList.remove('editing');
  }
}

tabs.forEach((tab, i) => (tab.onclick = () => setPage(i)));

// ---------- Боковое меню ----------

$('#menu-btn').onclick = () => drawer.classList.add('open');

const modalsMap = {
  '#settings': settingsModal,
  '#sync': syncModal,
  '#about': aboutModal
};

drawer.onclick = (e) => {
  const link = e.target.closest('a');
  if (link) {
    e.preventDefault();
    drawer.classList.remove('open');
    const targetModal = modalsMap[link.getAttribute('href')];
    if (targetModal) {
      if (targetModal === syncModal) importInput.value = '';
      openModal(targetModal);
    }
    return;
  }
  if (e.target === drawer) drawer.classList.remove('open');
};

// ---------- Свайпы ----------

let startX = 0;
let startY = 0;
let ignoreSwipe = false;

document.addEventListener('touchstart', (e) => {
  const touch = e.touches[0];
  startX = touch.clientX;
  startY = touch.clientY;
  ignoreSwipe = Boolean(e.target.closest('input[type="range"]'));
}, { passive: true });

document.addEventListener('touchend', (e) => {
  if (ignoreSwipe || anyModalOpen) return;

  const touch = e.changedTouches[0];
  const dx = touch.clientX - startX;
  const dy = touch.clientY - startY;

  if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;

  if (drawer.classList.contains('open')) {
    if (dx < 0) drawer.classList.remove('open');
  } else if (dx > 0 && startX < 35) {
    drawer.classList.add('open');
  } else {
    setPage(page + (dx < 0 ? 1 : -1));
  }
}, { passive: true });

// ---------- ПИН-код: общие помощники ----------

function setPinTitle(text) {
  pinTitle.textContent = text;
}

function updateDots() {
  pinDots.innerHTML = '<span></span>'.repeat(pin.length);
}

function updateOkButton() {
  pinOk.disabled = pin.length < App.PIN_MIN;
}

function updateDelButton() {
  const showBio = bioRetryMode && pin.length === 0 && !pinSetupMode;
  keyDel.classList.toggle('bio-mode', showBio);
  keyDel.setAttribute('aria-label', showBio ? 'Войти по отпечатку' : 'Стереть');
}

function resetPinInput() {
  pin = '';
  updateDots();
  updateOkButton();
  updateDelButton();
}

// ---------- ПИН-код: открытие для генерации ----------

function openPinModal(rawSite) {
  const key = App.extractDomain(rawSite);
  if (!key) return genInput.focus();

  currentSiteKey = key;
  pinSetupMode = false;
  setupPhase = 0;
  setupFirstPin = '';
  resetPinInput();

  pinSite.textContent = App.formatTitle(key);
  setPinTitle('Введите ПИН-код');
  pinOk.disabled = true;

  openModal(pinModal);
  genInput.blur();

  if (App.isBiometricEnabled()) {
    showBioPanel();
    // Авто-вызов системного биометрического запроса через короткую задержку,
    // чтобы анимация открытия модалки успела отрисоваться.
    setTimeout(() => {
      if (!pinModal.hidden && !bioPanel.hidden) attemptBiometric();
    }, 200);
  } else {
    showKeypad(false);
  }
}

// ---------- ПИН-код: открытие для настройки биометрии ----------

function openPinForSetup() {
  currentSiteKey = '';
  pinSetupMode = true;
  setupPhase = 1;
  setupFirstPin = '';
  resetPinInput();

  pinSite.textContent = 'Биометрия';
  setPinTitle('Задайте ПИН-код');
  pinOk.disabled = true;

  openModal(pinModal);
  showKeypad(false);
  genInput.blur();
}

// ---------- Панель биометрии / клавиатура ----------

function showBioPanel() {
  bioPanel.hidden = false;
  keypad.hidden = true;
  bioHint.textContent = 'Приложите палец для входа';
}

function showKeypad(retryBio) {
  bioPanel.hidden = true;
  keypad.hidden = false;
  bioRetryMode = Boolean(retryBio);
  updateDelButton();
}

// ---------- Попытка биометрии ----------

async function attemptBiometric() {
  if (bioAttempting) return;
  bioAttempting = true;

  let ok = false;
  try {
    ok = await App.authenticateBiometric();
  } catch {
    ok = false;
  }

  bioAttempting = false;

  if (ok) {
    const storedPin = App.getBiometricPin();
    if (storedPin && storedPin.length >= App.PIN_MIN) {
      await finishGeneration(storedPin);
      return;
    }
  }

  // Не получилось — показываем клавиатуру, кнопка «стереть» = отпечаток
  showKeypad(true);
}

// ---------- Финальная генерация ----------

async function finishGeneration(salt) {
  if (generating) return;
  generating = true;
  pinOk.disabled = true;

  const siteKey = currentSiteKey;

  try {
    const password = await App.generatePassword(siteKey, salt);
    await App.copyText(password);
    closeModal(pinModal);
    showToast();

    if (!App.hasBookmark(siteKey)) openSaveDialog(siteKey);
  } catch (err) {
    closeModal(pinModal);
    alert('Не удалось создать пароль: ' + err.message);
  } finally {
    generating = false;
  }
}

// ---------- Финальная настройка биометрии ----------

async function finishSetupBiometric(pinValue) {
  if (generating) return;
  generating = true;
  pinOk.disabled = true;

  try {
    await App.registerBiometric(pinValue);
    pinSetupMode = false;
    setupPhase = 0;
    setupFirstPin = '';
    closeModal(pinModal);
    showToast('Вход по отпечатку активирован', 3000);
    updateBioUI();
  } catch (err) {
    pinSetupMode = false;
    setupPhase = 0;
    setupFirstPin = '';
    closeModal(pinModal);
    bioToggle.checked = false;
    alert('Не удалось настроить: ' + err.message);
  } finally {
    generating = false;
  }
}

// ---------- Диалог сохранения ----------

function openSaveDialog(key) {
  pendingSaveKey = key;
  saveDialogText.textContent = '';

  const strong = document.createElement('strong');
  strong.textContent = `«${App.formatTitle(key)}»`;

  saveDialogText.append('Сервиса ', strong, ' ещё нет в закладках. Добавить?');
  saveDialog.hidden = false;
  refreshModalState();
}

function closeSaveDialog() {
  saveDialog.hidden = true;
  pendingSaveKey = '';
  refreshModalState();
}

$('#save-no').onclick = closeSaveDialog;

$('#save-yes').onclick = () => {
  if (pendingSaveKey) {
    App.addBookmark(pendingSaveKey);
    renderBookmarks();
  }
  closeSaveDialog();
};

// ---------- Клики на вкладках ----------

$('#gen').addEventListener('click', (e) => {
  const preset = e.target.closest('.preset-btn');
  if (preset) {
    genInput.value = preset.dataset.name;
    updatePreview();
    openPinModal(preset.dataset.name);
    return;
  }
  if (e.target.closest('.btn')) openPinModal(genInput.value);
});

savedList.addEventListener('click', (e) => {
  const delBtn = e.target.closest('.del-btn');
  if (delBtn) {
    App.removeBookmark(delBtn.dataset.delSite);
    renderBookmarks();
    return;
  }
  if (savedWrap.classList.contains('editing')) return;

  const item = e.target.closest('.saved-item');
  if (item) openPinModal(item.dataset.savedSite);
});

// ---------- Кнопка биометрии на панели ----------

bioBtn.onclick = () => attemptBiometric();

// ---------- Цифровая клавиатура ----------

$('#keypad').onclick = async (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;

  // Кнопка «стереть» / «отпечаток»
  if (btn.classList.contains('del')) {
    if (btn.classList.contains('bio-mode')) {
      await attemptBiometric();
      return;
    }
    pin = pin.slice(0, -1);
    updateDots();
    updateOkButton();
    updateDelButton();
    return;
  }

  // Кнопка «готово»
  if (btn.classList.contains('ok')) {
    if (generating || pin.length < App.PIN_MIN) return;

    if (pinSetupMode) {
      if (setupPhase === 1) {
        setupFirstPin = pin;
        setupPhase = 2;
        resetPinInput();
        setPinTitle('Повторите ПИН-код');
        return;
      }
      if (setupPhase === 2) {
        if (pin !== setupFirstPin) {
          setupPhase = 1;
          setupFirstPin = '';
          resetPinInput();
          setPinTitle('Задайте ПИН-код');
          showToast('ПИН-коды не совпадают', 2000);
          return;
        }
        await finishSetupBiometric(pin);
        return;
      }
    }

    await finishGeneration(pin);
    return;
  }

  // Цифра
  pin += btn.textContent;
  updateDots();
  updateOkButton();
  updateDelButton();
};

// ---------- Тумблер биометрии в настройках ----------

function updateBioUI() {
  bioToggle.checked = App.isBiometricEnabled();
}

bioToggle.onchange = async () => {
  if (bioToggle.checked) {
    const available = await App.isBiometricAvailable();
    if (!available) {
      bioToggle.checked = false;
      alert('На этом устройстве биометрия недоступна');
      return;
    }
    bioToggle.checked = false; // включится уже после успешной настройки
    openPinForSetup();
    return;
  }

  // Выключение
  App.disableBiometric();
  updateBioUI();
  showToast('Вход по отпечатку отключён', 2500);
};

// ---------- Инициализация ----------

renderPresets();
renderBookmarks();
updateBioUI();

// Скрываем карточку биометрии, если платформа её не поддерживает
App.isBiometricAvailable().then(available => {
  if (!available && bioCard) bioCard.hidden = true;
});

if (!localStorage.getItem('first_visit_done')) {
  localStorage.setItem('first_visit_done', '1');
  openModal(aboutModal);
}

// ---------- Service Worker ----------

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// ---------- Установка PWA ----------

let deferredPrompt;
const installBtns = [$('#install-link'), $('#install-about-btn')].filter(Boolean);

const setInstallVisible = (visible) => {
  installBtns.forEach(btn => (btn.hidden = !visible));
};

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  window.navigator.standalone === true;

const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function showIosInstallHelp() {
  const backdrop = document.createElement('div');
  backdrop.className = 'dialog-backdrop';

  const box = document.createElement('div');
  box.className = 'dialog-box';

  const h3 = document.createElement('h3');
  h3.textContent = 'Установка на iPhone / iPad';

  const p = document.createElement('p');
  p.textContent = 'В меню браузера выберите «Поделиться» → «На экран „Домой“».';

  const actions = document.createElement('div');
  actions.className = 'dialog-actions';

  const ok = document.createElement('button');
  ok.type = 'button';
  ok.className = 'dialog-btn confirm';
  ok.textContent = 'Понятно';
  ok.onclick = () => backdrop.remove();

  actions.append(ok);
  box.append(h3, p, actions);
  backdrop.append(box);

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) backdrop.remove();
  });

  document.body.append(backdrop);
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  setInstallVisible(true);
});

installBtns.forEach(btn => {
  btn.onclick = async (e) => {
    e.preventDefault();
    drawer.classList.remove('open');

    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') setInstallVisible(false);
      deferredPrompt = null;
      return;
    }

    if (isIOS()) showIosInstallHelp();
  };
});

window.addEventListener('appinstalled', () => {
  setInstallVisible(false);
  deferredPrompt = null;
});

if (isStandalone()) {
  setInstallVisible(false);
} else if (isIOS()) {
  setInstallVisible(true);
}