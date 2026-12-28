// ==UserScript==
// @name         Wayground & Quizizz Helper
// @namespace    https://github.com/khoitqth09988-netizen/Wayground/edit/main/Script.js
// @version      1.2.5
// @description  công cụ hỗ trợ làm wayground
// @author       quangkhoi (Project Edit by quangkhoi)
// @match        *://*.wayground.com/*
// @match        *://*.quizizz.com/*
// @run-at       document-start
// @grant        unsafeWindow
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @connect      generativelanguage.googleapis.com
// @connect      api.groq.com
// @connect      openrouter.ai
// @connect      api.cerebras.ai
// @connect      api.mistral.ai
// @connect      api.openai.com
// @connect      wayground.com
// @connect      quizizz.com
// @connect      cf.quizizz.com
// @connect      media.quizizz.com
// @connect      *
// ==/UserScript==

(function () {
  'use strict';

  const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

  const DEFAULT_LOGO_URL = 'https://cdn11.dienmaycholon.vn/filewebdmclnew/public/userupload/files/Image%20FP_2024/hinh-anime-2.jpg';
  const SCRIPT_TITLE = 'Wayground Helper';
  const SCRIPT_CREDIT = 'Project Edit by quangkhoi • v1.2.5';

  const PROVIDER_CONFIG = {
    groq: {
      label: 'Groq (Free & Siêu nhanh)',
      defaultModel: 'openai/gpt-oss-120b',
      modelsEndpoint: 'https://api.groq.com/openai/v1/models',
      keyGuideUrl: 'https://console.groq.com/keys',
      keyGuideText: 'Lấy Key Groq ↗',
      supportsVision: (m) => /llama-4|vision|vl/i.test(m || ''),
    },
    cerebras: {
      label: 'Cerebras (Free tốc độ cao)',
      defaultModel: 'llama-3.3-70b',
      modelsEndpoint: 'https://api.cerebras.ai/v1/models',
      keyGuideUrl: 'https://cloud.cerebras.ai/',
      keyGuideText: 'Lấy Key Cerebras ↗',
      supportsVision: () => false,
    },
    openrouter: {
      label: 'OpenRouter (Free models)',
      defaultModel: 'openrouter/free',
      modelsEndpoint: 'https://openrouter.ai/api/v1/models',
      keyGuideUrl: 'https://openrouter.ai/settings/keys',
      keyGuideText: 'Lấy Key OpenRouter ↗',
      supportsVision: (m) => /vision|vl|gemini|gpt-4o|claude|free/i.test(m || ''),
    },
    mistral: {
      label: 'Mistral (Free tier)',
      defaultModel: 'mistral-small-latest',
      modelsEndpoint: 'https://api.mistral.ai/v1/models',
      keyGuideUrl: 'https://console.mistral.ai/api-keys',
      keyGuideText: 'Lấy Key Mistral ↗',
      supportsVision: (m) => /pixtral|small-latest|medium-latest/i.test(m || ''),
    },
    gemini: {
      label: 'Google Gemini (Free)',
      defaultModel: 'gemini-2.5-flash-lite',
      modelsEndpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
      keyGuideUrl: 'https://aistudio.google.com/apikey',
      keyGuideText: 'Lấy Key Gemini ↗',
      supportsVision: () => true,
    },
    openai: {
      label: 'OpenAI (Trả phí)',
      defaultModel: 'gpt-4o-mini',
      modelsEndpoint: 'https://api.openai.com/v1/models',
      keyGuideUrl: 'https://platform.openai.com/api-keys',
      keyGuideText: 'Lấy Key OpenAI ↗',
      supportsVision: () => true,
    },
  };

  function getStoredBool(key, defVal) {
    try {
      const v = GM_getValue(key, defVal);
      if (v === undefined || v === null) return defVal;
      return Boolean(v);
    } catch {
      return defVal;
    }
  }

  function getStoredVal(key, defVal) {
    try {
      const v = GM_getValue(key, defVal);
      return v === undefined || v === null ? defVal : v;
    } catch {
      return defVal;
    }
  }

  function createDefaultProfile(provider = 'groq') {
    const cfg = PROVIDER_CONFIG[provider] || PROVIDER_CONFIG.groq;
    return {
      id: 'prof_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      name: '',
      provider,
      model: cfg.defaultModel,
      keys: '',
    };
  }

  function loadProfiles() {
    let profiles = getStoredVal('apiProfiles', null);
    if (!Array.isArray(profiles) || profiles.length === 0) {
      const legacyProvider = getStoredVal('apiProvider', 'groq');
      const legacyKey = getStoredVal('apiKey', '');
      const prof = createDefaultProfile(PROVIDER_CONFIG[legacyProvider] ? legacyProvider : 'groq');
      if (legacyKey) prof.keys = legacyKey;
      profiles = [prof];
      GM_setValue('apiProfiles', profiles);
      GM_setValue('activeApiId', prof.id);
    }
    return profiles;
  }

  const state = {
    ansEnabled: getStoredBool('ansEnabled', true),
    aiEnabled: getStoredBool('aiEnabled', true),
    visionEnabled: getStoredBool('visionEnabled', true),
    notificationsEnabled: getStoredBool('notificationsEnabled', true),
    antiCheatEnabled: getStoredBool('antiCheatEnabled', true),
    autoFallbackApi: getStoredBool('autoFallbackApi', true),
    ghostModeEnabled: getStoredBool('ghostModeEnabled', false),
    batchEnabled: getStoredBool('batchEnabled', true),
    autoFillEnabled: getStoredBool('autoFillEnabled', false),
    autoFillDelay: Math.min(5000, Math.max(0, Math.round(Number(getStoredVal('autoFillDelay', 800))) || 0)),
    glassAlpha: Math.min(0.9, Math.max(0.12, Number(getStoredVal('glassAlpha', 0.5)) || 0.5)),

    logoUrl: getStoredVal('logoUrl', DEFAULT_LOGO_URL) || DEFAULT_LOGO_URL,
    answerColor: getStoredVal('answerColor', '#22c55e') || '#22c55e',
    uiAccentColor: getStoredVal('uiAccentColor', '#ef4444') || '#ef4444',
    uiBgColor: getStoredVal('uiBgColor', '#0f172a') || '#0f172a',

    apiProfiles: loadProfiles(),
    activeApiId: getStoredVal('activeApiId', ''),
    uiPos: getStoredVal('uiPos', { x: 16, y: 80 }),

    pinned: false,
    hidden: false,
    expanded: false,
    activeTab: 'main',
    isDragging: false,
    suppressNextClick: false,
    keysVisible: false,

    questionsMap: new Map(),      // qId -> { id, text, type, options, answers, source, imageUrl }
    aiCache: getStoredVal('aiGlobalCache', {}),
    wrongAnswersMap: new Map(),   // key -> Set(normalized wrong text)
    inFlightAiKeys: new Set(),
    solvedLockKeys: new Set(),
    keyCooldowns: new Map(),      // key -> timestamp ms
    fetchedModelsMap: {},         // provider -> string[]

    batchRunning: false,          // đang gửi lô
    batchPending: false,          // đã hẹn giờ, chưa chạy
    batchBackoffUntil: 0,         // sau lỗi lô: không tự gọi lại trước mốc này (ms)
    batchSentKeys: new Set(),     // qId đã nằm trong một lô có phản hồi, không tự gom lại
    batchTimer: null,

    autoFillDoneKey: '',          // câu hiện tại đã được tự chọn/điền
    autoFillTimer: null,
    autoFillTimerKey: '',

    lastQuestionKey: '',
    aiStatus: 'idle',             // idle | working | ok | warn | error
    aiStatusMsg: 'Chưa kiểm tra API',

    shadow: null,
    host: null,
    ghostBar: null,
    toastWrap: null,
  };

  if (!state.apiProfiles.some((p) => p.id === state.activeApiId)) {
    state.activeApiId = state.apiProfiles[0].id;
    GM_setValue('activeApiId', state.activeApiId);
  }

  function getActiveProfile() {
    return state.apiProfiles.find((p) => p.id === state.activeApiId) || state.apiProfiles[0];
  }

  // -------------------- ANTI-CHEAT SPOOFING --------------------
  function installAntiCheat() {
    if (!state.antiCheatEnabled) return;
    try {
      const defineConst = (obj, prop, val) => {
        try {
          Object.defineProperty(obj, prop, { get: () => val, configurable: true });
        } catch {}
      };
      defineConst(document, 'hidden', false);
      defineConst(document, 'webkitHidden', false);
      defineConst(document, 'visibilityState', 'visible');
      defineConst(document, 'webkitVisibilityState', 'visible');
      try {
        document.hasFocus = () => true;
      } catch {}

      const blockedEvents = new Set(['visibilitychange', 'webkitvisibilitychange', 'blur', 'focusout', 'mouseleave']);
      const origDocAdd = document.addEventListener.bind(document);
      const origWinAdd = win.addEventListener.bind(win);

      document.addEventListener = function (type, listener, options) {
        if (blockedEvents.has(String(type).toLowerCase())) return;
        return origDocAdd(type, listener, options);
      };
      win.addEventListener = function (type, listener, options) {
        if (blockedEvents.has(String(type).toLowerCase())) return;
        return origWinAdd(type, listener, options);
      };
    } catch {}
  }
  installAntiCheat();

  // -------------------- NETWORK INTERCEPTION (OPEN-ONLY SAFE HOOK) --------------------
  function shouldInspectGameUrl(url) {
    if (!url || typeof url !== 'string') return false;
    const u = url.toLowerCase();
    if (
      u.includes('notif.') ||
      u.includes('_nsocket') ||
      u.includes('sockupg') ||
      u.includes('socket.io') ||
      u.includes('eio=') ||
      u.includes('transport=polling') ||
      u.includes('sentry') ||
      u.includes('gtag') ||
      u.includes('analytics') ||
      u.includes('googleapis.com') ||
      u.includes('api.groq.com') ||
      u.includes('openrouter.ai') ||
      u.includes('api.cerebras.ai') ||
      u.includes('api.mistral.ai') ||
      u.includes('api.openai.com')
    ) {
      return false;
    }
    return (
      u.includes('/_gameapi/') ||
      u.includes('/play-api/') ||
      u.includes('/api/') ||
      u.includes('/rejoin') ||
      u.includes('/join') ||
      u.includes('/proceed') ||
      u.includes('/game') ||
      u.includes('/quiz') ||
      u.includes('/attempt') ||
      u.includes('/submit')
    );
  }

  function stripHtml(html) {
    if (!html) return '';
    return String(html)
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normText(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  function ingestQuestionObj(q) {
    if (!q || typeof q !== 'object') return;
    const qId = String(q._id || q.id || q.questionId || '');
    const struct = q.structure || q;
    const qText = stripHtml(struct.query?.text || q.query?.text || q.question || q.text || '');
    const qMedia = struct.query?.media || q.query?.media || [];
    let imageUrl = '';
    if (Array.isArray(qMedia)) {
      const imgObj = qMedia.find((m) => m && (m.type === 'image' || m.url));
      if (imgObj?.url) imageUrl = imgObj.url;
    }

    const rawOpts = struct.options || q.options || [];
    const options = Array.isArray(rawOpts)
      ? rawOpts.map((o) => stripHtml(o?.text || o?.label || o?.value || (typeof o === 'string' ? o : ''))).filter(Boolean)
      : [];

    const answers = [];
    const rawAns = struct.answer ?? q.answer ?? q.correctAnswer ?? q.correctAnswers;
    if (rawAns !== undefined && rawAns !== null && rawAns !== -1) {
      if (Array.isArray(rawAns)) {
        rawAns.forEach((a) => {
          if (typeof a === 'number' && options[a] !== undefined) answers.push(options[a]);
          else if (typeof a === 'string') answers.push(stripHtml(a));
          else if (a && typeof a === 'object' && a.text) answers.push(stripHtml(a.text));
        });
      } else if (typeof rawAns === 'number' && options[rawAns] !== undefined) {
        answers.push(options[rawAns]);
      } else if (typeof rawAns === 'string') {
        answers.push(stripHtml(rawAns));
      } else if (typeof rawAns === 'object' && rawAns.text) {
        answers.push(stripHtml(rawAns.text));
      }
    }

    if (!qId && !qText) return;
    const key = qId || 'txt_' + normText(qText).slice(0, 60);
    const existing = state.questionsMap.get(key);

    const entry = {
      id: key,
      text: qText || existing?.text || '',
      type: String(q.type || struct.kind || existing?.type || 'MCQ').toUpperCase(),
      options: options.length ? options : existing?.options || [],
      answers: answers.length ? answers : existing?.answers || [],
      source: answers.length ? 'game' : existing?.source || 'none',
      imageUrl: imageUrl || existing?.imageUrl || '',
    };

    if (entry.answers.length > 0) {
      state.solvedLockKeys.add(entry.id);
      if (entry.text) state.solvedLockKeys.add('txt_' + normText(entry.text).slice(0, 60));
    }

    state.questionsMap.set(key, entry);
  }

  function scanGamePayload(obj, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 8) return;
    if (Array.isArray(obj)) {
      obj.forEach((item) => scanGamePayload(item, depth + 1));
      return;
    }

    const possibleQId = String(obj.questionId || obj._id || obj.id || '');
    const isAttemptFeedback =
      obj.isCorrect !== undefined ||
      obj.correctAnswer !== undefined ||
      obj.correctAnswers !== undefined ||
      (obj.data && (obj.data.correctAnswer !== undefined || obj.data.answer !== undefined));

    if (isAttemptFeedback) {
      const targetQ =
        (possibleQId && state.questionsMap.get(possibleQId)) ||
        findQuestionByDomText();

      const revealed = [];
      const ansField =
        obj.correctAnswer ??
        obj.correctAnswers ??
        obj.data?.correctAnswer ??
        obj.data?.correctAnswers ??
        obj.data?.answer;

      if (ansField !== undefined && ansField !== null) {
        const arr = Array.isArray(ansField) ? ansField : [ansField];
        arr.forEach((a) => {
          if (typeof a === 'number' && targetQ?.options?.[a]) {
            revealed.push(targetQ.options[a]);
          } else if (typeof a === 'string') {
            revealed.push(stripHtml(a));
          } else if (a && typeof a === 'object' && a.text) {
            revealed.push(stripHtml(a.text));
          }
        });
      }
      if (targetQ && revealed.length > 0) {
        updateQuestionWithVerifiedAnswer(targetQ.id, revealed);
      }
    }

    if (obj.structure && (obj.structure.query || obj.structure.options)) {
      ingestQuestionObj(obj);
    } else if ((obj.query || obj.question) && obj.options) {
      ingestQuestionObj(obj);
    }

    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (k === 'questions' && obj.questions && typeof obj.questions === 'object') {
        if (Array.isArray(obj.questions)) {
          obj.questions.forEach((q) => ingestQuestionObj(q));
        } else {
          Object.values(obj.questions).forEach((q) => ingestQuestionObj(q));
        }
      } else if (typeof obj[k] === 'object') {
        scanGamePayload(obj[k], depth + 1);
      }
    }
  }

  function installNetworkHooks() {
    try {
      const origFetch = win.fetch;
      if (typeof origFetch === 'function') {
        win.fetch = async function (...args) {
          const res = await origFetch.apply(this, args);
          try {
            const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
            if (shouldInspectGameUrl(url)) {
              const clone = res.clone();
              clone.text().then((txt) => {
                if (txt && (txt.startsWith('{') || txt.startsWith('['))) {
                  try {
                    scanGamePayload(JSON.parse(txt));
                    renderAnswersMenu();
                    highlightCorrectAnswers();
                    scheduleBatchSolve(1500, true);
                    scheduleAutoFill();
                  } catch {}
                }
              }).catch(() => {});
            }
          } catch {}
          return res;
        };
      }
    } catch {}

    try {
      const origOpen = win.XMLHttpRequest.prototype.open;
      win.XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        try {
          if (shouldInspectGameUrl(String(url || ''))) {
            this.addEventListener('load', function () {
              try {
                if (this.responseType && this.responseType !== 'text' && this.responseType !== 'json') return;
                const txt = this.responseType === 'json' ? JSON.stringify(this.response) : this.responseText;
                if (txt && (txt.startsWith('{') || txt.startsWith('['))) {
                  scanGamePayload(JSON.parse(txt));
                  renderAnswersMenu();
                  highlightCorrectAnswers();
                  scheduleBatchSolve(1500, true);
                  scheduleAutoFill();
                }
              } catch {}
            });
          }
        } catch {}
        return origOpen.call(this, method, url, ...rest);
      };
    } catch {}
  }
  installNetworkHooks();

  // -------------------- PAGE STYLES (CHỈ DẤU TÍCH ✓, KHÔNG VIỀN BAO QUANH) --------------------
  function injectPageStyles() {
    let style = document.getElementById('qk-page-style');
    if (!style) {
      style = document.createElement('style');
      style.id = 'qk-page-style';
      (document.head || document.documentElement).appendChild(style);
    }
    style.textContent = `
      :root {
        --qk-ans-color: ${state.answerColor};
      }
      .qk-correct-ans {
        position: relative !important;
      }
      .qk-badge {
        position: absolute !important;
        top: 6px !important;
        right: 6px !important;
        width: 22px !important;
        height: 22px !important;
        border-radius: 999px !important;
        background: var(--qk-ans-color, #22c55e) !important;
        color: #ffffff !important;
        font-family: system-ui, -apple-system, sans-serif !important;
        font-size: 13px !important;
        font-weight: 800 !important;
        line-height: 22px !important;
        text-align: center !important;
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.55), inset 0 -2px 4px rgba(0, 0, 0, 0.16) !important;
        z-index: 9999 !important;
        pointer-events: none !important;
        user-select: none !important;
      }
    `;
  }

  // -------------------- DOM VISIBILITY & EXTRACTION --------------------
  function isElementVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const cs = win.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4;
  }

  function extractTextWithLatex(el) {
    if (!el) return '';
    const clone = el.cloneNode(true);
    clone.querySelectorAll('.qk-badge').forEach((b) => b.remove());
    clone.querySelectorAll('.katex').forEach((k) => {
      const tex = k.querySelector('annotation[encoding="application/x-tex"]');
      if (tex && tex.textContent) {
        k.replaceWith(document.createTextNode(' ' + tex.textContent.trim() + ' '));
      }
    });
    return (clone.innerText || clone.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function getQuestionTextElement() {
    const selectors = [
      '[data-testid="question-container-text"]',
      '.question-text-color',
      '.question-text',
      '[class*="question-text"]',
      '[class*="QuestionText"]',
      '.query-text',
    ];
    for (const sel of selectors) {
      const els = Array.from(document.querySelectorAll(sel)).filter(isElementVisible);
      if (els.length > 0) return els[0];
    }
    return null;
  }

  function getOptionElements() {
    const selectors = [
      '[data-testid^="option-"]',
      '.option',
      '[class*="option-card"]',
      '[class*="OptionCard"]',
      'button.answer-option',
      '[role="option"]',
    ];
    for (const sel of selectors) {
      const els = Array.from(document.querySelectorAll(sel)).filter((el) => {
        if (!isElementVisible(el)) return false;
        const txt = extractTextWithLatex(el);
        return txt.length > 0 || el.querySelector('img');
      });
      if (els.length >= 2) return els;
    }
    return [];
  }

  function extractQuestionFromDom() {
    const qEl = getQuestionTextElement();
    const text = extractTextWithLatex(qEl);
    const optEls = getOptionElements();
    const options = optEls.map((el) => extractTextWithLatex(el)).filter(Boolean);

    let imageUrl = '';
    const imgs = Array.from(document.querySelectorAll('img')).filter((img) => {
      if (!isElementVisible(img)) return false;
      const src = img.currentSrc || img.src || '';
      if (!src || src.startsWith('data:image/svg') || src.includes('avatar') || src.includes('logo')) return false;
      const r = img.getBoundingClientRect();
      return r.width >= 60 && r.height >= 60;
    });
    if (imgs.length > 0) imageUrl = imgs[0].currentSrc || imgs[0].src || '';

    const blankInput = Array.from(document.querySelectorAll('input[type="text"], textarea')).find(isElementVisible);
    const type = blankInput && optEls.length === 0 ? 'BLANK' : 'MCQ';

    return { text, options, optEls, imageUrl, type, blankInput };
  }

  function getCurrentQuestionId() {
    const dom = extractQuestionFromDom();
    const normDom = normText(dom.text);
    if (normDom) {
      for (const [id, q] of state.questionsMap.entries()) {
        if (q.text && (normText(q.text) === normDom || normDom.includes(normText(q.text)) || normText(q.text).includes(normDom))) {
          return id;
        }
      }
      return 'txt_' + normDom.slice(0, 60);
    }
    return '';
  }

  function findQuestionByDomText() {
    const qId = getCurrentQuestionId();
    return qId ? state.questionsMap.get(qId) || null : null;
  }

  // -------------------- WRONG / VERIFIED ANSWER HANDLING --------------------
  function clearAllAnswerMarks() {
    document.querySelectorAll('.qk-correct-ans').forEach((el) => {
      el.classList.remove('qk-correct-ans');
      el.removeAttribute('data-qk-marked');
    });
    document.querySelectorAll('.qk-badge').forEach((b) => b.remove());
  }

  function markOptionAsWrong(qKey, wrongText) {
    if (!qKey || !wrongText) return;
    if (!state.wrongAnswersMap.has(qKey)) state.wrongAnswersMap.set(qKey, new Set());
    state.wrongAnswersMap.get(qKey).add(normText(wrongText));

    const q = state.questionsMap.get(qKey);
    if (q && Array.isArray(q.answers)) {
      q.answers = q.answers.filter((a) => normText(a) !== normText(wrongText));
    }

    getOptionElements().forEach((el) => {
      if (normText(extractTextWithLatex(el)) === normText(wrongText)) {
        el.classList.remove('qk-correct-ans');
        el.removeAttribute('data-qk-marked');
        el.querySelectorAll('.qk-badge').forEach((b) => b.remove());
      }
    });
  }

  function updateQuestionWithVerifiedAnswer(qKey, verifiedList) {
    if (!qKey || !Array.isArray(verifiedList) || verifiedList.length === 0) return;
    const dom = extractQuestionFromDom();
    let q = state.questionsMap.get(qKey);
    if (!q) {
      q = {
        id: qKey,
        text: dom.text,
        type: dom.type,
        options: dom.options,
        answers: [],
        source: 'verified',
        imageUrl: dom.imageUrl,
      };
      state.questionsMap.set(qKey, q);
    }
    q.answers = verifiedList;
    q.source = 'verified';
    state.solvedLockKeys.add(qKey);
    if (q.text) {
      const txtKey = 'txt_' + normText(q.text).slice(0, 60);
      state.solvedLockKeys.add(txtKey);
      cacheSaveAnswer(q.text, q.options, verifiedList);
    }
    clearAllAnswerMarks();
    highlightCorrectAnswers();
    renderAnswersMenu();
  }

  function isElementColorLike(el, targetHue) {
    try {
      const cs = win.getComputedStyle(el);
      const colors = [cs.backgroundColor, cs.borderColor, cs.borderTopColor];
      for (const c of colors) {
        const m = String(c || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
        if (!m) continue;
        const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
        if (targetHue === 'green' && g > r + 28 && g > b + 20 && g > 110) return true;
        if (targetHue === 'red' && r > g + 35 && r > b + 35 && r > 130) return true;
      }
    } catch {}
    return false;
  }

  function checkWrongAndCaptureRevealedAnswer() {
    const dom = extractQuestionFromDom();
    if (!dom.text || dom.optEls.length === 0) return;
    const qKey = getCurrentQuestionId();
    if (!qKey) return;

    const wrongFound = [];
    const greenFound = [];

    dom.optEls.forEach((el) => {
      const cls = String(el.className || '').toLowerCase();
      const attrCorrect = el.getAttribute('data-correct');
      const txt = extractTextWithLatex(el);
      if (!txt) return;

      if (attrCorrect === 'false' || cls.includes('incorrect') || cls.includes('wrong') || isElementColorLike(el, 'red')) {
        wrongFound.push(txt);
      } else if (attrCorrect === 'true' || (cls.includes('correct') && !cls.includes('incorrect') && !cls.includes('qk-correct')) || isElementColorLike(el, 'green')) {
        greenFound.push(txt);
      }
    });

    if (wrongFound.length > 0) {
      wrongFound.forEach((w) => markOptionAsWrong(qKey, w));
    }

    if (greenFound.length > 0) {
      updateQuestionWithVerifiedAnswer(qKey, greenFound);
      return;
    }

    if (wrongFound.length > 0) {
      const wrongSet = state.wrongAnswersMap.get(qKey) || new Set();
      const remaining = dom.options.filter((o) => !wrongSet.has(normText(o)));
      if (remaining.length === 1) {
        updateQuestionWithVerifiedAnswer(qKey, remaining);
      }
    }
  }

  // -------------------- HIGHLIGHTING (CHECKMARK ONLY) --------------------
  function markSingleOptionElement(el) {
    if (!el || el.getAttribute('data-qk-marked') === '1') return;
    el.classList.add('qk-correct-ans');
    el.setAttribute('data-qk-marked', '1');
    if (!el.querySelector('.qk-badge')) {
      const badge = document.createElement('span');
      badge.className = 'qk-badge';
      badge.textContent = '✓';
      el.appendChild(badge);
    }
  }

  function findBestAnswerMatch(ansText, optEls) {
    const target = normText(ansText);
    if (!target) return null;
    for (const el of optEls) {
      if (normText(extractTextWithLatex(el)) === target) return el;
    }
    for (const el of optEls) {
      const t = normText(extractTextWithLatex(el));
      if (t && (t.includes(target) || target.includes(t))) return el;
    }
    const letterMatch = target.match(/^([abcd])(?:[.):\s]|$)/i);
    if (letterMatch) {
      const idx = 'abcd'.indexOf(letterMatch[1].toLowerCase());
      if (idx >= 0 && optEls[idx]) return optEls[idx];
    }
    return null;
  }

  function highlightCorrectAnswers() {
    if (!state.ansEnabled) {
      clearAllAnswerMarks();
      updateGhostBar(null);
      return;
    }

    const dom = extractQuestionFromDom();
    if (!dom.text) {
      updateGhostBar(null);
      return;
    }

    const qKey = getCurrentQuestionId();
    let q = qKey ? state.questionsMap.get(qKey) : null;

    if ((!q || !q.answers || q.answers.length === 0) && dom.text) {
      const cached = cacheLoadAnswer(dom.text, dom.options);
      if (cached && cached.length > 0) {
        q = {
          id: qKey || 'txt_' + normText(dom.text).slice(0, 60),
          text: dom.text,
          type: dom.type,
          options: dom.options,
          answers: cached,
          source: 'cache',
        };
        state.questionsMap.set(q.id, q);
        state.solvedLockKeys.add(q.id);
      }
    }

    if (!q || !q.answers || q.answers.length === 0) {
      updateGhostBar(null);
      return;
    }

    const wrongSet = state.wrongAnswersMap.get(q.id) || new Set();
    const validAnswers = q.answers.filter((a) => !wrongSet.has(normText(a)));
    if (validAnswers.length === 0) {
      clearAllAnswerMarks();
      updateGhostBar(null);
      return;
    }

    clearAllAnswerMarks();
    validAnswers.forEach((ans) => {
      const matched = findBestAnswerMatch(ans, dom.optEls);
      if (matched) markSingleOptionElement(matched);
    });

    updateGhostBar(validAnswers.join(' | '));
  }

  function highlightCorrectAnswersAI() {
    highlightCorrectAnswers();
  }

  function toggleAnswersEn() {
    state.ansEnabled = !state.ansEnabled;
    GM_setValue('ansEnabled', state.ansEnabled);
    const chk = state.shadow?.querySelector('#chk-ans');
    if (chk) chk.checked = state.ansEnabled;
    toggleAllInjectedAnswers();
  }

  function toggleAllInjectedAnswers() {
    if (!state.ansEnabled) {
      clearAllAnswerMarks();
      updateGhostBar(null);
    } else {
      highlightCorrectAnswers();
    }
  }

  // -------------------- AI CACHE, PROVIDERS & VISION --------------------
  function makeCacheKey(qText, options) {
    return normText(qText) + '||' + (options || []).map(normText).join('|');
  }

  function cacheLoadAnswer(qText, options) {
    const k = makeCacheKey(qText, options);
    return state.aiCache[k] || null;
  }

  function cacheSaveAnswer(qText, options, answers) {
    if (!qText || !Array.isArray(answers) || answers.length === 0) return;
    const k = makeCacheKey(qText, options);
    state.aiCache[k] = answers;
    const keys = Object.keys(state.aiCache);
    if (keys.length > 200) {
      delete state.aiCache[keys[0]];
    }
    GM_setValue('aiGlobalCache', state.aiCache);
  }

  function isReasoningModel(model) {
    return /gpt-oss|o1|o3|o4|deepseek-r1|qwq|thinking/i.test(model || '');
  }

  function supportsReasoningEffort(provider, model) {
    return (provider === 'groq' || provider === 'openai' || provider === 'openrouter') && /gpt-oss|o1|o3|o4/i.test(model || '');
  }

  function cleanAiText(raw) {
    return String(raw || '')
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, '')
      .trim();
  }

  function fetchImageAsBase64(url) {
    return new Promise((resolve) => {
      if (!url) return resolve(null);
      if (url.startsWith('data:image/')) {
        const parts = url.split(',');
        const mime = (parts[0].match(/data:(.*?);/) || [])[1] || 'image/jpeg';
        return resolve({ mime, data: parts[1] });
      }
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        responseType: 'blob',
        timeout: 8000,
        onload: (res) => {
          try {
            const blob = res.response;
            if (!blob) return resolve(null);
            const reader = new FileReader();
            reader.onloadend = () => {
              const s = String(reader.result || '');
              const parts = s.split(',');
              const mime = (parts[0].match(/data:(.*?);/) || [])[1] || 'image/jpeg';
              resolve(parts[1] ? { mime, data: parts[1] } : null);
            };
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
          } catch {
            resolve(null);
          }
        },
        onerror: () => resolve(null),
        ontimeout: () => resolve(null),
      });
    });
  }

  function parseKeys(keysStr) {
    return String(keysStr || '')
      .split(/[\n,;]+/)
      .map((k) => k.trim())
      .filter(Boolean);
  }

  function hasAnyApiKey() {
    return state.apiProfiles.some((p) => parseKeys(p.keys).length > 0);
  }

  function gmRequestJson(method, url, headers, bodyObj, timeout = 18000) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method,
        url,
        headers,
        data: bodyObj ? JSON.stringify(bodyObj) : undefined,
        timeout,
        onload: (res) => {
          let json = null;
          try {
            json = JSON.parse(res.responseText || '{}');
          } catch {}
          resolve({ status: res.status, text: res.responseText, json });
        },
        onerror: (err) => reject(new Error(err?.error || 'Network error')),
        ontimeout: () => reject(new Error('Request timeout')),
      });
    });
  }

  // maxOut = 0: dùng giới hạn token mặc định (giải lẻ / giải thích).
  // maxOut > 0: lô nhiều câu, tăng giới hạn token đầu ra và timeout.
  async function callSingleProviderKey(provider, model, apiKey, promptText, imageB64, isExplain, maxOut = 0) {
    const cfg = PROVIDER_CONFIG[provider] || PROVIDER_CONFIG.groq;
    const useVision = Boolean(imageB64 && state.visionEnabled && cfg.supportsVision(model));
    const reqTimeout = maxOut ? 60000 : 18000;

    if (provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const parts = [{ text: promptText }];
      if (useVision) {
        parts.push({ inline_data: { mime_type: imageB64.mime, data: imageB64.data } });
      }
      const res = await gmRequestJson('POST', url, { 'Content-Type': 'application/json' }, {
        contents: [{ parts }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: maxOut || (isExplain ? 320 : 120),
        },
      }, reqTimeout);
      if (res.status === 429) throw { code: 429, msg: 'Gemini 429 Rate Limit' };
      if (res.status < 200 || res.status >= 300) {
        throw new Error(res.json?.error?.message || `HTTP ${res.status}`);
      }
      const txt = res.json?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
      return cleanAiText(txt);
    }

    const endpointMap = {
      groq: 'https://api.groq.com/openai/v1/chat/completions',
      cerebras: 'https://api.cerebras.ai/v1/chat/completions',
      openrouter: 'https://openrouter.ai/api/v1/chat/completions',
      mistral: 'https://api.mistral.ai/v1/chat/completions',
      openai: 'https://api.openai.com/v1/chat/completions',
    };
    const url = endpointMap[provider];
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    if (provider === 'openrouter') {
      headers['HTTP-Referer'] = location.origin;
      headers['X-Title'] = 'Wayground Helper by quangkhoi';
    }

    const userContent = useVision
      ? [
          { type: 'text', text: promptText },
          { type: 'image_url', image_url: { url: `data:${imageB64.mime};base64,${imageB64.data}` } },
        ]
      : promptText;

    const payload = {
      model,
      messages: [{ role: 'user', content: userContent }],
    };

    if (isReasoningModel(model)) {
      payload.temperature = 1;
      payload.max_completion_tokens = maxOut ? maxOut + 1500 : (isExplain ? 900 : 512);
      if (supportsReasoningEffort(provider, model)) {
        payload.reasoning_effort = 'low';
      }
    } else {
      payload.temperature = 0.2;
      payload.max_tokens = maxOut || (isExplain ? 240 : 75);
    }

    const res = await gmRequestJson('POST', url, headers, payload, reqTimeout);
    if (res.status === 429) throw { code: 429, msg: `${provider} 429 Rate Limit` };
    if (res.status < 200 || res.status >= 300) {
      throw new Error(res.json?.error?.message || `HTTP ${res.status}`);
    }

    const msg = res.json?.choices?.[0]?.message;
    const rawContent = cleanAiText(msg?.content || '');
    if (!rawContent && msg?.reasoning) {
      return cleanAiText(msg.reasoning);
    }
    return rawContent;
  }

  async function callAiProvider(promptText, imageUrl = '', isExplain = false, maxOut = 0) {
    const active = getActiveProfile();
    const candidates = state.autoFallbackApi
      ? [active, ...state.apiProfiles.filter((p) => p.id !== active.id)]
      : [active];

    const imageB64 = imageUrl && state.visionEnabled ? await fetchImageAsBase64(imageUrl) : null;
    const now = Date.now();
    let lastErr = 'Chưa có API Key hợp lệ';

    for (const prof of candidates) {
      const keys = parseKeys(prof.keys);
      const model = (prof.model || PROVIDER_CONFIG[prof.provider]?.defaultModel || '').trim();
      for (const key of keys) {
        const coolUntil = state.keyCooldowns.get(key) || 0;
        if (coolUntil > now) {
          lastErr = `Key đang nghỉ 429 (${Math.ceil((coolUntil - now) / 1000)}s)`;
          continue;
        }
        try {
          setAiIndicatorColor('working', `Đang gọi ${prof.provider}...`);
          const answer = await callSingleProviderKey(prof.provider, model, key, promptText, imageB64, isExplain, maxOut);
          if (answer) {
            setAiIndicatorColor('ok', `Hoạt động tốt (${prof.provider} • ${model})`);
            return answer;
          }
        } catch (err) {
          if (err && err.code === 429) {
            state.keyCooldowns.set(key, Date.now() + 60000);
            setAiIndicatorColor('warn', `429 Rate Limit (${prof.provider}), đang đổi key...`);
            lastErr = err.msg;
            if (!state.autoFallbackApi) break;
          } else {
            lastErr = err?.message || String(err);
          }
        }
      }
    }

    setAiIndicatorColor('error', `Lỗi AI: ${lastErr}`);
    throw new Error(lastErr);
  }

  async function fetchProviderModels(provider, apiKey) {
    const cfg = PROVIDER_CONFIG[provider];
    if (!cfg || !cfg.modelsEndpoint) return [];
    let url = cfg.modelsEndpoint;
    const headers = {};
    if (provider === 'gemini') {
      if (!apiKey) throw new Error('Cần nhập API Key Gemini để tải model');
      url += `?key=${encodeURIComponent(apiKey)}`;
    } else if (provider !== 'openrouter') {
      if (!apiKey) throw new Error(`Cần nhập API Key ${provider} để tải model`);
      headers.Authorization = `Bearer ${apiKey}`;
    } else if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const res = await gmRequestJson('GET', url, headers);
    if (res.status < 200 || res.status >= 300) {
      throw new Error(res.json?.error?.message || `HTTP ${res.status}`);
    }

    let list = [];
    if (provider === 'gemini') {
      list = (res.json?.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, ''));
    } else {
      list = (res.json?.data || []).map((m) => m.id).filter(Boolean);
      if (provider === 'openrouter') {
        const freeFirst = list.filter((id) => id.includes(':free') || id === 'openrouter/free');
        list = freeFirst.length ? freeFirst : list.slice(0, 40);
      }
    }
    state.fetchedModelsMap[provider] = list;
    return list;
  }

  function parseAiChoiceToAnswers(aiReply, options, type) {
    const clean = cleanAiText(aiReply);
    if (!clean) return [];
    if (type === 'BLANK' || options.length === 0) {
      return [clean.replace(/^đáp án\s*[:\-]\s*/i, '').trim()];
    }

    const letterHit = clean.match(/\b([A-D])\b/i);
    if (letterHit) {
      const idx = 'ABCD'.indexOf(letterHit[1].toUpperCase());
      if (options[idx]) return [options[idx]];
    }

    const normReply = normText(clean);
    for (const opt of options) {
      if (normReply === normText(opt) || normReply.includes(normText(opt))) {
        return [opt];
      }
    }
    return [clean];
  }

  // -------------------- BATCH SOLVE (1 REQUEST / LÔ) --------------------
  const BATCH_SIZE = 20;
  const BATCH_LETTERS = 'ABCDEF';

  // Gom các câu trong questionsMap chưa có đáp án.
  // Câu có ảnh (khi Vision bật) để đường giải lẻ xử lý.
  function collectBatchCandidates(force = false) {
    const out = [];
    for (const q of state.questionsMap.values()) {
      if (!q.text) continue;
      if (q.answers && q.answers.length) continue;
      if (q.imageUrl && state.visionEnabled) continue;
      if (!force && (state.solvedLockKeys.has(q.id) || state.batchSentKeys.has(q.id))) continue;
      const cached = cacheLoadAnswer(q.text, q.options);
      if (cached && cached.length) {
        q.answers = cached;
        q.source = 'cache';
        state.solvedLockKeys.add(q.id);
        continue;
      }
      out.push(q);
    }
    return out;
  }

  function buildBatchPrompt(chunk) {
    const head =
      'Bạn làm bài trắc nghiệm. Với mỗi câu dưới đây hãy chọn đáp án đúng nhất.\n' +
      'Chỉ trả về MỘT mảng JSON, không giải thích, không markdown. Mỗi phần tử có dạng {"n":<số câu>,"a":[...]}.\n' +
      '- Câu có lựa chọn: "a" là danh sách chữ cái đáp án đúng, ví dụ ["B"]. Câu chọn nhiều đáp án thì liệt kê nhiều chữ cái.\n' +
      '- Câu không có lựa chọn (điền chỗ trống): "a" là ["đáp án ngắn gọn"].\n\n';
    const body = chunk
      .map((q, i) => {
        const opts = (q.options || []).map((o, j) => `${BATCH_LETTERS[j] || j + 1}. ${o}`).join('\n');
        const multi = /MSQ|MULTI/.test(q.type || '') ? ' (chọn nhiều đáp án)' : '';
        return `Câu ${i + 1}${multi}: ${q.text}\n${opts || '(không có lựa chọn)'}`;
      })
      .join('\n\n');
    return head + body;
  }

  // Trả về Map(số câu trong lô -> mảng chuỗi đáp án thô)
  function parseBatchReply(reply) {
    const clean = cleanAiText(reply).replace(/```json|```/gi, '');
    let objs = [];
    const s = clean.indexOf('[');
    const e = clean.lastIndexOf(']');
    if (s >= 0 && e > s) {
      try {
        const arr = JSON.parse(clean.slice(s, e + 1));
        if (Array.isArray(arr)) objs = arr;
      } catch {}
    }
    if (objs.length === 0) {
      // JSON bị cắt giữa chừng: nhặt từng object hoàn chỉnh
      (clean.match(/\{[^{}]*\}/g) || []).forEach((m) => {
        try { objs.push(JSON.parse(m)); } catch {}
      });
    }
    const out = new Map();
    objs.forEach((o) => {
      const n = Number(o?.n);
      if (!Number.isInteger(n) || o.a === undefined || o.a === null) return;
      out.set(n, Array.isArray(o.a) ? o.a.map(String) : [String(o.a)]);
    });
    return out;
  }

  // Đổi đáp án thô (chữ cái hoặc nội dung) thành đúng chuỗi lựa chọn của câu.
  function resolveBatchAnswers(q, rawList) {
    const opts = q.options || [];
    if (opts.length === 0) return rawList.map((a) => String(a).trim()).filter(Boolean).slice(0, 1);

    const tokens = [];
    rawList.forEach((a) => {
      const t = String(a).trim();
      if (/^[A-F](\s*[,;&]\s*[A-F])+$/i.test(t)) t.split(/[\s,;&]+/).filter(Boolean).forEach((x) => tokens.push(x));
      else tokens.push(t);
    });

    const res = [];
    const push = (o) => { if (o && !res.includes(o)) res.push(o); };
    tokens.forEach((t) => {
      const single = t.match(/^([A-F])\s*(?:[.):]\s*.*)?$/i);
      if (single) {
        push(opts[BATCH_LETTERS.indexOf(single[1].toUpperCase())]);
        return;
      }
      const nt = normText(t);
      if (!nt) return;
      push(opts.find((o) => normText(o) === nt) || opts.find((o) => normText(o).includes(nt) || nt.includes(normText(o))));
    });
    return res;
  }

  async function batchSolveAll(force = false) {
    if (state.batchRunning) {
      if (force) showToast('Đang giải một lô trước đó, chờ chút...', 'warn');
      return;
    }
    if (!force && !(state.batchEnabled && state.aiEnabled)) return;
    if (force) state.batchBackoffUntil = 0;

    const cands = collectBatchCandidates(force);
    if (cands.length === 0) {
      if (force) showToast('Không còn câu nào cần giải', 'info');
      highlightCorrectAnswers();
      renderAnswersMenu();
      return;
    }

    state.batchRunning = true;
    let solved = 0;
    try {
      showToast(`AI đang giải trước ${cands.length} câu...`, 'info');
      for (let i = 0; i < cands.length; i += BATCH_SIZE) {
        const chunk = cands.slice(i, i + BATCH_SIZE);

        let reply;
        try {
          reply = await callAiProvider(buildBatchPrompt(chunk), '', false, chunk.length * 40 + 200);
        } catch (err) {
          // Lô lỗi: không đánh dấu "đã gửi", nghỉ 60s rồi đường giải lẻ tiếp quản.
          state.batchBackoffUntil = Date.now() + 60000;
          showToast('Giải lô thất bại: ' + (err?.message || err), 'err');
          break;
        }

        // Lô có phản hồi: không tự gom lại, câu nào AI bỏ sót sẽ được giải lẻ khi tới câu đó.
        chunk.forEach((q) => state.batchSentKeys.add(q.id));

        const map = parseBatchReply(reply);
        chunk.forEach((q, j) => {
          const raw = map.get(j + 1);
          if (!raw) return;
          const answers = resolveBatchAnswers(q, raw);
          if (answers.length === 0) return;
          q.answers = answers;
          q.source = 'ai-batch';
          state.solvedLockKeys.add(q.id);
          state.solvedLockKeys.add('txt_' + normText(q.text).slice(0, 60));
          cacheSaveAnswer(q.text, q.options, answers);
          solved++;
        });
      }
    } finally {
      state.batchRunning = false;
    }

    highlightCorrectAnswers();
    renderAnswersMenu();
    showToast(`Đã giải trước ${solved}/${cands.length} câu`, solved ? 'ok' : 'warn');

    // Có payload mới đến trong lúc đang chạy thì gom tiếp; còn lại để câu hiện tại được giải lẻ nếu thiếu.
    scheduleBatchSolve(800);
    setTimeout(onQuestionChangedOrUpdated, 300);
  }

  // Trả về true nếu lô đang chờ/đang chạy/vừa được hẹn (đường giải lẻ nên đứng ngoài).
  // reset = true: dời giờ chạy (dùng khi payload mới về, để gom nhiều payload thành một lượt).
  function scheduleBatchSolve(delay = 1500, reset = false) {
    if (!state.batchEnabled || !state.aiEnabled) return false;
    if (state.batchRunning) return true;
    if (Date.now() < state.batchBackoffUntil) return false;
    if (!hasAnyApiKey()) return false;

    if (state.batchPending) {
      if (!reset) return true;
      clearTimeout(state.batchTimer);
    } else if (collectBatchCandidates(false).length === 0) {
      return false;
    }

    state.batchPending = true;
    state.batchTimer = setTimeout(() => {
      state.batchPending = false;
      batchSolveAll(false);
    }, delay);
    return true;
  }

  async function solveCurrentQuestionWithAi(force = false) {
    const dom = extractQuestionFromDom();
    if (!dom.text) return;

    const qKey = getCurrentQuestionId() || 'txt_' + normText(dom.text).slice(0, 60);
    const existing = state.questionsMap.get(qKey);

    if (!force) {
      if (state.solvedLockKeys.has(qKey)) return;
      if (existing && existing.answers && existing.answers.length > 0) return;
      const cached = cacheLoadAnswer(dom.text, dom.options);
      if (cached && cached.length > 0) {
        highlightCorrectAnswers();
        return;
      }
    }

    if (state.inFlightAiKeys.has(qKey)) return;
    state.inFlightAiKeys.add(qKey);

    try {
      const wrongSet = state.wrongAnswersMap.get(qKey) || new Set();
      const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
      const optLines = dom.options
        .map((o, idx) => `${letters[idx] || idx + 1}. ${o}${wrongSet.has(normText(o)) ? ' [ĐÃ SAI - BỎ QUA]' : ''}`)
        .join('\n');

      const prompt =
        dom.options.length > 0
          ? `Chọn đúng 1 đáp án đúng nhất. Chỉ trả lời ký tự chữ cái (ví dụ: A hoặc B) và nội dung ngắn gọn.\nCâu hỏi: ${dom.text}\nCác lựa chọn:\n${optLines}`
          : `Trả lời ngắn gọn chính xác phần điền vào chỗ trống (chỉ xuất đáp án):\nCâu hỏi: ${dom.text}`;

      const reply = await callAiProvider(prompt, dom.imageUrl, false);
      const parsed = parseAiChoiceToAnswers(reply, dom.options, dom.type);

      if (parsed.length > 0) {
        const entry = existing || {
          id: qKey,
          text: dom.text,
          type: dom.type,
          options: dom.options,
          answers: [],
          source: 'ai',
          imageUrl: dom.imageUrl,
        };
        entry.answers = parsed;
        entry.source = 'ai';
        state.questionsMap.set(qKey, entry);
        state.solvedLockKeys.add(qKey);
        cacheSaveAnswer(dom.text, dom.options, parsed);
        highlightCorrectAnswers();
        renderAnswersMenu();
        showToast('AI đã giải xong câu hỏi hiện tại', 'ok');
        scheduleAutoFill();
      }
    } catch (err) {
      showToast('AI giải thất bại: ' + (err?.message || err), 'err');
    } finally {
      state.inFlightAiKeys.delete(qKey);
    }
  }

  async function explainCurrentQuestionWithAi() {
    const dom = extractQuestionFromDom();
    const box = state.shadow?.querySelector('#explain-box');
    if (!dom.text || !box) return;
    box.style.display = 'block';
    box.textContent = '⏳ Đang tạo giải thích ngắn gọn...';
    try {
      const optLines = dom.options.map((o, i) => `${'ABCD'[i] || i + 1}. ${o}`).join('\n');
      const prompt = `Giải thích ngắn gọn bằng tiếng Việt (tối đa 3 câu) vì sao đáp án đúng:\nCâu hỏi: ${dom.text}\n${optLines}`;
      const reply = await callAiProvider(prompt, dom.imageUrl, true);
      box.textContent = reply || 'Không có nội dung phản hồi.';
    } catch (err) {
      box.textContent = '❌ Lỗi: ' + (err?.message || err);
    }
  }

  async function testApi() {
    const banner = state.shadow?.querySelector('#api-status-banner');
    if (banner) banner.textContent = '⏳ Đang kiểm tra kết nối API...';
    try {
      const res = await callAiProvider('Trả lời đúng 1 chữ: OK', '', false);
      if (banner) banner.textContent = `✅ Kết nối thành công! Phản hồi: "${res.slice(0, 40)}"`;
      showToast('Test API thành công!', 'ok');
    } catch (err) {
      if (banner) banner.textContent = `❌ Lỗi: ${err?.message || err}`;
      showToast('Test API thất bại', 'err');
    }
  }

  function setAiIndicatorColor(status, msg = '') {
    state.aiStatus = status;
    if (msg) state.aiStatusMsg = msg;
    const dot = state.shadow?.querySelector('#main-ai-indicator');
    if (dot) {
      dot.className = 'ai-dot ai-dot-' + status;
      dot.title = state.aiStatusMsg;
    }
    const banner = state.shadow?.querySelector('#api-status-banner');
    if (banner && msg) banner.textContent = msg;
  }

  // -------------------- NOTIFICATIONS & GHOST BAR --------------------
  function showToast(msg, type = 'info') {
    if (!state.notificationsEnabled || !state.toastWrap) return;
    const item = document.createElement('div');
    item.className = 'toast toast-' + type;
    item.textContent = msg;
    state.toastWrap.appendChild(item);
    setTimeout(() => {
      item.style.opacity = '0';
      setTimeout(() => item.remove(), 250);
    }, 2600);
  }

  function updateGhostBar(answerStr) {
    if (!state.ghostBar) return;
    if (!state.ghostModeEnabled || !answerStr) {
      state.ghostBar.style.display = 'none';
      return;
    }
    state.ghostBar.style.display = 'block';
    state.ghostBar.textContent = '✓ ' + answerStr;
  }

  // -------------------- EXPORT & BACKUP --------------------
  function exportQuestions(format) {
    const list = Array.from(state.questionsMap.values());
    if (list.length === 0) {
      showToast('Chưa có câu hỏi nào để xuất', 'warn');
      return;
    }
    let content = '';
    let mime = 'text/plain;charset=utf-8';
    const ext = format;

    if (format === 'json') {
      content = JSON.stringify(list, null, 2);
      mime = 'application/json';
    } else if (format === 'csv') {
      const esc = (v) => '"' + String(v || '').replace(/"/g, '""') + '"';
      content = 'Question,Answers,Source\n' + list.map((q) => `${esc(q.text)},${esc(q.answers.join(' | '))},${esc(q.source)}`).join('\n');
      mime = 'text/csv;charset=utf-8';
    } else {
      content = list.map((q, i) => `Câu ${i + 1}: ${q.text}\nĐáp án: ${q.answers.join(' | ') || '(Chưa rõ)'}`).join('\n\n');
    }

    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `wayground_answers_${Date.now()}.${ext}`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast(`Đã xuất ${list.length} câu (.${ext.toUpperCase()})`, 'ok');
  }

  function backupConfig() {
    const data = {
      logoUrl: state.logoUrl,
      answerColor: state.answerColor,
      uiAccentColor: state.uiAccentColor,
      uiBgColor: state.uiBgColor,
      apiProfiles: state.apiProfiles,
      activeApiId: state.activeApiId,
      autoFallbackApi: state.autoFallbackApi,
      visionEnabled: state.visionEnabled,
      notificationsEnabled: state.notificationsEnabled,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'wayground_helper_config.json';
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Đã sao lưu cấu hình!', 'ok');
  }

  function restoreConfig(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const cfg = JSON.parse(String(reader.result || '{}'));
        if (cfg.logoUrl) { state.logoUrl = cfg.logoUrl; GM_setValue('logoUrl', cfg.logoUrl); }
        if (cfg.answerColor) { state.answerColor = cfg.answerColor; GM_setValue('answerColor', cfg.answerColor); }
        if (cfg.uiAccentColor) { state.uiAccentColor = cfg.uiAccentColor; GM_setValue('uiAccentColor', cfg.uiAccentColor); }
        if (cfg.uiBgColor) { state.uiBgColor = cfg.uiBgColor; GM_setValue('uiBgColor', cfg.uiBgColor); }
        if (Array.isArray(cfg.apiProfiles) && cfg.apiProfiles.length) {
          state.apiProfiles = cfg.apiProfiles;
          GM_setValue('apiProfiles', cfg.apiProfiles);
        }
        if (cfg.activeApiId) { state.activeApiId = cfg.activeApiId; GM_setValue('activeApiId', cfg.activeApiId); }
        applyThemeVariables();
        renderAiProfileFields();
        showToast('Đã khôi phục cấu hình!', 'ok');
      } catch {
        showToast('File cấu hình không hợp lệ', 'err');
      }
    };
    reader.readAsText(file);
  }

  // -------------------- UI THEME & COLORS --------------------
  function hexToRgba(hex, alpha) {
    const clean = String(hex || '#0f172a').replace('#', '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
    const n = parseInt(full, 16);
    if (isNaN(n)) return `rgba(15, 23, 42, ${alpha})`;
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }

  function applyThemeVariables() {
    if (!state.host) return;
    state.host.style.setProperty('--ui-accent', state.uiAccentColor);
    state.host.style.setProperty('--ui-accent-soft', hexToRgba(state.uiAccentColor, 0.22));
    const ga = state.glassAlpha;
    state.host.style.setProperty('--ui-bg-top', hexToRgba(state.uiBgColor, Math.min(0.95, ga + 0.08)));
    state.host.style.setProperty('--ui-bg-bottom', hexToRgba(state.uiBgColor, Math.max(0.05, ga - 0.10)));
    state.host.style.setProperty('--ans-color', state.answerColor);
    injectPageStyles();
  }

  function verifyBackgroundColor() {
    applyThemeVariables();
  }

  // -------------------- BUILD SHADOW DOM UI --------------------
  function buildUi() {
    if (state.host || !document.body) return;

    const host = document.createElement('div');
    host.id = 'qk-helper-host';
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
    document.body.appendChild(host);
    state.host = host;

    const shadow = host.attachShadow({ mode: 'open' });
    state.shadow = shadow;

    shadow.innerHTML = `
      <style>
        :host {
          --ui-accent: #ef4444;
          --ui-accent-soft: rgba(239, 68, 68, 0.22);
          --ui-bg-top: rgba(15, 23, 42, 0.58);
          --ui-bg-bottom: rgba(15, 23, 42, 0.40);
          --ans-color: #22c55e;
          --glass-edge: rgba(255, 255, 255, 0.22);
          --glass-hi: rgba(255, 255, 255, 0.50);
          --text-dim: rgba(255, 255, 255, 0.64);
          --ease-liquid: cubic-bezier(0.22, 1, 0.36, 1);
          font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
          color: #f8fafc;
        }
        * {
          box-sizing: border-box;
          scrollbar-width: thin;
          scrollbar-color: var(--ui-accent) rgba(255, 255, 255, 0.08);
        }
        *::-webkit-scrollbar {
          width: 6px;
          height: 6px;
        }
        *::-webkit-scrollbar-track {
          background: rgba(255, 255, 255, 0.06);
          border-radius: 999px;
          margin: 4px 0;
        }
        *::-webkit-scrollbar-thumb {
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.5), var(--ui-accent));
          border-radius: 999px;
          border: 1px solid rgba(255, 255, 255, 0.25);
        }
        *::-webkit-scrollbar-thumb:hover {
          filter: brightness(1.18);
        }

        /* ===== Kính lỏng: panel ===== */
        .panel {
          position: fixed;
          width: 48px;
          height: 48px;
          border-radius: 24px;
          border: 1px solid var(--glass-edge);
          background:
            radial-gradient(120% 90% at 0% 0%, var(--ui-accent-soft), transparent 55%),
            linear-gradient(160deg, var(--ui-bg-top), var(--ui-bg-bottom));
          backdrop-filter: blur(26px) saturate(180%) brightness(0.96);
          -webkit-backdrop-filter: blur(26px) saturate(180%) brightness(0.96);
          box-shadow:
            0 24px 48px -12px rgba(0, 0, 0, 0.45),
            0 4px 14px rgba(0, 0, 0, 0.18),
            inset 0 1px 0 var(--glass-hi),
            inset 0 -1px 0 rgba(255, 255, 255, 0.10),
            inset 0 0 28px rgba(255, 255, 255, 0.06);
          pointer-events: auto;
          overflow: hidden;
          transition:
            width 0.38s var(--ease-liquid),
            border-radius 0.38s var(--ease-liquid),
            opacity 0.2s ease,
            box-shadow 0.3s ease;
          display: flex;
          flex-direction: column;
        }
        .panel.expanded {
          width: min(368px, calc(100vw - 24px));
          height: auto;
          max-height: min(600px, calc(100vh - 24px));
          border-radius: 28px;
        }
        .panel.hidden-ui {
          opacity: 0;
          pointer-events: none;
        }
        /* điểm sáng phản chiếu bám theo con trỏ */
        .panel::before {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: inherit;
          background:
            radial-gradient(220px circle at var(--mx, 28%) var(--my, 0%), rgba(255, 255, 255, 0.26), transparent 62%),
            linear-gradient(180deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0) 38%);
          pointer-events: none;
          z-index: 0;
        }
        /* viền sáng (rim light) */
        .panel::after {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: inherit;
          padding: 1.5px;
          background: linear-gradient(135deg, rgba(255, 255, 255, 0.75), rgba(255, 255, 255, 0.08) 38%, rgba(255, 255, 255, 0.04) 62%, rgba(255, 255, 255, 0.5));
          -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
          -webkit-mask-composite: xor;
          mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
          mask-composite: exclude;
          pointer-events: none;
          z-index: 2;
        }
        .panel > * {
          position: relative;
          z-index: 1;
        }

        .panel-header {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 0;
          height: 44px;
          cursor: grab;
          touch-action: none;
          user-select: none;
          flex-shrink: 0;
        }
        .panel.expanded .panel-header {
          padding: 8px 10px;
          height: 54px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.10);
        }
        .panel-header:active { cursor: grabbing; }

        .logo-wrap {
          width: 44px;
          height: 44px;
          border-radius: 50%;
          overflow: hidden;
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--ui-accent-soft);
          font-weight: 800;
          font-size: 14px;
          color: #fff;
          transition: border-radius 0.38s var(--ease-liquid);
        }
        .panel.expanded .logo-wrap {
          width: 36px;
          height: 36px;
          border-radius: 12px;
          border: 1px solid rgba(255, 255, 255, 0.45);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.5), 0 4px 10px rgba(0, 0, 0, 0.25);
        }
        #logo-img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          pointer-events: none;
          user-select: none;
        }

        .header-meta, .header-actions, .tabs, .tab-body {
          display: none;
        }
        .panel.expanded .header-meta {
          display: flex;
          flex-direction: column;
          flex: 1;
          min-width: 0;
        }
        .panel.expanded .header-actions {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .panel.expanded .tabs {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 3px;
          margin: 8px 10px 0;
          padding: 3px;
          border-radius: 14px;
          background: rgba(0, 0, 0, 0.20);
          box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.30), inset 0 0 0 1px rgba(255, 255, 255, 0.07);
          flex-shrink: 0;
        }
        .panel.expanded .tab-body {
          display: block;
          padding: 10px;
          overflow-y: auto;
          flex: 1;
        }

        .title {
          font-size: 13px;
          font-weight: 700;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          text-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
        }
        .credit {
          font-size: 10.5px;
          color: var(--text-dim);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .ai-dot {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          display: inline-block;
          flex-shrink: 0;
        }
        .ai-dot-idle { background: #94a3b8 !important; box-shadow: 0 0 6px #94a3b8 !important; }
        .ai-dot-working { background: #f59e0b !important; box-shadow: 0 0 8px #f59e0b !important; }
        .ai-dot-ok { background: #22c55e !important; box-shadow: 0 0 8px #22c55e !important; }
        .ai-dot-warn { background: #fb923c !important; box-shadow: 0 0 8px #fb923c !important; }
        .ai-dot-error { background: #ef4444 !important; box-shadow: 0 0 8px #ef4444 !important; }

        .icon-btn {
          width: 28px;
          height: 28px;
          border-radius: 50%;
          border: 1px solid rgba(255, 255, 255, 0.22);
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0.06));
          color: #fff;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 12px;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45), 0 2px 6px rgba(0, 0, 0, 0.2);
          transition: transform 0.25s var(--ease-liquid), background 0.2s;
        }
        .icon-btn:hover { transform: scale(1.08); }
        .icon-btn:active { transform: scale(0.94); }
        .icon-btn.active {
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.34), rgba(255, 255, 255, 0) 60%), var(--ui-accent);
          border-color: rgba(255, 255, 255, 0.4);
        }

        .tab-btn {
          border: none;
          border-radius: 11px;
          background: transparent;
          color: var(--text-dim);
          font-size: 11.5px;
          font-weight: 600;
          padding: 6px 4px;
          cursor: pointer;
          transition: background 0.3s var(--ease-liquid), color 0.2s, box-shadow 0.3s;
        }
        .tab-btn:hover { color: #fff; }
        .tab-btn.active {
          color: #fff;
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.34), rgba(255, 255, 255, 0) 58%), var(--ui-accent);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.55), 0 4px 12px var(--ui-accent-soft);
        }

        .tab-pane { display: none; flex-direction: column; gap: 8px; }
        .tab-pane.active { display: flex; }

        .card {
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.11), rgba(255, 255, 255, 0.04));
          border: 1px solid rgba(255, 255, 255, 0.14);
          border-radius: 16px;
          padding: 10px 11px;
          display: flex;
          flex-direction: column;
          gap: 7px;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 4px 14px rgba(0, 0, 0, 0.12);
        }
        .card-title {
          font-size: 10.5px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.4px;
          color: var(--text-dim);
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .row-toggle {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 12.5px;
          padding: 2px 0;
          text-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
        }

        .switch {
          position: relative;
          width: 42px;
          height: 24px;
          display: inline-block;
          flex-shrink: 0;
        }
        .switch input { opacity: 0; width: 0; height: 0; }
        .slider {
          position: absolute;
          inset: 0;
          background: rgba(255, 255, 255, 0.16);
          border: 1px solid rgba(255, 255, 255, 0.20);
          border-radius: 999px;
          cursor: pointer;
          box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.25), inset 0 -1px 0 rgba(255, 255, 255, 0.12);
          transition: background 0.3s var(--ease-liquid), box-shadow 0.3s;
        }
        .slider::before {
          content: '';
          position: absolute;
          width: 18px;
          height: 18px;
          left: 2px;
          top: 2px;
          background: radial-gradient(circle at 30% 25%, #ffffff, #e8eefc 60%, #cfd8ec);
          border-radius: 50%;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35), inset 0 -1px 2px rgba(0, 0, 0, 0.10);
          transition: transform 0.38s var(--ease-liquid);
        }
        .switch input:checked + .slider {
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.28), rgba(255, 255, 255, 0) 60%), var(--ui-accent);
          box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.2), 0 0 12px var(--ui-accent-soft);
        }
        .switch input:checked + .slider::before {
          transform: translateX(18px);
        }

        .grid-2 {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 7px;
        }
        .grid-3 {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 7px;
        }
        .flex-row {
          display: flex;
          gap: 6px;
          align-items: center;
        }

        .field {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .field-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 11px;
          color: rgba(255, 255, 255, 0.78);
        }
        .guide-link {
          color: #fff;
          text-decoration: none;
          font-size: 10.5px;
          font-weight: 700;
          opacity: 0.9;
        }
        .guide-link:hover { text-decoration: underline; opacity: 1; }

        input[type="text"], input[type="number"], select, textarea {
          width: 100%;
          background: rgba(0, 0, 0, 0.22);
          border: 1px solid rgba(255, 255, 255, 0.16);
          border-radius: 10px;
          color: #f8fafc;
          padding: 6px 9px;
          font-size: 12px;
          outline: none;
          font-family: inherit;
          box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.25), inset 0 -1px 0 rgba(255, 255, 255, 0.08);
          transition: border-color 0.2s, box-shadow 0.2s;
        }
        input::placeholder, textarea::placeholder {
          color: rgba(255, 255, 255, 0.42);
        }
        select option {
          background: #1e293b;
          color: #f8fafc;
        }
        input:focus, select:focus, textarea:focus {
          border-color: rgba(255, 255, 255, 0.55);
          box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.25), 0 0 0 3px var(--ui-accent-soft);
        }
        input[type="checkbox"] {
          accent-color: var(--ui-accent);
        }
        input[type="color"] {
          width: 100%;
          height: 30px;
          padding: 2px;
          border-radius: 10px;
          border: 1px solid rgba(255, 255, 255, 0.22);
          background: rgba(0, 0, 0, 0.22);
          cursor: pointer;
        }
        input[type="range"] {
          -webkit-appearance: none;
          appearance: none;
          width: 100%;
          height: 6px;
          padding: 0;
          border: none;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.22);
          box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.3);
          outline: none;
        }
        input[type="range"]::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          width: 18px;
          height: 18px;
          border-radius: 50%;
          border: none;
          background: radial-gradient(circle at 30% 25%, #ffffff, #dfe6f7);
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
          cursor: pointer;
        }
        input[type="range"]::-moz-range-thumb {
          width: 18px;
          height: 18px;
          border-radius: 50%;
          border: none;
          background: radial-gradient(circle at 30% 25%, #ffffff, #dfe6f7);
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
          cursor: pointer;
        }
        textarea#api-keys {
          resize: vertical;
          min-height: 46px;
          max-height: 90px;
          font-family: ui-monospace, monospace;
          font-size: 11px;
        }
        textarea#api-keys.masked {
          -webkit-text-security: disc;
        }

        .btn {
          border: 1px solid rgba(255, 255, 255, 0.22);
          border-radius: 12px;
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0.07));
          color: #fff;
          padding: 7px 10px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          white-space: nowrap;
          text-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.40), 0 4px 12px rgba(0, 0, 0, 0.18);
          transition: transform 0.25s var(--ease-liquid), background 0.2s, filter 0.2s;
        }
        .btn:hover {
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.32), rgba(255, 255, 255, 0.12));
          transform: translateY(-1px);
        }
        .btn:active { transform: translateY(0) scale(0.98); }
        .btn-primary {
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.36), rgba(255, 255, 255, 0) 55%), var(--ui-accent);
          border-color: rgba(255, 255, 255, 0.35);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.55), 0 6px 18px var(--ui-accent-soft);
        }
        .btn-primary:hover {
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.42), rgba(255, 255, 255, 0) 55%), var(--ui-accent);
          filter: brightness(1.08);
        }
        .btn-sm { padding: 5px 8px; font-size: 11px; border-radius: 10px; }

        #explain-box {
          display: none;
          background: rgba(0, 0, 0, 0.26);
          border: 1px solid rgba(255, 255, 255, 0.10);
          border-left: 3px solid var(--ui-accent);
          border-radius: 12px;
          padding: 8px 10px;
          font-size: 11.5px;
          line-height: 1.45;
          max-height: 120px;
          overflow-y: auto;
        }

        #api-status-banner {
          font-size: 11px;
          padding: 7px 10px;
          border-radius: 12px;
          background: rgba(0, 0, 0, 0.22);
          border: 1px solid rgba(255, 255, 255, 0.10);
          color: rgba(255, 255, 255, 0.82);
          word-break: break-word;
        }

        #ans-list {
          display: flex;
          flex-direction: column;
          gap: 6px;
          max-height: 360px;
          overflow-y: auto;
        }
        .ans-item {
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.10), rgba(255, 255, 255, 0.04));
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 12px;
          padding: 7px 9px;
          font-size: 11.5px;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
        }
        .ans-q { font-weight: 600; margin-bottom: 4px; color: #fff; }
        .ans-pill {
          display: inline-block;
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.28), rgba(255, 255, 255, 0) 60%), var(--ui-accent-soft);
          border: 1px solid rgba(255, 255, 255, 0.35);
          color: #fff;
          border-radius: 999px;
          padding: 2px 9px;
          font-size: 11px;
          cursor: pointer;
          margin: 2px 4px 0 0;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35);
        }

        .ghost-bar {
          position: fixed;
          bottom: 12px;
          left: 50%;
          transform: translateX(-50%);
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0.04)), var(--ui-bg-top);
          border: 1px solid rgba(255, 255, 255, 0.30);
          color: #fff;
          padding: 6px 14px;
          border-radius: 999px;
          font-size: 12px;
          font-weight: 600;
          pointer-events: none;
          display: none;
          backdrop-filter: blur(20px) saturate(170%);
          -webkit-backdrop-filter: blur(20px) saturate(170%);
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.5);
          text-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
        }

        .toast-wrap {
          position: fixed;
          top: 14px;
          right: 14px;
          display: flex;
          flex-direction: column;
          gap: 6px;
          pointer-events: none;
        }
        .toast {
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0.04)), var(--ui-bg-top);
          border: 1px solid rgba(255, 255, 255, 0.26);
          border-left: 3px solid var(--ui-accent);
          color: #fff;
          padding: 8px 12px;
          border-radius: 14px;
          font-size: 12px;
          backdrop-filter: blur(20px) saturate(170%);
          -webkit-backdrop-filter: blur(20px) saturate(170%);
          box-shadow: 0 10px 26px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.45);
          text-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
          transition: opacity 0.25s;
        }
        .toast-ok { border-left-color: #22c55e; }
        .toast-warn { border-left-color: #f59e0b; }
        .toast-err { border-left-color: #ef4444; }

        /* trình duyệt không hỗ trợ backdrop-filter: nền đặc hơn để vẫn đọc được */
        @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
          .panel, .ghost-bar, .toast { background: rgba(15, 23, 42, 0.92); }
        }
        @media (prefers-reduced-transparency: reduce) {
          .panel, .ghost-bar, .toast {
            background: rgba(15, 23, 42, 0.96);
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
          }
          .panel::before { display: none; }
        }
        @media (prefers-reduced-motion: reduce) {
          * { transition: none !important; }
        }
      </style>

      <div class="toast-wrap" id="toast-wrap"></div>
      <div class="ghost-bar" id="qk-ghost-bar"></div>

      <div class="panel" id="panel">
        <div class="panel-header" id="panel-header">
          <div class="logo-wrap" id="logo-wrap">
            <img id="logo-img" draggable="false" alt="QK" />
            <span id="logo-fallback" style="display:none">QK</span>
          </div>
          <div class="header-meta">
            <div class="title">${SCRIPT_TITLE}</div>
            <div class="credit">${SCRIPT_CREDIT}</div>
          </div>
          <div class="header-actions">
            <span class="ai-dot ai-dot-idle" id="main-ai-indicator" title="Trạng thái AI"></span>
            <button class="icon-btn" id="btn-pin" title="Ghim mở">📌</button>
            <button class="icon-btn" id="btn-close" title="Ẩn UI (Option/Ctrl)">✕</button>
          </div>
        </div>

        <div class="tabs">
          <button class="tab-btn active" data-tab="main">Chính</button>
          <button class="tab-btn" data-tab="answers" id="tab-ans-btn">Đáp án 0</button>
          <button class="tab-btn" data-tab="ai">AI (5 Free)</button>
          <button class="tab-btn" data-tab="settings">Cài đặt</button>
        </div>

        <div class="tab-body">
          <!-- TAB CHÍNH -->
          <div class="tab-pane active" id="pane-main">
            <div class="card">
              <div class="card-title">Hiển thị & Hỗ trợ AI</div>
              <div class="row-toggle">
                <span>Đánh dấu đáp án (✓)</span>
                <label class="switch"><input type="checkbox" id="chk-ans" /><span class="slider"></span></label>
              </div>
              <div class="row-toggle">
                <span>AI tự động giải câu thiếu</span>
                <label class="switch"><input type="checkbox" id="chk-ai" /><span class="slider"></span></label>
              </div>
              <div class="row-toggle">
                <span>AI giải trước toàn bộ (1 lượt)</span>
                <label class="switch"><input type="checkbox" id="chk-batch" /><span class="slider"></span></label>
              </div>
              <div class="row-toggle">
                <span>Tự động điền đáp án đúng</span>
                <label class="switch"><input type="checkbox" id="chk-autofill" /><span class="slider"></span></label>
              </div>
              <div class="row-toggle">
                <span>AI đọc ảnh câu hỏi (Vision)</span>
                <label class="switch"><input type="checkbox" id="chk-vision" /><span class="slider"></span></label>
              </div>
              <div class="row-toggle">
                <span>Thông báo (Notifications)</span>
                <label class="switch"><input type="checkbox" id="chk-notif" /><span class="slider"></span></label>
              </div>
              <div class="row-toggle">
                <span>Ghost Mini Bar (góc dưới)</span>
                <label class="switch"><input type="checkbox" id="chk-ghost" /><span class="slider"></span></label>
              </div>
            </div>

            <div class="grid-2">
              <button class="btn btn-primary" id="btn-solve-now">⚡ Giải AI (Alt+A)</button>
              <button class="btn" id="btn-explain-now">💡 Giải thích AI</button>
            </div>
            <button class="btn" id="btn-batch-now">📦 Giải toàn bộ ngay</button>
            <div id="explain-box"></div>
          </div>

          <!-- TAB ĐÁP ÁN -->
          <div class="tab-pane" id="pane-answers">
            <input type="text" id="ans-search" placeholder="🔍 Tìm kiếm câu hỏi hoặc đáp án..." />
            <div id="ans-list"></div>
          </div>

          <!-- TAB AI (5 FREE) -->
          <div class="tab-pane" id="pane-ai">
            <div class="card">
              <div class="card-title">Hồ sơ AI</div>
              <div class="flex-row">
                <select id="api-profile-select" style="flex:1"></select>
                <button class="btn btn-primary btn-sm" id="btn-add-profile" title="Thêm hồ sơ mới">+ Thêm</button>
                <button class="btn btn-sm" id="btn-del-profile" title="Xoá hồ sơ hiện tại">🗑</button>
              </div>
              <div class="grid-2">
                <div class="field">
                  <div class="field-head"><span>Tên AI (tự đặt)</span></div>
                  <input type="text" id="api-name" placeholder="Để trống nếu muốn..." />
                </div>
                <div class="field">
                  <div class="field-head">
                    <span>Nhà cung cấp</span>
                    <a id="api-key-guide" class="guide-link" target="_blank" rel="noopener">Lấy Key ↗</a>
                  </div>
                  <select id="api-provider"></select>
                </div>
              </div>
            </div>

            <div class="card">
              <div class="card-title">
                <span>Model & API Key</span>
                <label class="flex-row" style="font-size:10.5px;text-transform:none;font-weight:500;cursor:pointer;">
                  <input type="checkbox" id="chk-fallback" /> Tự đổi khi 429
                </label>
              </div>
              <div class="flex-row">
                <select id="api-model-select" style="flex:1"></select>
                <button class="btn btn-sm" id="btn-fetch-models">🔄 Model</button>
              </div>
              <input type="text" id="api-model-custom" placeholder="Hoặc nhập tên model tuỳ chỉnh..." />
              <div class="field">
                <div class="field-head">
                  <span>API Key (cách nhau bởi phẩy hoặc xuống dòng)</span>
                  <button class="btn btn-sm" id="btn-toggle-keys" style="padding:2px 6px;">👁</button>
                </div>
                <textarea id="api-keys" class="masked" placeholder="Dán 1 hoặc nhiều API Key..."></textarea>
              </div>
            </div>

            <div class="grid-2">
              <button class="btn btn-primary" id="btn-save-profile">💾 Lưu hồ sơ</button>
              <button class="btn" id="btn-test-api">🔌 Test API</button>
            </div>
            <div id="api-status-banner">Sẵn sàng kiểm tra API</div>
          </div>

          <!-- TAB CÀI ĐẶT -->
          <div class="tab-pane" id="pane-settings">
            <div class="card">
              <div class="card-title">Giao diện & Màu sắc</div>
              <div class="grid-3">
                <div class="field">
                  <div class="field-head"><span>Chủ đạo</span></div>
                  <input type="color" id="inp-accent-color" />
                </div>
                <div class="field">
                  <div class="field-head"><span>Nền UI</span></div>
                  <input type="color" id="inp-bg-color" />
                </div>
                <div class="field">
                  <div class="field-head"><span>Dấu ✓</span></div>
                  <input type="color" id="inp-ans-color" />
                </div>
              </div>
              <div class="field">
                <div class="field-head"><span>Độ đục kính</span><span id="glass-alpha-val"></span></div>
                <input type="range" id="inp-glass-alpha" min="12" max="90" step="1" />
              </div>
              <div class="field">
                <div class="field-head"><span>Logo URL (rơi về QK nếu lỗi)</span></div>
                <div class="flex-row">
                  <input type="text" id="inp-logo-url" placeholder="https://..." />
                  <button class="btn btn-sm" id="btn-apply-logo">Lưu</button>
                </div>
              </div>
            </div>

            <div class="card">
              <div class="card-title">Tự động điền</div>
              <div class="field">
                <div class="field-head"><span>Độ trễ trước khi chọn (ms)</span></div>
                <input type="number" id="inp-autofill-delay" min="0" max="5000" step="100" />
              </div>
              <div style="font-size:10.5px;color:rgba(255,255,255,0.64);line-height:1.4">
                Câu chọn 1 đáp án: tự bấm chọn. Câu chọn nhiều đáp án và câu điền chỗ trống: chỉ chọn/điền sẵn, bạn tự bấm Gửi.
              </div>
            </div>

            <div class="card">
              <div class="card-title">Hệ thống & An toàn</div>
              <div class="row-toggle">
                <span>Anti-Cheat (ẩn chuyển tab/blur)</span>
                <label class="switch"><input type="checkbox" id="chk-anticheat" /><span class="slider"></span></label>
              </div>
            </div>

            <div class="card">
              <div class="card-title">Xuất câu hỏi & Sao lưu</div>
              <div class="grid-3">
                <button class="btn btn-sm" id="btn-exp-json">.JSON</button>
                <button class="btn btn-sm" id="btn-exp-txt">.TXT</button>
                <button class="btn btn-sm" id="btn-exp-csv">.CSV</button>
              </div>
              <div class="grid-2">
                <button class="btn btn-sm" id="btn-backup-cfg">📤 Sao lưu Config</button>
                <button class="btn btn-sm" id="btn-restore-cfg">📥 Khôi phục Config</button>
                <input type="file" id="inp-restore-file" accept=".json" style="display:none" />
              </div>
              <div style="font-size:10.5px;color:#94a3b8;line-height:1.4">
                Phím tắt: <b>Option</b> (Mac) / <b>Ctrl</b> (Win) hoặc chạm 3 ngón để Ẩn/Hiện • <b>1–4</b> chọn đáp án • <b>Alt+A</b> giải lại AI.
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    state.toastWrap = shadow.querySelector('#toast-wrap');
    state.ghostBar = shadow.querySelector('#qk-ghost-bar');

    applyThemeVariables();
    loadLogoImage();
    setupPanelPositionAndDrag();
    setupGlassEffects();
    setupTabs();
    setupToggleControls();
    setupAiTabControls();
    setupSettingsControls();
    setupShortcuts();
    renderAnswersMenu();
    setAiIndicatorColor(state.aiStatus, state.aiStatusMsg);
  }

  function loadLogoImage() {
    const img = state.shadow?.querySelector('#logo-img');
    const fb = state.shadow?.querySelector('#logo-fallback');
    if (!img || !fb) return;
    img.onerror = () => {
      img.style.display = 'none';
      fb.style.display = 'inline';
    };
    img.onload = () => {
      img.style.display = 'block';
      fb.style.display = 'none';
    };
    img.src = state.logoUrl || DEFAULT_LOGO_URL;
  }

  function clampPosition(x, y) {
    const panel = state.shadow?.querySelector('#panel');
    const w = panel ? panel.offsetWidth || 48 : 48;
    const h = panel ? panel.offsetHeight || 48 : 48;
    const maxX = Math.max(8, win.innerWidth - w - 8);
    const maxY = Math.max(8, win.innerHeight - h - 8);
    return {
      x: Math.min(Math.max(8, x), maxX),
      y: Math.min(Math.max(8, y), maxY),
    };
  }

  function applyPanelPosition() {
    const panel = state.shadow?.querySelector('#panel');
    if (!panel) return;
    const pos = clampPosition(state.uiPos.x, state.uiPos.y);
    state.uiPos = pos;
    panel.style.left = pos.x + 'px';
    panel.style.top = pos.y + 'px';
  }

  function setExpanded(flag) {
    const panel = state.shadow?.querySelector('#panel');
    if (!panel) return;
    state.expanded = flag;
    panel.classList.toggle('expanded', flag);
    requestAnimationFrame(applyPanelPosition);
  }

  function setupPanelPositionAndDrag() {
    const panel = state.shadow.querySelector('#panel');
    const header = state.shadow.querySelector('#panel-header');
    const btnPin = state.shadow.querySelector('#btn-pin');
    const btnClose = state.shadow.querySelector('#btn-close');

    applyPanelPosition();

    panel.addEventListener('mouseenter', () => {
      if (!state.isDragging) setExpanded(true);
    });
    panel.addEventListener('mouseleave', () => {
      if (!state.pinned && !state.isDragging) setExpanded(false);
    });

    btnPin.addEventListener('click', (e) => {
      e.stopPropagation();
      state.pinned = !state.pinned;
      btnPin.classList.toggle('active', state.pinned);
      setExpanded(state.pinned || true);
    });

    btnClose.addEventListener('click', (e) => {
      e.stopPropagation();
      state.hidden = true;
      panel.classList.add('hidden-ui');
      showToast('Đã ẩn UI (bấm Option / Ctrl để mở lại)', 'info');
    });

    let startX = 0, startY = 0, origX = 0, origY = 0, moved = false;

    const onMove = (ev) => {
      if (!state.isDragging) return;
      const pt = ev.touches ? ev.touches[0] : ev;
      const dx = pt.clientX - startX;
      const dy = pt.clientY - startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
      const clamped = clampPosition(origX + dx, origY + dy);
      state.uiPos = clamped;
      panel.style.left = clamped.x + 'px';
      panel.style.top = clamped.y + 'px';
    };

    const onUp = () => {
      if (!state.isDragging) return;
      state.isDragging = false;
      GM_setValue('uiPos', state.uiPos);
      if (moved) {
        state.suppressNextClick = true;
        setTimeout(() => (state.suppressNextClick = false), 80);
      } else if (!state.expanded) {
        setExpanded(true);
      }
      win.removeEventListener('mousemove', onMove);
      win.removeEventListener('mouseup', onUp);
      win.removeEventListener('touchmove', onMove);
      win.removeEventListener('touchend', onUp);
    };

    const onDown = (ev) => {
      if (ev.target.closest('button')) return;
      const pt = ev.touches ? ev.touches[0] : ev;
      state.isDragging = true;
      moved = false;
      startX = pt.clientX;
      startY = pt.clientY;
      origX = state.uiPos.x;
      origY = state.uiPos.y;
      win.addEventListener('mousemove', onMove);
      win.addEventListener('mouseup', onUp);
      win.addEventListener('touchmove', onMove, { passive: false });
      win.addEventListener('touchend', onUp);
    };

    header.addEventListener('mousedown', onDown);
    header.addEventListener('touchstart', onDown, { passive: true });
    win.addEventListener('resize', applyPanelPosition);
  }

  function setupTabs() {
    const btns = state.shadow.querySelectorAll('.tab-btn');
    const panes = state.shadow.querySelectorAll('.tab-pane');
    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.getAttribute('data-tab');
        state.activeTab = t;
        btns.forEach((b) => b.classList.toggle('active', b === btn));
        panes.forEach((p) => p.classList.toggle('active', p.id === 'pane-' + t));
      });
    });
  }

  function setupToggleControls() {
    const bindToggle = (id, key, cb) => {
      const el = state.shadow.querySelector('#' + id);
      if (!el) return;
      el.checked = Boolean(state[key]);
      el.addEventListener('change', () => {
        state[key] = el.checked;
        GM_setValue(key, el.checked);
        if (cb) cb(el.checked);
      });
    };

    bindToggle('chk-ans', 'ansEnabled', () => toggleAllInjectedAnswers());
    bindToggle('chk-ai', 'aiEnabled', (v) => {
      if (v && !scheduleBatchSolve(0)) solveCurrentQuestionWithAi(false);
    });
    bindToggle('chk-batch', 'batchEnabled', (v) => {
      if (v) scheduleBatchSolve(0);
    });
    bindToggle('chk-autofill', 'autoFillEnabled', (v) => {
      if (v) {
        state.autoFillDoneKey = '';
        scheduleAutoFill();
      } else {
        cancelAutoFill();
      }
    });
    bindToggle('chk-vision', 'visionEnabled');
    bindToggle('chk-notif', 'notificationsEnabled');
    bindToggle('chk-ghost', 'ghostModeEnabled', () => highlightCorrectAnswers());

    state.shadow.querySelector('#btn-solve-now')?.addEventListener('click', () => solveCurrentQuestionWithAi(true));
    state.shadow.querySelector('#btn-explain-now')?.addEventListener('click', () => explainCurrentQuestionWithAi());
    state.shadow.querySelector('#btn-batch-now')?.addEventListener('click', () => batchSolveAll(true));
    state.shadow.querySelector('#ans-search')?.addEventListener('input', () => renderAnswersMenu());
  }

  function renderAnswersMenu() {
    const btn = state.shadow?.querySelector('#tab-ans-btn');
    const listEl = state.shadow?.querySelector('#ans-list');
    if (btn) btn.textContent = `Đáp án ${state.questionsMap.size}`;
    if (!listEl) return;

    const qFilter = normText(state.shadow?.querySelector('#ans-search')?.value || '');
    const items = Array.from(state.questionsMap.values()).filter((q) => {
      if (!qFilter) return true;
      return normText(q.text).includes(qFilter) || q.answers.some((a) => normText(a).includes(qFilter));
    });

    listEl.innerHTML = '';
    if (items.length === 0) {
      listEl.innerHTML = '<div style="font-size:12px;color:#94a3b8;text-align:center;padding:16px">Chưa có dữ liệu câu hỏi</div>';
      return;
    }

    items.forEach((q, idx) => {
      const div = document.createElement('div');
      div.className = 'ans-item';
      const qDiv = document.createElement('div');
      qDiv.className = 'ans-q';
      qDiv.textContent = `${idx + 1}. ${q.text || '(Câu hỏi hình ảnh)'}`;
      div.appendChild(qDiv);

      if (q.answers && q.answers.length) {
        q.answers.forEach((a) => {
          const pill = document.createElement('span');
          pill.className = 'ans-pill';
          pill.textContent = a;
          pill.title = 'Click để copy';
          pill.addEventListener('click', () => {
            navigator.clipboard?.writeText(a).catch(() => {});
            showToast('Đã copy đáp án!', 'ok');
          });
          div.appendChild(pill);
        });
      } else {
        const empty = document.createElement('span');
        empty.style.cssText = 'font-size:11px;color:#94a3b8;';
        empty.textContent = 'Chưa có đáp án';
        div.appendChild(empty);
      }
      listEl.appendChild(div);
    });
  }

  // -------------------- AI TAB CONTROLS --------------------
  function renderModelSelect(provider, currentModel) {
    const sel = state.shadow.querySelector('#api-model-select');
    const custom = state.shadow.querySelector('#api-model-custom');
    const cfg = PROVIDER_CONFIG[provider] || PROVIDER_CONFIG.groq;
    const fetched = state.fetchedModelsMap[provider] || [];
    const defaults = [cfg.defaultModel];
    const models = Array.from(new Set([...defaults, ...fetched, currentModel].filter(Boolean)));

    sel.innerHTML = '';
    models.forEach((m) => {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m;
      sel.appendChild(opt);
    });
    sel.value = currentModel || cfg.defaultModel;
    custom.value = currentModel || cfg.defaultModel;
  }

  function renderAiProfileFields() {
    const sel = state.shadow.querySelector('#api-profile-select');
    const provSel = state.shadow.querySelector('#api-provider');
    const nameInp = state.shadow.querySelector('#api-name');
    const keysInp = state.shadow.querySelector('#api-keys');
    const guide = state.shadow.querySelector('#api-key-guide');
    const fbChk = state.shadow.querySelector('#chk-fallback');

    sel.innerHTML = '';
    state.apiProfiles.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      const pLabel = PROVIDER_CONFIG[p.provider]?.label.split(' ')[0] || p.provider;
      opt.textContent = p.name ? `${p.name} — ${pLabel}` : `(Chưa đặt tên) — ${pLabel}`;
      sel.appendChild(opt);
    });
    sel.value = state.activeApiId;

    if (provSel.options.length === 0) {
      Object.entries(PROVIDER_CONFIG).forEach(([k, cfg]) => {
        const o = document.createElement('option');
        o.value = k;
        o.textContent = cfg.label;
        provSel.appendChild(o);
      });
    }

    const prof = getActiveProfile();
    const cfg = PROVIDER_CONFIG[prof.provider] || PROVIDER_CONFIG.groq;
    nameInp.value = prof.name || '';
    provSel.value = prof.provider;
    keysInp.value = prof.keys || '';
    guide.href = cfg.keyGuideUrl;
    guide.textContent = cfg.keyGuideText;
    fbChk.checked = state.autoFallbackApi;
    renderModelSelect(prof.provider, prof.model || cfg.defaultModel);
  }

  function setupAiTabControls() {
    const sel = state.shadow.querySelector('#api-profile-select');
    const provSel = state.shadow.querySelector('#api-provider');
    const modelSel = state.shadow.querySelector('#api-model-select');
    const modelCustom = state.shadow.querySelector('#api-model-custom');
    const keysInp = state.shadow.querySelector('#api-keys');
    const guide = state.shadow.querySelector('#api-key-guide');

    renderAiProfileFields();

    sel.addEventListener('change', () => {
      state.activeApiId = sel.value;
      GM_setValue('activeApiId', state.activeApiId);
      renderAiProfileFields();
    });

    provSel.addEventListener('change', () => {
      const cfg = PROVIDER_CONFIG[provSel.value] || PROVIDER_CONFIG.groq;
      guide.href = cfg.keyGuideUrl;
      guide.textContent = cfg.keyGuideText;
      renderModelSelect(provSel.value, cfg.defaultModel);
    });

    modelSel.addEventListener('change', () => {
      modelCustom.value = modelSel.value;
    });

    state.shadow.querySelector('#btn-toggle-keys').addEventListener('click', () => {
      state.keysVisible = !state.keysVisible;
      keysInp.classList.toggle('masked', !state.keysVisible);
    });

    state.shadow.querySelector('#chk-fallback').addEventListener('change', (e) => {
      state.autoFallbackApi = e.target.checked;
      GM_setValue('autoFallbackApi', state.autoFallbackApi);
    });

    state.shadow.querySelector('#btn-add-profile').addEventListener('click', () => {
      const p = createDefaultProfile('groq');
      state.apiProfiles.push(p);
      state.activeApiId = p.id;
      GM_setValue('apiProfiles', state.apiProfiles);
      GM_setValue('activeApiId', state.activeApiId);
      renderAiProfileFields();
    });

    state.shadow.querySelector('#btn-del-profile').addEventListener('click', () => {
      if (state.apiProfiles.length <= 1) {
        showToast('Cần giữ lại ít nhất 1 hồ sơ AI', 'warn');
        return;
      }
      state.apiProfiles = state.apiProfiles.filter((p) => p.id !== state.activeApiId);
      state.activeApiId = state.apiProfiles[0].id;
      GM_setValue('apiProfiles', state.apiProfiles);
      GM_setValue('activeApiId', state.activeApiId);
      renderAiProfileFields();
      showToast('Đã xoá hồ sơ AI', 'info');
    });

    state.shadow.querySelector('#btn-fetch-models').addEventListener('click', async () => {
      const provider = provSel.value;
      const firstKey = parseKeys(keysInp.value)[0] || '';
      const banner = state.shadow.querySelector('#api-status-banner');
      banner.textContent = `⏳ Đang tải danh sách model từ ${provider}...`;
      try {
        const list = await fetchProviderModels(provider, firstKey);
        renderModelSelect(provider, modelCustom.value.trim() || PROVIDER_CONFIG[provider].defaultModel);
        banner.textContent = `✅ Đã tải ${list.length} model từ ${provider}`;
      } catch (err) {
        banner.textContent = `❌ Không tải được model: ${err?.message || err}`;
      }
    });

    state.shadow.querySelector('#btn-save-profile').addEventListener('click', () => {
      const prof = getActiveProfile();
      prof.name = state.shadow.querySelector('#api-name').value.trim();
      prof.provider = provSel.value;
      prof.model = modelCustom.value.trim() || modelSel.value || PROVIDER_CONFIG[prof.provider].defaultModel;
      prof.keys = keysInp.value.trim();
      GM_setValue('apiProfiles', state.apiProfiles);
      GM_setValue('activeApiId', state.activeApiId);
      renderAiProfileFields();
      showToast('Đã lưu hồ sơ AI!', 'ok');
    });

    state.shadow.querySelector('#btn-test-api').addEventListener('click', () => {
      state.shadow.querySelector('#btn-save-profile').click();
      testApi();
    });
  }

  // -------------------- SETTINGS & SHORTCUTS --------------------
  function setupSettingsControls() {
    const accent = state.shadow.querySelector('#inp-accent-color');
    const bg = state.shadow.querySelector('#inp-bg-color');
    const ans = state.shadow.querySelector('#inp-ans-color');
    const logo = state.shadow.querySelector('#inp-logo-url');
    const anti = state.shadow.querySelector('#chk-anticheat');

    accent.value = state.uiAccentColor;
    bg.value = state.uiBgColor;
    ans.value = state.answerColor;
    logo.value = state.logoUrl;
    anti.checked = state.antiCheatEnabled;

    accent.addEventListener('input', () => {
      state.uiAccentColor = accent.value;
      GM_setValue('uiAccentColor', accent.value);
      applyThemeVariables();
    });
    bg.addEventListener('input', () => {
      state.uiBgColor = bg.value;
      GM_setValue('uiBgColor', bg.value);
      applyThemeVariables();
    });
    ans.addEventListener('input', () => {
      state.answerColor = ans.value;
      GM_setValue('answerColor', ans.value);
      applyThemeVariables();
    });

    state.shadow.querySelector('#btn-apply-logo').addEventListener('click', () => {
      state.logoUrl = logo.value.trim() || DEFAULT_LOGO_URL;
      GM_setValue('logoUrl', state.logoUrl);
      loadLogoImage();
      showToast('Đã cập nhật logo!', 'ok');
    });

    anti.addEventListener('change', () => {
      state.antiCheatEnabled = anti.checked;
      GM_setValue('antiCheatEnabled', anti.checked);
      showToast('Tải lại trang để áp dụng Anti-Cheat mới', 'info');
    });

    const glass = state.shadow.querySelector('#inp-glass-alpha');
    const glassVal = state.shadow.querySelector('#glass-alpha-val');
    glass.value = String(Math.round(state.glassAlpha * 100));
    glassVal.textContent = glass.value + '%';
    glass.addEventListener('input', () => {
      const v = Math.min(90, Math.max(12, Number(glass.value) || 50));
      state.glassAlpha = v / 100;
      glassVal.textContent = v + '%';
      GM_setValue('glassAlpha', state.glassAlpha);
      applyThemeVariables();
    });

    const fillDelay = state.shadow.querySelector('#inp-autofill-delay');
    fillDelay.value = String(state.autoFillDelay);
    fillDelay.addEventListener('change', () => {
      const v = Math.min(5000, Math.max(0, Math.round(Number(fillDelay.value) || 0)));
      state.autoFillDelay = v;
      fillDelay.value = String(v);
      GM_setValue('autoFillDelay', v);
    });

    state.shadow.querySelector('#btn-exp-json').addEventListener('click', () => exportQuestions('json'));
    state.shadow.querySelector('#btn-exp-txt').addEventListener('click', () => exportQuestions('txt'));
    state.shadow.querySelector('#btn-exp-csv').addEventListener('click', () => exportQuestions('csv'));
    state.shadow.querySelector('#btn-backup-cfg').addEventListener('click', backupConfig);

    const fileInp = state.shadow.querySelector('#inp-restore-file');
    state.shadow.querySelector('#btn-restore-cfg').addEventListener('click', () => fileInp.click());
    fileInp.addEventListener('change', () => restoreConfig(fileInp.files?.[0]));
  }

  function toggleHiddenUi() {
    const panel = state.shadow?.querySelector('#panel');
    if (!panel) return;
    state.hidden = !state.hidden;
    panel.classList.toggle('hidden-ui', state.hidden);
  }

  function setupShortcuts() {
    const isMac = /mac/i.test(navigator.platform || '');
    let modDownAlone = false;
    const modKeyName = isMac ? 'Alt' : 'Control';

    win.addEventListener('keydown', (e) => {
      if (e.key === modKeyName && !e.shiftKey && !e.metaKey && (isMac ? !e.ctrlKey : !e.altKey)) {
        modDownAlone = true;
      } else {
        modDownAlone = false;
      }

      if (e.altKey && (e.key === 'a' || e.key === 'A' || e.code === 'KeyA')) {
        e.preventDefault();
        solveCurrentQuestionWithAi(true);
        return;
      }

      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

      if (/^[1-4]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const opts = getOptionElements();
        const idx = Number(e.key) - 1;
        if (opts[idx]) opts[idx].click();
      }
    });

    win.addEventListener('keyup', (e) => {
      if (e.key === modKeyName && modDownAlone) {
        toggleHiddenUi();
      }
      modDownAlone = false;
    });

    let touchStartTime = 0, touchStartPts = [];
    win.addEventListener('touchstart', (e) => {
      if (e.touches.length === 3) {
        touchStartTime = Date.now();
        touchStartPts = Array.from(e.touches).map((t) => ({ x: t.clientX, y: t.clientY }));
      }
    }, { passive: true });
    win.addEventListener('touchend', (e) => {
      if (touchStartTime && Date.now() - touchStartTime <= 500 && e.touches.length === 0) {
        const changed = Array.from(e.changedTouches);
        const ok = touchStartPts.every((p, i) => {
          const c = changed[i];
          return !c || (Math.abs(c.clientX - p.x) <= 25 && Math.abs(c.clientY - p.y) <= 25);
        });
        if (ok) toggleHiddenUi();
        touchStartTime = 0;
      }
    }, { passive: true });
  }

  // -------------------- GLASS: điểm sáng bám theo con trỏ --------------------
  function setupGlassEffects() {
    const panel = state.shadow?.querySelector('#panel');
    if (!panel) return;
    let raf = 0;
    let px = 0, py = 0;
    const apply = () => {
      raf = 0;
      panel.style.setProperty('--mx', px + 'px');
      panel.style.setProperty('--my', py + 'px');
    };
    panel.addEventListener('pointermove', (e) => {
      const r = panel.getBoundingClientRect();
      px = e.clientX - r.left;
      py = e.clientY - r.top;
      if (!raf) raf = requestAnimationFrame(apply);
    });
    panel.addEventListener('pointerleave', () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      panel.style.removeProperty('--mx');
      panel.style.removeProperty('--my');
    });
  }

  // -------------------- AUTO-FILL: TỰ CHỌN / ĐIỀN ĐÁP ÁN ĐÚNG --------------------
  // Đáp án còn hiệu lực của câu đang hiển thị (game/verified/AI/cache, đã trừ đáp án bị đánh dấu sai).
  function resolveCurrentAnswers(dom) {
    const qKey = getCurrentQuestionId();
    if (!qKey) return null;
    const q = state.questionsMap.get(qKey);
    let answers = q && q.answers && q.answers.length ? q.answers : null;
    if (!answers) {
      const cached = cacheLoadAnswer(dom.text, dom.options);
      if (cached && cached.length) answers = cached;
    }
    if (!answers) return null;
    const wrongSet = state.wrongAnswersMap.get(qKey) || new Set();
    const valid = answers.filter((a) => !wrongSet.has(normText(a)));
    return valid.length ? { key: qKey, type: (q && q.type) || dom.type, answers: valid } : null;
  }

  // Màn hình đã hiện kết quả đúng/sai thì không chọn nữa.
  function isFeedbackShown(dom) {
    return dom.optEls.some((el) => {
      const cls = String(el.className || '').toLowerCase();
      const attr = el.getAttribute('data-correct');
      return attr === 'true' || attr === 'false' || cls.includes('incorrect') || cls.includes('wrong');
    });
  }

  // Ghi giá trị vào input do React quản lý (setter gốc + phát sự kiện input/change).
  function setNativeInputValue(el, value) {
    const proto = el.tagName === 'TEXTAREA' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(el, value);
    else el.value = value;
    const Ev = win.Event || Event;
    el.dispatchEvent(new Ev('input', { bubbles: true }));
    el.dispatchEvent(new Ev('change', { bubbles: true }));
  }

  function cancelAutoFill() {
    clearTimeout(state.autoFillTimer);
    state.autoFillTimer = null;
    state.autoFillTimerKey = '';
  }

  function scheduleAutoFill() {
    if (!state.autoFillEnabled) return;
    const dom = extractQuestionFromDom();
    if (!dom.text) return;
    const cur = resolveCurrentAnswers(dom);
    if (!cur || cur.key === state.autoFillDoneKey) return;
    if (state.autoFillTimer && state.autoFillTimerKey === cur.key) return;

    cancelAutoFill();
    state.autoFillTimerKey = cur.key;
    state.autoFillTimer = setTimeout(() => {
      const key = state.autoFillTimerKey;
      state.autoFillTimer = null;
      state.autoFillTimerKey = '';
      runAutoFill(key);
    }, state.autoFillDelay);
  }

  function runAutoFill(expectedKey) {
    if (!state.autoFillEnabled) return;
    const dom = extractQuestionFromDom();
    if (!dom.text) return;
    const cur = resolveCurrentAnswers(dom);
    // Câu đã đổi hoặc đã xử lý trong lúc chờ: bỏ, lần quan sát DOM sau sẽ hẹn lại cho câu mới.
    if (!cur || cur.key !== expectedKey || cur.key === state.autoFillDoneKey) return;

    if (dom.optEls.length > 0) {
      if (isFeedbackShown(dom)) {
        state.autoFillDoneKey = cur.key;
        return;
      }
      const targets = [];
      cur.answers.forEach((ans) => {
        const el = findBestAnswerMatch(ans, dom.optEls);
        if (el && !targets.includes(el)) targets.push(el);
      });
      state.autoFillDoneKey = cur.key;
      if (targets.length === 0) {
        showToast('Tự điền: không khớp được đáp án với lựa chọn trên màn hình', 'warn');
        return;
      }
      const multi = /MSQ|MULTI/.test(String(cur.type || ''));
      const picks = multi ? targets : targets.slice(0, 1);
      picks.forEach((el, i) => {
        const go = () => {
          if (getCurrentQuestionId() === cur.key) el.click();
        };
        if (i === 0) go();
        else setTimeout(go, i * 160);
      });
      showToast(multi ? `Đã chọn ${picks.length} đáp án, bấm Gửi để nộp` : 'Đã tự chọn đáp án', 'ok');
      return;
    }

    const input = dom.blankInput;
    if (input) {
      state.autoFillDoneKey = cur.key;
      if (String(input.value || '').trim()) return;
      setNativeInputValue(input, cur.answers[0]);
      showToast('Đã điền đáp án vào ô trống, bấm Gửi để nộp', 'ok');
    }
  }

  function onQuestionChangedOrUpdated() {
    const dom = extractQuestionFromDom();
    if (!dom.text) return;

    const qKey = getCurrentQuestionId() || 'txt_' + normText(dom.text).slice(0, 60);
    if (qKey !== state.lastQuestionKey) {
      state.lastQuestionKey = qKey;
      state.autoFillDoneKey = '';
      clearAllAnswerMarks();
      const box = state.shadow?.querySelector('#explain-box');
      if (box) {
        box.style.display = 'none';
        box.textContent = '';
      }
    }

    checkWrongAndCaptureRevealedAnswer();
    highlightCorrectAnswers();
    scheduleAutoFill();

    if (state.aiEnabled) {
      const q = state.questionsMap.get(qKey);
      const hasAnswer = q && q.answers && q.answers.length > 0;
      if (!hasAnswer && !state.solvedLockKeys.has(qKey) && !cacheLoadAnswer(dom.text, dom.options)) {
        // Lô đang chờ/đang chạy/vừa được hẹn thì đứng ngoài; không có lô (hết câu cần gom, lô lỗi, tắt batch) thì giải lẻ.
        if (scheduleBatchSolve(400)) return;
        solveCurrentQuestionWithAi(false);
      }
    }
  }

  function setupDomObserver() {
    let debounceTimer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(onQuestionChangedOrUpdated, 260);
    });
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-correct'] });
  }

  function startQuizSolver() {
    injectPageStyles();
    buildUi();
    setupDomObserver();
    setTimeout(onQuestionChangedOrUpdated, 800);
    setTimeout(() => scheduleBatchSolve(0), 2500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startQuizSolver);
  } else {
    startQuizSolver();
  }
})();
