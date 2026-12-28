/**
 * ui.js — весь слой работы с DOM.
 * Связывает разметку из index.html с логикой из app.js.
 */

/* Короткий хелпер для querySelector */
const $ = (sel, root = document) => root.querySelector(sel);

/* ---------- Ссылки на ключевые DOM-элементы ---------- */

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

/* Новое: поиск по закладкам */
const searchBar = $('#search-bar');
const savedSearch = $('#saved-search');
const searchEmpty = $('#search-empty');

/* Новое: настройки стартовой страницы и поиска */
const startPageSelect = $('#start-page-select');
const searchToggle = $('#search-toggle');

const pinModal = $('#pin-modal');
const pinSite = $('#pin-site');
const pinTitle = $('#pin-title');
const pinDots = $('#pin-dots');
const pinDel = $('#pin-del');
const pinOk = $('#pin-ok');
const saveDialog = $('#save-dialog');
const saveDialogText = $('#save-dialog-text');
const settingsModal = $('#settings-modal');
const bioCard = $('#bio-card');
const bioToggle = $('#bio-toggle');
const lengthRange = $('#length-range');
const lengthVal = $('#length-val');
const syncModal = $('#sync-modal');
const importInput = $('#import-input');
const aboutModal = $('#about-modal');
const toast = $('#toast');
const toastText = $('span', toast);

/* ---------- Состояние модуля ---------- */

let page = 0;                  // текущая вкладка (0 — генератор, 1 — сохранённые)
let currentSiteKey = '';       // ключ сервиса, для которого открыт ПИН-модал
let pendingSaveKey = '';       // ключ, который ждёт ответа в диалоге «Добавить?»
let pin = '';                  // набранные цифры ПИН-кода
let pinMode = 'generate';      // 'generate' | 'bio-setup' | 'bio-confirm'
let setupPinFirst = '';        // первый ввод ПИН-кода при настройке биометрии
let lastDelIcon = '';          // какая иконка сейчас на кнопке .del (чтобы не дёргать DOM)
let toastTimer;
let previewTimer;
let generating = false;        // защита от двойного клика по «Готово»
let bioSupported = false;

/* Кэш: открыто ли любое полноэкранное модальное окно (для свайпов) */
const fullscreenModals = [pinModal, settingsModal, syncModal, aboutModal];
let anyModalOpen = false;

/** Пересчитывает флаг anyModalOpen после открытия/закрытия любой модалки. */
function refreshModalState() {
  anyModalOpen = fullscreenModals.some(m => !m.hidden) || !saveDialog.hidden;
}

/** Открывает модалку и обновляет флаг. */
function openModal(modal) {
  modal.hidden = false;
  refreshModalState();
}

/**
 * Закрывает модалку.
 * Если закрывается ПИН-модал в режиме настройки биометрии — возвращаемся в настройки,
 * чтобы пользователь не остался «в никуда».
 */
function closeModal(modal) {
  modal.hidden = true;
  if (modal === pinModal) {
    const wasBioSetup = pinMode !== 'generate';
    pin = '';
    setupPinFirst = '';
    pinMode = 'generate';
    if (wasBioSetup) openModal(settingsModal);
  }
  refreshModalState();
}

/* ---------- Длина пароля (слайдер в настройках) ---------- */

/** Синхронизирует UI слайдера с текущим значением из localStorage. */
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

/* ---------- Биометрия ---------- */

/* Асинхронно проверяем поддержку и показываем карточку, если ОС/браузер умеют */
(async () => {
  bioSupported = await App.isBiometricSupported();
  if (bioSupported) {
    bioCard.hidden = false;
    bioToggle.checked = App.hasBiometric();
  }
})();

bioToggle.onchange = () => {
  if (bioToggle.checked) {
    // Сразу снимаем галочку — она вернётся только после успешной настройки
    bioToggle.checked = false;
    closeModal(settingsModal);
    openPinSetupModal();
  } else {
    App.disableBiometric();
    showToast('Биометрия отключена');
  }
};

/* ---------- Отрисовка точек ПИН-кода ---------- */

/**
 * Обновляет ряд точек: добавляет/убирает только последнюю,
 * чтобы pop-анимация срабатывала лишь на новой точке.
 */
function syncPinDots() {
  const dots = pinDots.children;
  if (dots.length < pin.length) {
    for (let i = dots.length; i < pin.length; i++) {
      pinDots.append(document.createElement('span'));
    }
  } else {
    while (dots.length > pin.length) {
      pinDots.lastElementChild.remove();
    }
  }
}

/**
 * Обновляет весь UI ПИН-модала: точки, доступность «Готово»,
 * иконку на кнопке .del (бэкспейс ↔ отпечаток).
 */
function updatePinUI() {
  syncPinDots();
  pinOk.disabled = pin.length < App.PIN_MIN;

  const showBioIcon = pinMode === 'generate' && pin.length === 0 && bioSupported && App.hasBiometric();
  const nextIcon = showBioIcon ? 'fingerprint' : 'backspace';

  if (nextIcon !== lastDelIcon) {
    lastDelIcon = nextIcon;
    pinDel.innerHTML = `<svg><use href="icons.svg#${nextIcon}"/></svg>`;
    pinDel.setAttribute('aria-label', showBioIcon ? 'Отпечаток пальца' : 'Стереть');
  }
}

/**
 * Общая логика генерации и копирования пароля.
 * Ошибки пробрасываются наружу — вызывающий решает, показать alert или проглотить.
 */
async function generateAndCopy(siteKey, salt) {
  if (generating) return;
  generating = true;
  pinOk.disabled = true;
  try {
    const password = await App.generatePassword(siteKey, salt);
    await App.copyText(password);
    closeModal(pinModal);
    showToast();
    if (!App.hasBookmark(siteKey)) openSaveDialog(siteKey);
  } finally {
    generating = false;
    // Если модалка всё ещё открыта (ошибка) — вернём кнопку в актуальное состояние
    if (!pinModal.hidden) updatePinUI();
  }
}

/**
 * Запускает сценарий «разблокировать по биометрии».
 * Использует расшифрованный ПИН-код для генерации пароля текущего сервиса.
 * При отмене сканера просто ничего не делает — пользователь остаётся на клавиатуре.
 */
async function runBiometricAuth() {
  if (generating || !App.hasBiometric()) return;
  try {
    const unlockedPin = await App.unlockPinWithBiometric();
    await generateAndCopy(currentSiteKey, unlockedPin);
  } catch {
    // Пользователь отменил сканер или произошла ошибка — оставляем клавиатуру ПИН-кода
  }
}

/* ---------- Пресеты популярных сервисов ---------- */

/** Рисует сетку кнопок-пресетов по списку из App.KNOWN_BRANDS. */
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

/* ---------- Закладки (сборка через DOM — исключает XSS) ---------- */

/**
 * Перерисовывает список закладок с учётом поиска.
 * Правила видимости:
 *  - searchBar скрыт, если поиск выключен или закладок нет;
 *  - savedBar (счётчик + редактирование) скрыт, если закладок нет
 *    или поиск дал ноль результатов;
 *  - savedEmpty показан только при отсутствии закладок;
 *  - searchEmpty показан, когда поиск дал ноль результатов.
 */
function renderBookmarks() {
  const all = App.getBookmarks();
  const query = savedSearch.value.trim();
  const list = query ? App.searchBookmarks(query) : all;

  const noBookmarks = all.length === 0;
  const noResults = !noBookmarks && query.length > 0 && list.length === 0;

  searchBar.hidden = !App.getSearchEnabled() || noBookmarks;
  savedBar.hidden = noBookmarks || noResults;
  savedEmpty.hidden = !noBookmarks;
  searchEmpty.hidden = !noResults;

  savedCount.textContent = query
    ? `Найдено: ${list.length} из ${all.length}`
    : `Закладок: ${all.length}`;

  // Если закладок нет — выключаем режим редактирования
  if (noBookmarks) {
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

/* ---------- Общее закрытие модалок (по крестику) ---------- */

document.addEventListener('click', (e) => {
  if (e.target.closest('[id$="-close"]')) {
    const modal = e.target.closest('.pin-modal');
    if (modal) closeModal(modal);
  }
});

/* ---------- Синхронизация (экспорт / импорт) ---------- */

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

/* ---------- Режим редактирования ---------- */

editToggle.onchange = () => {
  savedWrap.classList.toggle('editing', editToggle.checked);
};

/* ---------- Тост ---------- */

/** Показывает зелёное всплывающее уведомление сверху на duration мс. */
function showToast(message = 'Пароль скопирован — можно вставить его в поле с паролем', duration = 3500) {
  toastText.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), duration);
}

/* ---------- Превью ключа (дебаунс) ---------- */

/** Показывает под полем ввода, какой ключ получится из строки. */
function updatePreview() {
  const key = App.extractDomain(genInput.value);
  domainPreview.textContent = key ? `Закладка: ${key}` : '';
}

genInput.addEventListener('input', () => {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(updatePreview, 120);
});

/* ---------- Вкладки ---------- */

/**
 * Переключает вкладку.
 * Заодно выключает режим редактирования при уходе на вкладку «Генератор».
 */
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

/* ---------- Боковое меню ---------- */

$('#menu-btn').onclick = () => drawer.classList.add('open');

/* Куда ведут ссылки меню */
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
  // Клик по затемнённому фону (самому aside) — закрыть меню
  if (e.target === drawer) drawer.classList.remove('open');
};

/* ---------- Свайпы ---------- */

let startX = 0;
let startY = 0;
let ignoreSwipe = false;

document.addEventListener('touchstart', (e) => {
  const touch = e.touches[0];
  startX = touch.clientX;
  startY = touch.clientY;
  // Не свайпаем, если палец попал на слайдер
  ignoreSwipe = Boolean(e.target.closest('input[type="range"]'));
}, { passive: true });

document.addEventListener('touchend', (e) => {
  if (ignoreSwipe || anyModalOpen) return;

  const touch = e.changedTouches[0];
  const dx = touch.clientX - startX;
  const dy = touch.clientY - startY;

  // Слишком короткий свайп или он больше вертикальный — игнорируем
  if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;

  if (drawer.classList.contains('open')) {
    // Меню открыто: свайп влево его закрывает
    if (dx < 0) drawer.classList.remove('open');
  } else if (dx > 0 && startX < 35) {
    // Свайп от левого края — открыть меню
    drawer.classList.add('open');
  } else {
    // Свайп по контенту — переключить вкладку
    setPage(page + (dx < 0 ? 1 : -1));
  }
}, { passive: true });

/* ---------- ПИН-код ---------- */

/** Открывает ПИН-модал в обычном режиме (генерация пароля для сервиса). */
function openPinModal(rawSite) {
  const key = App.extractDomain(rawSite);
  if (!key) return genInput.focus();

  currentSiteKey = key;
  pinMode = 'generate';
  pin = '';
  pinSite.textContent = App.formatTitle(key);
  pinTitle.textContent = 'Введите ПИН-код';
  updatePinUI();
  openModal(pinModal);
  genInput.blur();

  // Если биометрия настроена — сразу предлагаем разблокировку
  if (bioSupported && App.hasBiometric()) {
    runBiometricAuth();
  }
}

/** Открывает ПИН-модал в режиме «задать ПИН для биометрии». */
function openPinSetupModal() {
  pinMode = 'bio-setup';
  setupPinFirst = '';
  pin = '';
  pinSite.textContent = 'Биометрия';
  pinTitle.textContent = 'Задайте ПИН-код';
  updatePinUI();
  openModal(pinModal);
}

/* ---------- Диалог «Добавить в закладки?» ---------- */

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

/* ---------- Клики на вкладках ---------- */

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
  // Кнопка удаления (видна только в режиме редактирования)
  const delBtn = e.target.closest('.del-btn');
  if (delBtn) {
    App.removeBookmark(delBtn.dataset.delSite);
    renderBookmarks();
    return;
  }
  // В режиме редактирования клик по строке не должен открывать ПИН
  if (savedWrap.classList.contains('editing')) return;

  const item = e.target.closest('.saved-item');
  if (item) openPinModal(item.dataset.savedSite);
});

/* ---------- Цифровая клавиатура ---------- */

$('#keypad').onclick = async (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;

  if (btn.classList.contains('del')) {
    // Пустой ПИН + биометрия настроена → кнопка работает как «отпечаток»
    if (pin.length === 0 && pinMode === 'generate' && bioSupported && App.hasBiometric()) {
      runBiometricAuth();
      return;
    }
    pin = pin.slice(0, -1);
  } else if (btn.classList.contains('ok')) {
    if (generating || pin.length < App.PIN_MIN) return;

    // ---- Шаг 1 настройки биометрии: переход к подтверждению ПИН-кода ----
    if (pinMode === 'bio-setup') {
      setupPinFirst = pin;
      pin = '';
      pinMode = 'bio-confirm';
      pinTitle.textContent = 'Повторите ПИН-код';
      updatePinUI();
      return;
    }

    // ---- Шаг 2 настройки биометрии: проверка и регистрация ----
    if (pinMode === 'bio-confirm') {
      if (pin !== setupPinFirst) {
        pin = '';
        setupPinFirst = '';
        pinMode = 'bio-setup';
        pinTitle.textContent = 'ПИН-коды не совпали. Задайте заново';
        updatePinUI();
        return;
      }

      generating = true;
      pinOk.disabled = true;
      try {
        await App.enableBiometric(pin);
        bioToggle.checked = true;
        closeModal(pinModal);
        showToast('Вход по биометрии подключён');
      } catch {
        closeModal(pinModal);
        showToast('Не удалось подключить биометрию');
      } finally {
        generating = false;
      }
      return;
    }

    // ---- Обычная генерация пароля по введённому ПИН-коду ----
    try {
      await generateAndCopy(currentSiteKey, pin);
    } catch (err) {
      closeModal(pinModal);
      alert('Не удалось создать пароль: ' + err.message);
    }
    return;
  } else {
    // Обычная цифра
    pin += btn.textContent;
  }

  updatePinUI();
};

/* ---------- Инициализация ---------- */

renderPresets();
renderBookmarks();

// Первый запуск — показываем «О программе»
if (!localStorage.getItem('first_visit_done')) {
  localStorage.setItem('first_visit_done', '1');
  openModal(aboutModal);
}

/* ---------- Стартовая страница и поиск ---------- */

startPageSelect.value = String(App.getStartPage());
startPageSelect.onchange = () => {
  App.setStartPage(Number(startPageSelect.value));
};

searchToggle.checked = App.getSearchEnabled();
searchToggle.onchange = () => {
  App.setSearchEnabled(searchToggle.checked);
  if (!searchToggle.checked) savedSearch.value = '';   // при выключении сбрасываем запрос
  renderBookmarks();
};

savedSearch.oninput = () => renderBookmarks();

// Применяем стартовую страницу из настроек
if (App.getStartPage() === 1) {
  setPage(1);
}

/* ---------- Service Worker ---------- */

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

/* ---------- Установка PWA ---------- */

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

/** Инструкция для iOS — там нет «родного» prompt установки. */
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