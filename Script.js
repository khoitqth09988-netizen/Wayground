// ==UserScript==
// @name         Wayground & Quizizz Helper
// @namespace    https://github.com/khoitqth09988-netizen/Wayground/edit/main/Script.js
// @version      1.2.7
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
  const SCRIPT_CREDIT = 'Project Edit by quangkhoi • v1.2.7';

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
      defaultModel: 'gemini-3.5-flash-lite',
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
    // 'on' = luôn bật (mặc định), 'off' = tắt, 'system' = theo cài đặt giảm chuyển động của hệ điều hành
    animMode: ['on', 'off', 'system'].includes(getStoredVal('animMode', ''))
      ? getStoredVal('animMode', '')
      : (getStoredBool('animEnabled', true) ? 'on' : 'off'),
    animEnabled: true, // tính lại từ animMode trong initDerivedState()
    autoSaveQuiz: getStoredBool('autoSaveQuiz', true),
    autoFillDelay: Math.min(5000, Math.max(0, Math.round(Number(getStoredVal('autoFillDelay', 800))) || 0)),
    glassAlpha: Math.min(0.9, Math.max(0.12, Number(getStoredVal('glassAlpha', 0.5)) || 0.5)),
    batchSize: Math.round(Math.min(40, Math.max(5, Number(getStoredVal('batchSize', 20)) || 20))),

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
    lastFeedbackShown: false,     // lần quan sát trước đã thấy màn hình kết quả đúng/sai

    paused: false,                // tạm dừng mọi tự động (không lưu qua lần tải sau)
    domVersion: 0,                // tăng khi DOM của trang đổi (không tính dấu của script)
    mapVersion: 0,                // tăng khi questionsMap nhận câu hỏi mới
    domMemo: null,
    singleBackoff: new Map(),     // qId -> mốc ms: không tự giải lẻ lại trước mốc này
    stats: { requests: 0 },
    batchProg: null,              // { sent, total } khi lô đang chạy
    batchLast: null,              // { solved, total } của lô gần nhất
    baseColorKey: '',             // câu mà baseColors thuộc về
    baseColors: [],               // màu từng lựa chọn lúc câu hỏi vừa hiện
    answersDirty: false,
    answersEnter: false,

    savedQuizzes: getStoredVal('savedQuizzes', {}), // id -> { id, title, url, savedAt, updatedAt, n, sig, questions[] }
    savedIndex: new Map(),        // savedKey(câu, lựa chọn) -> { a: đáp án, s: nguồn }
    quizId: '',                   // nhận diện bài hiện tại (dấu vân tay các câu hỏi trong payload)
    quizTitle: '',
    saveTimer: null,
    savedTimer: null,
    lastSave: null,
    ansView: 'current',
    savedDirty: false,
    savedEnter: false,
    statusLast: {},
    cacheTimer: null,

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
    // optRaw giữ nguyên vị trí (lựa chọn chỉ có ảnh -> chuỗi rỗng) để chỉ số đáp án không bị lệch
    const optRaw = Array.isArray(rawOpts)
      ? rawOpts.map((o) => stripHtml(o?.text || o?.label || o?.value || (typeof o === 'string' ? o : '')))
      : [];
    const options = optRaw.filter(Boolean);
    const hasImageOpts = optRaw.length > options.length;

    const answers = [];
    const rawAns = struct.answer ?? q.answer ?? q.correctAnswer ?? q.correctAnswers;
    if (rawAns !== undefined && rawAns !== null && rawAns !== -1) {
      if (Array.isArray(rawAns)) {
        rawAns.forEach((a) => {
          if (typeof a === 'number' && optRaw[a]) answers.push(optRaw[a]);
          else if (typeof a === 'string') answers.push(stripHtml(a));
          else if (a && typeof a === 'object' && a.text) answers.push(stripHtml(a.text));
        });
      } else if (typeof rawAns === 'number' && optRaw[rawAns]) {
        answers.push(optRaw[rawAns]);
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
      hasImageOpts: options.length ? hasImageOpts : existing?.hasImageOpts || false,
      answers: answers.length ? answers : existing?.answers || [],
      source: answers.length ? 'game' : existing?.source || 'none',
      imageUrl: imageUrl || existing?.imageUrl || '',
    };
    entry.norm = normText(entry.text);
    entry.quizId = existing?.quizId || state.quizId || '';

    if (entry.answers.length > 0) {
      state.solvedLockKeys.add(entry.id);
      if (entry.text) state.solvedLockKeys.add('txt_' + normText(entry.text).slice(0, 60));
    }

    state.questionsMap.set(key, entry);
    state.mapVersion++;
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
        const qlist = Array.isArray(obj.questions) ? obj.questions : Object.values(obj.questions);
        noteQuizContext(obj, qlist);
        qlist.forEach((q) => ingestQuestionObj(q));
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
                    scheduleSaveQuiz(3000);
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
                  scheduleSaveQuiz(3000);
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
      .qk-badge[data-src="ai"],
      .qk-badge[data-src="ai-batch"],
      .qk-badge[data-src="cache"] {
        width: auto !important;
        min-width: 24px !important;
        padding: 0 7px !important;
        font-size: 10.5px !important;
        letter-spacing: 0.3px !important;
        background: #f59e0b !important;
        color: #1f1300 !important;
      }
      .qk-badge[data-src="verified"] {
        box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.9), 0 2px 10px rgba(0, 0, 0, 0.35) !important;
      }
      @keyframes qkPop {
        0% { transform: scale(0) rotate(-40deg); opacity: 0; }
        100% { transform: scale(1) rotate(0); opacity: 1; }
      }
      @keyframes qkGlow {
        0% { box-shadow: 0 0 0 0 var(--qk-ans-color, #22c55e); }
        100% { box-shadow: 0 0 0 14px transparent; }
      }
      @keyframes qkTap {
        0% { box-shadow: 0 0 0 0 rgba(255, 255, 255, 0.85); }
        100% { box-shadow: 0 0 0 16px rgba(255, 255, 255, 0); }
      }
      .qk-badge { animation: qkPop 0.42s cubic-bezier(0.34, 1.56, 0.64, 1) both; }
      .qk-correct-ans { animation: qkGlow 1.1s ease-out 1; }
      .qk-tap { animation: qkTap 0.6s ease-out 1; }
      html.qk-no-anim .qk-badge,
      html.qk-no-anim .qk-correct-ans,
      html.qk-no-anim .qk-tap { animation: none !important; }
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

  // Trích xuất câu hỏi từ DOM có nhớ tạm: chỉ tính lại khi DOM trang đổi, câu hỏi mới về, hoặc quá 200 ms.
  function extractQuestionFromDom() {
    const now = Date.now();
    const m = state.domMemo;
    if (m && m.dv === state.domVersion && m.mv === state.mapVersion && now - m.t < 200) return m.dom;
    const dom = extractQuestionFromDomRaw();
    state.domMemo = { dv: state.domVersion, mv: state.mapVersion, t: now, dom };
    return dom;
  }

  function extractQuestionFromDomRaw() {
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
    if (dom._qid !== undefined) return dom._qid;
    const normDom = normText(dom.text);
    let id = '';
    if (normDom) {
      id = 'txt_' + normDom.slice(0, 60);
      for (const [qid, q] of state.questionsMap.entries()) {
        const nq = q.norm || normText(q.text);
        if (nq && (nq === normDom || normDom.includes(nq) || nq.includes(normDom))) {
          id = qid;
          break;
        }
      }
    }
    dom._qid = id;
    return id;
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
      el.removeAttribute('data-qk-src');
    });
    document.querySelectorAll('.qk-badge').forEach((b) => b.remove());
  }

  function markOptionAsWrong(qKey, wrongText) {
    if (!qKey || !wrongText) return;
    if (!state.wrongAnswersMap.has(qKey)) state.wrongAnswersMap.set(qKey, new Set());
    state.wrongAnswersMap.get(qKey).add(normText(wrongText));

    const dom = extractQuestionFromDom();
    const q = state.questionsMap.get(qKey);
    if (q && Array.isArray(q.answers)) {
      q.answers = q.answers.filter((a) => normText(a) !== normText(wrongText));
    }
    // Đáp án đã bị trang báo sai thì không được nằm lại trong cache cho lần sau
    cacheRemoveAnswer((q && q.text) || dom.text, q && q.options && q.options.length ? q.options : dom.options, wrongText);
    savedRemoveAnswer((q && q.text) || dom.text, q && q.options && q.options.length ? q.options : dom.options, wrongText);

    getOptionElements().forEach((el) => {
      if (normText(extractTextWithLatex(el)) === normText(wrongText)) {
        el.classList.remove('qk-correct-ans');
        el.removeAttribute('data-qk-marked');
        el.removeAttribute('data-qk-src');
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
      cacheSaveAnswer(q.text, q.options, verifiedList, 'verified');
    }
    clearAllAnswerMarks();
    highlightCorrectAnswers();
    renderAnswersMenu();
    scheduleSaveQuiz();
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

  function colorSig(el) {
    try {
      const cs = win.getComputedStyle(el);
      return cs.backgroundColor + '|' + cs.borderTopColor;
    } catch {
      return '';
    }
  }

  function captureColorBaseline(dom, qKey) {
    state.baseColorKey = qKey;
    state.baseColors = dom.optEls.map(colorSig);
  }

  function checkWrongAndCaptureRevealedAnswer() {
    const dom = extractQuestionFromDom();
    if (!dom.text || dom.optEls.length === 0) return;
    const qKey = getCurrentQuestionId();
    if (!qKey) return;

    // Tín hiệu theo màu chỉ được tính khi màu của lựa chọn ĐỔI so với lúc câu hỏi vừa hiện,
    // nếu không các thẻ vốn được tô sẵn đỏ/xanh sẽ bị hiểu nhầm là đúng/sai.
    const baseOk = state.baseColorKey === qKey && state.baseColors.length === dom.optEls.length;

    const wrongFound = [];
    const greenFound = [];

    dom.optEls.forEach((el, idx) => {
      const cls = String(el.className || '').toLowerCase();
      const attrCorrect = el.getAttribute('data-correct');
      const txt = extractTextWithLatex(el);
      if (!txt) return;
      const changed = baseOk && state.baseColors[idx] !== colorSig(el);

      if (attrCorrect === 'false' || cls.includes('incorrect') || cls.includes('wrong') || (changed && isElementColorLike(el, 'red'))) {
        wrongFound.push(txt);
      } else if (attrCorrect === 'true' || (cls.includes('correct') && !cls.includes('incorrect') && !cls.includes('qk-correct')) || (changed && isElementColorLike(el, 'green'))) {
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
  function markSingleOptionElement(el, src = 'game') {
    if (!el) return;
    el.classList.add('qk-correct-ans');
    el.setAttribute('data-qk-marked', '1');
    el.setAttribute('data-qk-src', src);
    let badge = el.querySelector('.qk-badge');
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'qk-badge';
      el.appendChild(badge);
    }
    badge.setAttribute('data-src', src);
    badge.textContent = isReliableSource(src) ? '✓' : 'AI';
  }

  // Chỉ chạm vào DOM khi tập dấu thực sự thay đổi, tránh vòng lặp MutationObserver tự kích hoạt.
  function syncMarks(targets) {
    const wanted = new Map(targets.map((t) => [t.el, t.src]));
    const current = Array.from(document.querySelectorAll('.qk-correct-ans'));
    let same = current.length === wanted.size;
    if (same) {
      for (const el of current) {
        if (wanted.get(el) !== el.getAttribute('data-qk-src') || !el.querySelector('.qk-badge')) {
          same = false;
          break;
        }
      }
    }
    if (same) return false;
    clearAllAnswerMarks();
    targets.forEach((t) => markSingleOptionElement(t.el, t.src));
    return true;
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
      updateStatusCard();
      return;
    }

    const dom = extractQuestionFromDom();
    if (!dom.text) {
      updateGhostBar(null);
      updateStatusCard();
      return;
    }

    const qKey = getCurrentQuestionId();
    let q = qKey ? state.questionsMap.get(qKey) : null;

    if ((!q || !q.answers || q.answers.length === 0) && dom.text) {
      const entry = cacheEntry(dom.text, dom.options);
      if (entry) {
        if (q) {
          q.answers = entry.a;
          q.source = cacheSourceOf(entry);
        } else {
          q = {
            id: qKey || 'txt_' + normText(dom.text).slice(0, 60),
            text: dom.text,
            norm: normText(dom.text),
            type: dom.type,
            options: dom.options,
            answers: entry.a,
            source: cacheSourceOf(entry),
            imageUrl: dom.imageUrl,
          };
          state.questionsMap.set(q.id, q);
        }
        state.solvedLockKeys.add(q.id);
      }
    }

    if (!q || !q.answers || q.answers.length === 0) {
      syncMarks([]);
      updateGhostBar(null);
      updateStatusCard();
      return;
    }

    const wrongSet = state.wrongAnswersMap.get(q.id) || new Set();
    const validAnswers = q.answers.filter((a) => !wrongSet.has(normText(a)));
    if (validAnswers.length === 0) {
      syncMarks([]);
      updateGhostBar(null);
      updateStatusCard();
      return;
    }

    const src = q.source || 'cache';
    const targets = [];
    validAnswers.forEach((ans) => {
      const el = findBestAnswerMatch(ans, dom.optEls);
      if (el && !targets.some((t) => t.el === el)) targets.push({ el, src });
    });
    if (syncMarks(targets)) pingPanel();

    updateGhostBar(validAnswers.join(' | '), src);
    updateStatusCard();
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

  const CACHE_MAX = 500;

  // Giá trị cache: { a: [đáp án], s: 'ai' | 'verified', t: thời điểm }. Dạng mảng cũ vẫn đọc được (nguồn 'cache').
  function cacheOwnEntry(qText, options) {
    const v = state.aiCache[makeCacheKey(qText, options)];
    if (!v) return null;
    if (Array.isArray(v)) return v.length ? { a: v, s: 'cache' } : null;
    if (Array.isArray(v.a) && v.a.length) return v;
    return null;
  }

  // Tra đáp án đã biết: cache AI trước, rồi tới thư viện bài đã lưu (khớp theo nội dung, không phụ thuộc thứ tự lựa chọn)
  function cacheEntry(qText, options) {
    return cacheOwnEntry(qText, options) || state.savedIndex.get(savedKey(qText, options)) || null;
  }

  function cacheSourceOf(entry) {
    return entry && (entry.s === 'verified' || entry.s === 'ai' || entry.s === 'game') ? entry.s : 'cache';
  }

  function cacheLoadAnswer(qText, options) {
    const e = cacheEntry(qText, options);
    return e ? e.a : null;
  }

  // Ghi xuống GM storage trễ 600 ms để một lô nhiều câu chỉ tốn một lần ghi
  function cachePersistSoon() {
    clearTimeout(state.cacheTimer);
    state.cacheTimer = setTimeout(() => {
      try {
        GM_setValue('aiGlobalCache', state.aiCache);
      } catch {}
    }, 600);
    updateCacheCount();
  }

  function cacheSaveAnswer(qText, options, answers, source = 'ai') {
    if (!qText || !Array.isArray(answers) || answers.length === 0) return;
    const k = makeCacheKey(qText, options);
    const old = cacheOwnEntry(qText, options);
    if (old && old.s === 'verified' && source !== 'verified') return; // đáp án đã xác minh không bị AI ghi đè
    delete state.aiCache[k]; // đưa xuống cuối thứ tự chèn để việc dọn cache xóa đúng câu cũ nhất
    state.aiCache[k] = { a: answers, s: source === 'verified' ? 'verified' : 'ai', t: Date.now() };
    const keys = Object.keys(state.aiCache);
    for (let i = 0; i < keys.length - CACHE_MAX; i++) delete state.aiCache[keys[i]];
    cachePersistSoon();
  }

  function cacheRemoveAnswer(qText, options, wrongText) {
    if (!qText) return;
    const k = makeCacheKey(qText, options);
    const e = cacheOwnEntry(qText, options);
    if (!e) return;
    const left = e.a.filter((a) => normText(a) !== normText(wrongText));
    if (left.length === e.a.length) return;
    if (left.length) state.aiCache[k] = { a: left, s: e.s, t: Date.now() };
    else delete state.aiCache[k];
    cachePersistSoon();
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
          state.stats.requests++;
          updateStatusCard();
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
      const t = clean.replace(/^đáp án\s*[:\-]\s*/i, '').trim();
      return t ? [t] : [];
    }

    const body = clean.replace(/^(?:đáp án|answer)\s*(?:là|is)?\s*[:\-]?\s*/i, '').trim();
    const byLetter = (ch) => options[BATCH_LETTERS.indexOf(ch.toUpperCase())];

    // 1) chỉ một chữ cái, hoặc chữ cái in hoa đứng đầu kèm dấu phân cách ("B", "B.", "B) Paris")
    let m = body.match(/^\(?([A-Fa-f])\)?\.?$/) || body.match(/^\(?([A-F])\)?\s*[.):,\-–]\s*/);
    if (m && byLetter(m[1])) return [byLetter(m[1])];

    // 2) khớp nội dung lựa chọn: khớp hẳn trước, rồi lựa chọn dài nhất nằm trong câu trả lời
    const nr = normText(body);
    const exact = options.find((o) => normText(o) === nr);
    if (exact) return [exact];
    const contain = [...options]
      .sort((a, b) => b.length - a.length)
      .find((o) => {
        const no = normText(o);
        return no && nr.includes(no);
      });
    if (contain) return [contain];

    // 3) chữ cái đi sau cụm báo đáp án ("Answer is B", "đáp án là C"); chữ cái phải in hoa và đứng riêng,
    //    nên mạo từ "A" mở đầu một câu văn không bị hiểu nhầm là đáp án A
    m = body.match(/(?:[Aa]nswer|đáp án|[Ll]à|[Ii]s|[Cc]họn|[Cc]hoose|[Oo]ption)\s*(?:is|là)?\s*[:\-]?\s*\(?([A-F])\)?(?![\p{L}\p{N}])/u);
    if (m && byLetter(m[1])) return [byLetter(m[1])];

    return [];
  }

  // -------------------- BATCH SOLVE (1 REQUEST / LÔ) --------------------
  const BATCH_LETTERS = 'ABCDEF';

  // Gom các câu trong questionsMap chưa có đáp án.
  // Câu có ảnh (khi Vision bật) để đường giải lẻ xử lý.
  function collectBatchCandidates(force = false) {
    const out = [];
    for (const q of state.questionsMap.values()) {
      if (!q.text) continue;
      if (q.answers && q.answers.length) continue;
      if (!isBatchSolvable(q)) continue;
      if (q.imageUrl && state.visionEnabled) continue; // để đường giải lẻ xử lý bằng Vision
      if (!force && (state.solvedLockKeys.has(q.id) || state.batchSentKeys.has(q.id))) continue;
      const entry = cacheEntry(q.text, q.options);
      if (entry) {
        q.answers = entry.a;
        q.source = cacheSourceOf(entry);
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
    if (!force && (state.paused || !(state.batchEnabled && state.aiEnabled))) return;
    if (!hasAnyApiKey()) {
      if (force) showToast('Chưa có API Key, mở tab AI để nhập', 'warn');
      return;
    }
    if (force) state.batchBackoffUntil = 0;

    const cands = collectBatchCandidates(force);
    if (cands.length === 0) {
      if (force) showToast('Không còn câu nào cần giải', 'info');
      highlightCorrectAnswers();
      renderAnswersMenu();
      return;
    }

    state.batchRunning = true;
    state.batchProg = { sent: 0, total: cands.length };
    updateStatusCard();
    let solved = 0;
    try {
      showToast(`AI đang giải trước ${cands.length} câu...`, 'info');
      for (let i = 0; i < cands.length; i += state.batchSize) {
        if (state.paused && !force) break;
        const chunk = cands.slice(i, i + state.batchSize);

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
          cacheSaveAnswer(q.text, q.options, answers, 'ai');
          solved++;
        });
        state.batchProg.sent += chunk.length;
        updateStatusCard();
      }
    } finally {
      state.batchRunning = false;
      state.batchLast = { solved, total: cands.length };
      state.batchProg = null;
    }

    highlightCorrectAnswers();
    renderAnswersMenu();
    updateStatusCard();
    showToast(`Đã giải trước ${solved}/${cands.length} câu`, solved ? 'ok' : 'warn');
    scheduleSaveQuiz(1200);

    // Có payload mới đến trong lúc đang chạy thì gom tiếp; còn lại để câu hiện tại được giải lẻ nếu thiếu.
    scheduleBatchSolve(800);
    setTimeout(onQuestionChangedOrUpdated, 300);
  }

  // Trả về true nếu lô đang chờ/đang chạy/vừa được hẹn (đường giải lẻ nên đứng ngoài).
  // reset = true: dời giờ chạy (dùng khi payload mới về, để gom nhiều payload thành một lượt).
  function scheduleBatchSolve(delay = 1500, reset = false) {
    if (!state.batchEnabled || !state.aiEnabled || state.paused) return false;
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

    if (force) {
      if (existing && existing.answers && existing.answers.length && isReliableSource(existing.source)) {
        showToast('Câu này đã có đáp án từ game, không cần hỏi AI', 'info');
        return;
      }
      if (!hasAnyApiKey()) {
        showToast('Chưa có API Key, mở tab AI để nhập', 'warn');
        return;
      }
    } else {
      if (state.paused) return;
      if (state.solvedLockKeys.has(qKey)) return;
      if (existing && existing.answers && existing.answers.length > 0) return;
      const cached = cacheLoadAnswer(dom.text, dom.options);
      if (cached && cached.length > 0) {
        highlightCorrectAnswers();
        return;
      }
      if ((state.singleBackoff.get(qKey) || 0) > Date.now()) return;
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
          norm: normText(dom.text),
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
        cacheSaveAnswer(dom.text, dom.options, parsed, 'ai');
        highlightCorrectAnswers();
        renderAnswersMenu();
        showToast('AI đã giải xong câu hỏi hiện tại', 'ok');
        scheduleAutoFill();
        scheduleSaveQuiz();
      } else {
        state.singleBackoff.set(qKey, Date.now() + 60000);
        showToast('AI trả lời không khớp lựa chọn nào, thử lại sau hoặc bấm Alt+A', 'warn');
      }
    } catch (err) {
      state.singleBackoff.set(qKey, Date.now() + 60000);
      showToast('AI giải thất bại: ' + (err?.message || err), 'err');
    } finally {
      state.inFlightAiKeys.delete(qKey);
      updateStatusCard();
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
    state.shadow?.querySelector('#panel')?.classList.toggle('working', status === 'working');
    const dot = state.shadow?.querySelector('#main-ai-indicator');
    if (dot) {
      dot.className = 'ai-dot ai-dot-' + status;
      dot.title = state.aiStatusMsg;
    }
    const dot2 = state.shadow?.querySelector('#st-dot');
    if (dot2) {
      dot2.className = 'ai-dot ai-dot-' + status;
      dot2.title = state.aiStatusMsg;
    }
    const banner = state.shadow?.querySelector('#api-status-banner');
    if (banner && msg) banner.textContent = msg;
  }

  // -------------------- NOTIFICATIONS & GHOST BAR --------------------
  function showToast(msg, type = 'info') {
    if (!state.notificationsEnabled || !state.toastWrap) return;
    const wrap = state.toastWrap;
    const live = wrap.querySelectorAll('.toast:not(.leaving)');
    if (live.length >= 4) {
      const old = live[0];
      old.classList.add('leaving');
      setTimeout(() => old.remove(), 280);
    }
    const item = document.createElement('div');
    item.className = 'toast toast-' + type;
    item.textContent = msg;
    wrap.appendChild(item);
    setTimeout(() => {
      item.classList.add('leaving');
      setTimeout(() => item.remove(), 280);
    }, 2600);
  }

  function updateGhostBar(answerStr, src) {
    const bar = state.ghostBar;
    if (!bar) return;
    if (!state.ghostModeEnabled || !answerStr) {
      bar.classList.remove('show');
      return;
    }
    const text = (isReliableSource(src) ? '✓ ' : 'AI · ') + answerStr;
    const changed = bar.textContent !== text;
    bar.textContent = text;
    bar.classList.add('show');
    if (changed && state.animEnabled) {
      bar.classList.remove('pulse');
      void bar.offsetWidth;
      bar.classList.add('pulse');
    }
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
      _app: 'wayground-helper',
      _version: '1.2.7',
      logoUrl: state.logoUrl,
      answerColor: state.answerColor,
      uiAccentColor: state.uiAccentColor,
      uiBgColor: state.uiBgColor,
      glassAlpha: state.glassAlpha,
      apiProfiles: state.apiProfiles,
      activeApiId: state.activeApiId,
      autoFallbackApi: state.autoFallbackApi,
      visionEnabled: state.visionEnabled,
      notificationsEnabled: state.notificationsEnabled,
      ansEnabled: state.ansEnabled,
      aiEnabled: state.aiEnabled,
      batchEnabled: state.batchEnabled,
      autoFillEnabled: state.autoFillEnabled,
      autoFillDelay: state.autoFillDelay,
      batchSize: state.batchSize,
      ghostModeEnabled: state.ghostModeEnabled,
      antiCheatEnabled: state.antiCheatEnabled,
      animMode: state.animMode,
      autoSaveQuiz: state.autoSaveQuiz,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'wayground_helper_config.json';
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Đã sao lưu. File có chứa API Key, đừng chia sẻ cho người khác', 'warn');
  }

  function restoreConfig(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const cfg = JSON.parse(String(reader.result || '{}'));
        if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error('bad config');
        const setVal = (key, val) => {
          state[key] = val;
          GM_setValue(key, val);
        };
        const isColor = (v) => typeof v === 'string' && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v);

        if (typeof cfg.logoUrl === 'string' && cfg.logoUrl) setVal('logoUrl', cfg.logoUrl);
        ['answerColor', 'uiAccentColor', 'uiBgColor'].forEach((k) => {
          if (isColor(cfg[k])) setVal(k, cfg[k]);
        });
        [
          'autoFallbackApi', 'visionEnabled', 'notificationsEnabled', 'ansEnabled', 'aiEnabled',
          'batchEnabled', 'autoFillEnabled', 'ghostModeEnabled', 'antiCheatEnabled', 'autoSaveQuiz',
        ].forEach((k) => {
          if (typeof cfg[k] === 'boolean') setVal(k, cfg[k]);
        });
        if (['on', 'off', 'system'].includes(cfg.animMode)) setVal('animMode', cfg.animMode);
        else if (typeof cfg.animEnabled === 'boolean') setVal('animMode', cfg.animEnabled ? 'on' : 'off');
        if (cfg.glassAlpha !== undefined) setVal('glassAlpha', clampNum(cfg.glassAlpha, 0.12, 0.9, state.glassAlpha));
        if (cfg.autoFillDelay !== undefined) setVal('autoFillDelay', Math.round(clampNum(cfg.autoFillDelay, 0, 5000, state.autoFillDelay)));
        if (cfg.batchSize !== undefined) setVal('batchSize', Math.round(clampNum(cfg.batchSize, 5, 40, state.batchSize)));

        if (Array.isArray(cfg.apiProfiles) && cfg.apiProfiles.length) {
          const profiles = cfg.apiProfiles
            .filter((p) => p && typeof p === 'object')
            .map((p) => {
              const provider = PROVIDER_CONFIG[p.provider] ? p.provider : 'groq';
              return {
                id: String(p.id || 'prof_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
                name: String(p.name || ''),
                provider,
                model: String(p.model || PROVIDER_CONFIG[provider].defaultModel),
                keys: String(p.keys || ''),
              };
            });
          if (profiles.length) {
            setVal('apiProfiles', profiles);
            const wanted = String(cfg.activeApiId || '');
            setVal('activeApiId', profiles.some((p) => p.id === wanted) ? wanted : profiles[0].id);
          }
        }

        applyThemeVariables();
        loadLogoImage();
        renderAiProfileFields();
        syncControlsFromState();
        updateStatusCard();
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

        /* ===== thẻ trạng thái, nhóm cài đặt, cảm ứng ===== */
        .status-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .status-api {
          display: flex;
          align-items: center;
          gap: 7px;
          font-size: 12px;
          font-weight: 600;
          min-width: 0;
        }
        .status-api span:last-child {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .stat-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 6px;
        }
        .stat {
          background: rgba(0, 0, 0, 0.20);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 12px;
          padding: 6px 8px;
          min-width: 0;
        }
        .stat-label {
          font-size: 10px;
          color: var(--text-dim);
        }
        .stat-val {
          font-size: 12.5px;
          font-weight: 700;
          margin-top: 2px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .status-note {
          font-size: 11px;
          color: rgba(255, 255, 255, 0.80);
          line-height: 1.4;
          word-break: break-word;
        }
        .status-note:empty { display: none; }
        .src-reliable { color: #86efac; }
        .src-ai { color: #fcd34d; }
        .src-none { color: var(--text-dim); }
        .src-tag {
          display: inline-block;
          font-size: 10px;
          font-weight: 700;
          margin-left: 4px;
        }

        .row-inline {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 11.5px;
          color: rgba(255, 255, 255, 0.80);
          padding-left: 2px;
        }
        .row-inline input[type="number"] { width: 84px; }
        .row-toggle.dim, .row-inline.dim { opacity: 0.45; }
        .row-toggle.dim .slider { cursor: not-allowed; }

        .adv > summary {
          list-style: none;
          cursor: pointer;
        }
        .adv > summary::-webkit-details-marker { display: none; }
        .adv > summary::after {
          content: '▾';
          transition: transform 0.25s var(--ease-liquid);
        }
        .adv[open] > summary::after { transform: rotate(180deg); }
        .adv-body {
          display: flex;
          flex-direction: column;
          gap: 8px;
          margin-top: 8px;
        }

        .hint {
          font-size: 10.5px;
          color: var(--text-dim);
          line-height: 1.55;
        }
        .hint b { color: #fff; }

        @media (pointer: coarse) {
          .icon-btn { width: 34px; height: 34px; font-size: 14px; }
          .btn { min-height: 38px; font-size: 13px; }
          .btn-sm { min-height: 34px; }
          .tab-btn { padding: 10px 4px; font-size: 12px; }
          .row-toggle { padding: 5px 0; font-size: 13px; }
          input[type="text"], input[type="number"], select, textarea { font-size: 14px; padding: 8px 10px; }
        }

        /* ===== Hiệu ứng chuyển động ===== */
        :host {
          --ease-spring: cubic-bezier(0.34, 1.45, 0.64, 1);
          --ease-soft: cubic-bezier(0.3, 1.2, 0.55, 1);
        }

        @keyframes orbIn {
          from { opacity: 0; transform: scale(0.4) rotate(-14deg); }
          to { opacity: 1; transform: scale(1) rotate(0); }
        }
        @keyframes breathe {
          0%, 100% { opacity: 0.6; }
          50% { opacity: 1; }
        }
        @keyframes logoBreath {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.05); }
        }
        @keyframes rimFlow {
          from { background-position: 0% 50%; }
          to { background-position: 150% 50%; }
        }
        @keyframes dotPulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.5); opacity: 0.55; }
        }
        @keyframes cardIn {
          from { opacity: 0; transform: translateY(10px) scale(0.98); }
          to { opacity: 1; transform: none; }
        }
        @keyframes fadeOut {
          from { opacity: 1; }
          to { opacity: 0; }
        }
        @keyframes toastIn {
          from { opacity: 0; transform: translateX(30px) scale(0.94); }
          to { opacity: 1; transform: none; }
        }
        @keyframes toastOut {
          from { opacity: 1; transform: none; }
          to { opacity: 0; transform: translateX(30px) scale(0.94); }
        }
        @keyframes bump {
          0% { transform: scale(1); }
          40% { transform: scale(1.18); }
          100% { transform: scale(1); }
        }
        @keyframes ghostBump {
          0% { transform: translateX(-50%) scale(1); }
          40% { transform: translateX(-50%) scale(1.07); }
          100% { transform: translateX(-50%) scale(1); }
        }
        @keyframes shimmer {
          from { background-position: 200% 0; }
          to { background-position: -200% 0; }
        }
        @keyframes ripple {
          to { transform: scale(1); opacity: 0; }
        }
        @keyframes itemIn {
          from { opacity: 0; transform: translateX(-12px); }
          to { opacity: 1; transform: none; }
        }
        @keyframes ping {
          0% {
            box-shadow:
              0 24px 48px -12px rgba(0, 0, 0, 0.45),
              inset 0 1px 0 var(--glass-hi),
              0 0 0 0 var(--ui-accent);
          }
          100% {
            box-shadow:
              0 24px 48px -12px rgba(0, 0, 0, 0.45),
              inset 0 1px 0 var(--glass-hi),
              0 0 0 22px rgba(255, 255, 255, 0);
          }
        }

        /* panel */
        .panel.intro { animation: orbIn 0.65s var(--ease-spring) backwards; }
        .panel {
          transition:
            width 0.5s var(--ease-soft),
            border-radius 0.5s var(--ease-liquid),
            opacity 0.25s ease,
            transform 0.45s var(--ease-spring),
            box-shadow 0.3s ease;
        }
        .panel:not(.expanded):not(.dragging):hover { transform: scale(1.07); }
        .panel.hidden-ui { transform: scale(0.85); }
        .panel.dragging {
          transform: scale(1.03);
          box-shadow:
            0 34px 64px -10px rgba(0, 0, 0, 0.55),
            0 6px 18px rgba(0, 0, 0, 0.25),
            inset 0 1px 0 var(--glass-hi),
            inset 0 0 28px rgba(255, 255, 255, 0.08);
          transition: transform 0.2s ease, box-shadow 0.2s ease, opacity 0.25s ease;
        }
        .panel.ping { animation: ping 1s ease-out 1; }

        /* orb thu gọn "thở" nhẹ */
        .panel:not(.expanded)::before { animation: breathe 3.6s ease-in-out infinite; }
        .panel:not(.expanded) .logo-wrap { animation: logoBreath 3.6s ease-in-out infinite; }

        /* AI đang chạy: ánh sáng chạy quanh viền */
        .panel.working::after {
          background: linear-gradient(120deg,
            rgba(255, 255, 255, 0.18), var(--ui-accent), rgba(255, 255, 255, 0.95), var(--ui-accent), rgba(255, 255, 255, 0.18));
          background-size: 300% 300%;
          animation: rimFlow 1.8s linear infinite;
        }
        .ai-dot-working { animation: dotPulse 1s ease-in-out infinite; }

        /* nội dung vào lần lượt khi mở panel / đổi tab */
        .panel.expanded .header-meta,
        .panel.expanded .header-actions { animation: cardIn 0.4s var(--ease-liquid) 0.05s both; }
        .panel.expanded .tabs { animation: cardIn 0.4s var(--ease-liquid) 0.1s both; }
        .tab-pane.active > * { animation: cardIn 0.45s var(--ease-liquid) both; }
        .tab-pane.active > *:nth-child(2) { animation-delay: 0.04s; }
        .tab-pane.active > *:nth-child(3) { animation-delay: 0.08s; }
        .tab-pane.active > *:nth-child(4) { animation-delay: 0.12s; }
        .tab-pane.active > *:nth-child(5) { animation-delay: 0.16s; }
        .tab-pane.active > *:nth-child(6) { animation-delay: 0.20s; }
        .tab-pane.active > *:nth-child(7) { animation-delay: 0.24s; }
        .tab-pane.active > *:nth-child(8) { animation-delay: 0.28s; }
        #explain-box { animation: cardIn 0.3s var(--ease-liquid) both; }

        /* thu gọn: nội dung mờ dần trước khi co */
        .panel.closing .header-meta,
        .panel.closing .header-actions,
        .panel.closing .tabs,
        .panel.closing .tab-body { animation: fadeOut 0.16s ease forwards; }

        /* thanh trượt tab */
        .tab-btn { position: relative; z-index: 1; overflow: hidden; }
        .tab-indicator {
          position: absolute;
          top: 3px;
          bottom: 3px;
          left: 0;
          width: 0;
          border-radius: 11px;
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.34), rgba(255, 255, 255, 0) 58%), var(--ui-accent);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.55), 0 4px 12px var(--ui-accent-soft);
          transition: transform 0.5s var(--ease-spring), width 0.5s var(--ease-spring);
          pointer-events: none;
          z-index: 0;
        }
        .tabs.has-indicator .tab-btn.active { background: transparent; box-shadow: none; }

        /* nút: gợn sóng khi bấm, xoay nút đóng */
        .btn, .icon-btn { position: relative; overflow: hidden; }
        .ripple {
          position: absolute;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.45);
          transform: scale(0);
          opacity: 1;
          animation: ripple 0.6s ease-out forwards;
          pointer-events: none;
        }
        #btn-close:hover { transform: rotate(90deg) scale(1.1); }

        /* công tắc: viên bi giãn ra khi nhấn giữ */
        .slider::before { transition: transform 0.45s var(--ease-spring), width 0.2s ease; }
        .switch:active .slider::before { width: 24px; }
        .switch:active input:checked + .slider::before { transform: translateX(12px); }
        .row-toggle, .row-inline { transition: opacity 0.3s ease; }

        /* số liệu trạng thái nảy khi đổi, thanh tiến độ lô */
        .stat-val { transform-origin: left center; }
        .stat-val.bump { animation: bump 0.45s ease; }
        .progress {
          height: 6px;
          border-radius: 999px;
          background: rgba(0, 0, 0, 0.25);
          overflow: hidden;
          opacity: 0;
          max-height: 0;
          transition: opacity 0.3s ease, max-height 0.3s ease;
        }
        .progress.on { opacity: 1; max-height: 6px; }
        .progress > span {
          display: block;
          height: 100%;
          width: 0%;
          border-radius: inherit;
          background: linear-gradient(90deg, var(--ui-accent), rgba(255, 255, 255, 0.85), var(--ui-accent));
          background-size: 200% 100%;
          animation: shimmer 1.4s linear infinite;
          transition: width 0.55s var(--ease-liquid);
        }

        /* danh sách đáp án vào lần lượt */
        #ans-list.enter .ans-item {
          animation: itemIn 0.38s var(--ease-liquid) both;
          animation-delay: calc(var(--i, 0) * 22ms);
        }
        .ans-pill { transition: transform 0.2s var(--ease-spring), filter 0.2s; }
        .ans-pill:hover { transform: translateY(-1px) scale(1.05); filter: brightness(1.12); }
        .ans-pill:active { transform: scale(0.95); }

        /* mục Nâng cao */
        .adv-body { overflow: hidden; }

        /* ghost bar: trượt lên, nhịp khi đổi nội dung */
        .ghost-bar {
          display: block;
          opacity: 0;
          transform: translateX(-50%) translateY(16px) scale(0.94);
          transition: opacity 0.3s ease, transform 0.5s var(--ease-spring);
        }
        .ghost-bar.show { opacity: 1; transform: translateX(-50%) translateY(0) scale(1); }
        .ghost-bar.show.pulse { animation: ghostBump 0.4s ease; }

        /* toast */
        .toast { animation: toastIn 0.45s var(--ease-spring) both; }
        .toast.leaving { animation: toastOut 0.28s ease forwards; }

        /* tắt hiệu ứng: công tắc trong Nâng cao hoặc cài đặt giảm chuyển động của hệ điều hành */
        :host([data-anim="off"]) *,
        :host([data-anim="off"]) *::before,
        :host([data-anim="off"]) *::after {
          animation: none !important;
          transition: none !important;
        }

        /* ===== bài đã lưu ===== */
        .seg {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 3px;
          padding: 3px;
          border-radius: 14px;
          background: rgba(0, 0, 0, 0.20);
          box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.30), inset 0 0 0 1px rgba(255, 255, 255, 0.07);
        }
        .seg-btn {
          position: relative;
          overflow: hidden;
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
        .seg-btn:hover { color: #fff; }
        .seg-btn.active {
          color: #fff;
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.34), rgba(255, 255, 255, 0) 58%), var(--ui-accent);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.55), 0 4px 12px var(--ui-accent-soft);
        }
        .view-col {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .saved-item {
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.10), rgba(255, 255, 255, 0.04));
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 14px;
          padding: 8px 10px;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
        }
        .saved-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
          cursor: pointer;
        }
        .saved-title { font-size: 12px; font-weight: 700; word-break: break-word; }
        .saved-meta { font-size: 10.5px; color: var(--text-dim); margin-top: 2px; }
        .saved-caret { font-size: 12px; color: var(--text-dim); transition: transform 0.3s var(--ease-liquid); }
        .saved-item.open .saved-caret { transform: rotate(180deg); }
        .saved-actions { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 7px; }
        .saved-detail {
          flex-direction: column;
          gap: 5px;
          margin-top: 8px;
          max-height: 240px;
          overflow-y: auto;
        }
        .btn.danger {
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.28), rgba(255, 255, 255, 0) 55%), #dc2626;
          border-color: rgba(255, 255, 255, 0.4);
        }
        #saved-list { display: flex; flex-direction: column; gap: 8px; }
        #saved-list.enter .saved-item {
          animation: itemIn 0.38s var(--ease-liquid) both;
          animation-delay: calc(var(--i, 0) * 22ms);
        }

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
      </style>

      <div class="toast-wrap" id="toast-wrap"></div>
      <div class="ghost-bar" id="qk-ghost-bar"></div>

      <div class="panel intro" id="panel">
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
            <button class="icon-btn" id="btn-collapse" title="Thu gọn">–</button>
            <button class="icon-btn" id="btn-close" title="Ẩn UI (Option/Ctrl)">✕</button>
          </div>
        </div>

        <div class="tabs">
          <span class="tab-indicator" id="tab-indicator"></span>
          <button class="tab-btn active" data-tab="main">Chính</button>
          <button class="tab-btn" data-tab="answers" id="tab-ans-btn">Đáp án 0</button>
          <button class="tab-btn" data-tab="ai">AI (5 Free)</button>
          <button class="tab-btn" data-tab="settings">Cài đặt</button>
        </div>

        <div class="tab-body">
          <!-- TAB CHÍNH -->
          <div class="tab-pane active" id="pane-main">
            <div class="card status-card">
              <div class="status-top">
                <div class="status-api">
                  <span class="ai-dot ai-dot-idle" id="st-dot"></span>
                  <span id="st-api">Đang kiểm tra...</span>
                </div>
                <button class="btn btn-sm" id="btn-pause" title="Alt+P">⏸ Tạm dừng</button>
              </div>
              <div class="stat-grid">
                <div class="stat"><div class="stat-label">Câu này</div><div class="stat-val src-none" id="st-src">—</div></div>
                <div class="stat"><div class="stat-label">Đã có đáp án</div><div class="stat-val" id="st-solved">0/0</div></div>
                <div class="stat"><div class="stat-label">Request AI</div><div class="stat-val" id="st-req">0</div></div>
              </div>
              <div class="status-note" id="st-ans"></div>
              <div class="status-note" id="st-batch"></div>
              <div class="status-note" id="st-save"></div>
              <div class="progress" id="st-progress"><span></span></div>
              <button class="btn btn-primary btn-sm" id="btn-goto-ai" style="display:none">🔑 Nhập API Key ở tab AI</button>
            </div>

            <div class="grid-2">
              <button class="btn btn-primary" id="btn-solve-now" title="Alt+A">⚡ Giải câu này</button>
              <button class="btn" id="btn-batch-now">📦 Giải toàn bộ</button>
              <button class="btn" id="btn-fill-now">✍ Điền ngay</button>
              <button class="btn" id="btn-explain-now">💡 Giải thích</button>
            </div>
            <div id="explain-box"></div>

            <div class="card">
              <div class="card-title">Tự động</div>
              <div class="row-toggle" id="row-ai">
                <span>AI giải câu còn thiếu</span>
                <label class="switch"><input type="checkbox" id="chk-ai" /><span class="slider"></span></label>
              </div>
              <div class="row-toggle" id="row-batch">
                <span>Giải trước toàn bộ khi vào bài</span>
                <label class="switch"><input type="checkbox" id="chk-batch" /><span class="slider"></span></label>
              </div>
              <div class="row-toggle" id="row-autofill">
                <span>Tự động điền đáp án đúng</span>
                <label class="switch"><input type="checkbox" id="chk-autofill" /><span class="slider"></span></label>
              </div>
              <div class="row-inline" id="row-fill-delay">
                <span>Độ trễ trước khi điền</span>
                <input type="number" id="inp-autofill-delay" min="0" max="5000" step="100" />
                <span>ms</span>
              </div>
              <div class="row-toggle" id="row-autosave">
                <span>Tự động lưu đáp án bài</span>
                <label class="switch"><input type="checkbox" id="chk-autosave-main" /><span class="slider"></span></label>
              </div>
            </div>

            <div class="card">
              <div class="card-title">Hiển thị</div>
              <div class="row-toggle">
                <span>Đánh dấu đáp án trên trang</span>
                <label class="switch"><input type="checkbox" id="chk-ans" /><span class="slider"></span></label>
              </div>
              <div class="row-toggle">
                <span>Ghost Mini Bar (góc dưới)</span>
                <label class="switch"><input type="checkbox" id="chk-ghost" /><span class="slider"></span></label>
              </div>
              <div class="row-toggle">
                <span>Thông báo</span>
                <label class="switch"><input type="checkbox" id="chk-notif" /><span class="slider"></span></label>
              </div>
            </div>
          </div>

          <!-- TAB ĐÁP ÁN -->
          <div class="tab-pane" id="pane-answers">
            <div class="seg" id="ans-seg">
              <button class="seg-btn active" data-view="current">Bài này</button>
              <button class="seg-btn" data-view="saved">Đã lưu <span id="saved-count">(0)</span></button>
            </div>
            <div class="view-col" id="ans-view-current">
              <div class="flex-row">
                <input type="text" id="ans-search" placeholder="🔍 Tìm câu hỏi hoặc đáp án..." />
                <button class="btn btn-sm" id="btn-save-quiz" title="Lưu đáp án của bài này">💾 Lưu</button>
              </div>
              <div id="ans-list"></div>
            </div>
            <div class="view-col" id="ans-view-saved" style="display:none">
              <div id="saved-list"></div>
            </div>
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
              <details class="adv">
                <summary class="card-title">Nâng cao</summary>
                <div class="adv-body">
                  <div class="row-toggle">
                    <span>Anti-Cheat (ẩn chuyển tab/blur)</span>
                    <label class="switch"><input type="checkbox" id="chk-anticheat" /><span class="slider"></span></label>
                  </div>
                  <div class="field">
                    <div class="field-head"><span>Hiệu ứng chuyển động</span></div>
                    <select id="sel-anim">
                      <option value="on">Luôn bật</option>
                      <option value="system">Theo hệ thống</option>
                      <option value="off">Tắt</option>
                    </select>
                    <div class="hint" id="anim-hint"></div>
                  </div>
                  <div class="row-toggle">
                    <span>Tự động lưu đáp án bài</span>
                    <label class="switch"><input type="checkbox" id="chk-autosave" /><span class="slider"></span></label>
                  </div>
                  <div class="row-toggle">
                    <span>AI đọc ảnh câu hỏi (Vision)</span>
                    <label class="switch"><input type="checkbox" id="chk-vision" /><span class="slider"></span></label>
                  </div>
                  <div class="field">
                    <div class="field-head"><span>Số câu mỗi lô giải trước (5–40)</span></div>
                    <input type="number" id="inp-batch-size" min="5" max="40" step="1" />
                  </div>
                </div>
              </details>
            </div>

            <div class="card">
              <div class="card-title">Dữ liệu</div>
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
              <button class="btn btn-sm" id="btn-clear-cache">🧹 Xóa cache AI (<span id="cache-count">0</span> mục)</button>
              <div class="grid-2">
                <button class="btn btn-sm" id="btn-saved-export">📚 Xuất thư viện</button>
                <button class="btn btn-sm" id="btn-saved-import">📥 Nhập thư viện</button>
                <input type="file" id="inp-saved-import" accept=".json" style="display:none" />
              </div>
              <div class="hint">File sao lưu cấu hình có chứa API Key, đừng chia sẻ. Xóa cache không xóa bài đã lưu.</div>
            </div>

            <div class="card">
              <div class="card-title">Phím tắt</div>
              <div class="hint">
                <b>Alt+A</b> giải lại câu này bằng AI<br />
                <b>Alt+P</b> tạm dừng / tiếp tục tự động<br />
                <b>Alt+Q</b> bật / tắt tự động điền<br />
                <b>1–4</b> chọn đáp án<br />
                <b>Ctrl</b> (Win) / <b>Option</b> (Mac) hoặc chạm 3 ngón: ẩn / hiện UI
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
    setupMicroInteractions();
    setupSavedAndMotionControls();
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

  function prefersReducedMotion() {
    try {
      return Boolean(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch {
      return false;
    }
  }

  function applyExpandedClass(panel, flag, fancy) {
    const from = panel.offsetHeight;
    if (panel._anim) {
      panel._anim.cancel();
      panel._anim = null;
    }
    panel.classList.toggle('expanded', flag);
    if (fancy) {
      const to = panel.offsetHeight;
      if (from && to && from !== to) {
        const a = panel.animate([{ height: from + 'px' }, { height: to + 'px' }], {
          duration: 440,
          easing: 'cubic-bezier(0.3, 1.2, 0.55, 1)',
        });
        panel._anim = a;
        const done = () => {
          if (panel._anim === a) panel._anim = null;
        };
        a.onfinish = done;
        a.oncancel = done;
      }
    }
    requestAnimationFrame(applyPanelPosition);
  }

  function setExpanded(flag) {
    const panel = state.shadow?.querySelector('#panel');
    if (!panel) return;
    if (panel._closeT) {
      clearTimeout(panel._closeT);
      panel._closeT = null;
      panel.classList.remove('closing');
    }
    const fancy = state.animEnabled && typeof panel.animate === 'function';
    state.expanded = flag;
    if (!flag && fancy && panel.classList.contains('expanded')) {
      // mờ nội dung trước (160 ms) rồi mới co lại, tránh nội dung biến mất đột ngột
      panel.classList.add('closing');
      panel._closeT = setTimeout(() => {
        panel._closeT = null;
        panel.classList.remove('closing');
        applyExpandedClass(panel, false, true);
      }, 160);
      return;
    }
    applyExpandedClass(panel, flag, fancy);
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
      if (state.pinned) setExpanded(true);
      else if (!panel.matches(':hover')) setExpanded(false);
    });

    // Nút thu gọn (cho cảm ứng, nơi không có "rê chuột ra ngoài")
    state.shadow.querySelector('#btn-collapse')?.addEventListener('click', (e) => {
      e.stopPropagation();
      state.pinned = false;
      btnPin.classList.remove('active');
      setExpanded(false);
    });

    // Chạm ra ngoài panel thì thu gọn (chỉ với cảm ứng, và không khi đang ghim)
    win.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || !state.expanded || state.pinned || state.isDragging) return;
      if (typeof e.composedPath === 'function' && e.composedPath().includes(panel)) return;
      setExpanded(false);
    }, { passive: true });

    btnClose.addEventListener('click', (e) => {
      e.stopPropagation();
      state.hidden = true;
      panel.classList.add('hidden-ui');
      showToast('Đã ẩn UI (Ctrl/Option hoặc chạm 3 ngón để mở lại)', 'info');
    });

    let startX = 0, startY = 0, origX = 0, origY = 0, moved = false;

    const onMove = (ev) => {
      if (!state.isDragging) return;
      const pt = ev.touches ? ev.touches[0] : ev;
      const dx = pt.clientX - startX;
      const dy = pt.clientY - startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        moved = true;
        panel.classList.add('dragging');
      }
      const clamped = clampPosition(origX + dx, origY + dy);
      state.uiPos = clamped;
      panel.style.left = clamped.x + 'px';
      panel.style.top = clamped.y + 'px';
    };

    const onUp = () => {
      if (!state.isDragging) return;
      state.isDragging = false;
      panel.classList.remove('dragging');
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

  function switchTab(t) {
    state.activeTab = t;
    state.shadow.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.getAttribute('data-tab') === t));
    state.shadow.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('active', p.id === 'pane-' + t));
    updateTabIndicator(false);
    if (t === 'answers') {
      state.answersEnter = true;
      renderAnswersMenu();
      if (state.ansView === 'saved') {
        state.savedEnter = true;
        renderSavedList();
      }
    }
  }

  function setupTabs() {
    state.shadow.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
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
      syncDependentControls();
      if (v && !scheduleBatchSolve(0)) solveCurrentQuestionWithAi(false);
    });
    bindToggle('chk-batch', 'batchEnabled', (v) => {
      if (v) scheduleBatchSolve(0);
    });
    bindToggle('chk-autofill', 'autoFillEnabled', (v) => {
      syncDependentControls();
      if (v) {
        state.autoFillDoneKey = '';
        scheduleAutoFill();
      } else {
        cancelAutoFill();
      }
    });
    bindToggle('chk-vision', 'visionEnabled');
    bindToggle('chk-autosave', 'autoSaveQuiz', (v) => {
      const other = state.shadow.querySelector('#chk-autosave-main');
      if (other) other.checked = v;
      if (v) scheduleSaveQuiz(500);
    });
    bindToggle('chk-autosave-main', 'autoSaveQuiz', (v) => {
      const other = state.shadow.querySelector('#chk-autosave');
      if (other) other.checked = v;
      if (v) scheduleSaveQuiz(500);
    });
    bindToggle('chk-notif', 'notificationsEnabled');
    bindToggle('chk-ghost', 'ghostModeEnabled', () => highlightCorrectAnswers());

    const on = (id, fn) => state.shadow.querySelector('#' + id)?.addEventListener('click', fn);
    on('btn-solve-now', () => solveCurrentQuestionWithAi(true));
    on('btn-explain-now', () => explainCurrentQuestionWithAi());
    on('btn-batch-now', () => batchSolveAll(true));
    on('btn-fill-now', () => fillNow());
    on('btn-pause', () => togglePause());
    on('btn-goto-ai', () => switchTab('ai'));
    state.shadow.querySelector('#ans-search')?.addEventListener('input', () => renderAnswersMenu());

    syncDependentControls();
  }

  function renderAnswersMenu() {
    const btn = state.shadow?.querySelector('#tab-ans-btn');
    const listEl = state.shadow?.querySelector('#ans-list');
    if (btn) btn.textContent = `Đáp án ${state.questionsMap.size}`;
    if (!listEl) return;
    if (state.activeTab !== 'answers') {
      state.answersDirty = true; // vẽ lại khi người dùng mở tab
      return;
    }
    state.answersDirty = false;
    listEl.classList.toggle('enter', state.answersEnter && state.animEnabled);
    state.answersEnter = false;

    const qFilter = normText(state.shadow?.querySelector('#ans-search')?.value || '');
    const items = Array.from(state.questionsMap.values()).filter((q) => {
      if (!qFilter) return true;
      return normText(q.text).includes(qFilter) || q.answers.some((a) => normText(a).includes(qFilter));
    });

    listEl.innerHTML = '';
    if (items.length === 0) {
      listEl.innerHTML = '<div style="font-size:12px;color:rgba(255,255,255,0.6);text-align:center;padding:16px">Chưa có dữ liệu câu hỏi</div>';
      return;
    }

    items.forEach((q, idx) => {
      const div = document.createElement('div');
      div.className = 'ans-item';
      div.style.setProperty('--i', String(Math.min(idx, 12)));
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
        const tag = document.createElement('span');
        tag.className = 'src-tag ' + (isReliableSource(q.source) ? 'src-reliable' : 'src-ai');
        tag.textContent = SOURCE_LABEL[q.source] || SOURCE_LABEL.cache;
        div.appendChild(tag);
      } else {
        const empty = document.createElement('span');
        empty.style.cssText = 'font-size:11px;color:rgba(255,255,255,0.6);';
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
    const sh = state.shadow;
    const accent = sh.querySelector('#inp-accent-color');
    const bg = sh.querySelector('#inp-bg-color');
    const ans = sh.querySelector('#inp-ans-color');
    const logo = sh.querySelector('#inp-logo-url');
    const anti = sh.querySelector('#chk-anticheat');
    const glass = sh.querySelector('#inp-glass-alpha');
    const glassVal = sh.querySelector('#glass-alpha-val');
    const fillDelay = sh.querySelector('#inp-autofill-delay');
    const batchSize = sh.querySelector('#inp-batch-size');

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

    sh.querySelector('#btn-apply-logo').addEventListener('click', () => {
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

    glass.addEventListener('input', () => {
      const v = clampNum(glass.value, 12, 90, 50);
      state.glassAlpha = v / 100;
      glassVal.textContent = Math.round(v) + '%';
      GM_setValue('glassAlpha', state.glassAlpha);
      applyThemeVariables();
    });

    fillDelay.addEventListener('change', () => {
      const v = Math.round(clampNum(fillDelay.value, 0, 5000, 0));
      state.autoFillDelay = v;
      fillDelay.value = String(v);
      GM_setValue('autoFillDelay', v);
    });

    batchSize.addEventListener('change', () => {
      const v = Math.round(clampNum(batchSize.value, 5, 40, 20));
      state.batchSize = v;
      batchSize.value = String(v);
      GM_setValue('batchSize', v);
    });

    sh.querySelector('#btn-exp-json').addEventListener('click', () => exportQuestions('json'));
    sh.querySelector('#btn-exp-txt').addEventListener('click', () => exportQuestions('txt'));
    sh.querySelector('#btn-exp-csv').addEventListener('click', () => exportQuestions('csv'));
    sh.querySelector('#btn-backup-cfg').addEventListener('click', backupConfig);
    sh.querySelector('#btn-clear-cache').addEventListener('click', clearAiCache);

    const fileInp = sh.querySelector('#inp-restore-file');
    sh.querySelector('#btn-restore-cfg').addEventListener('click', () => fileInp.click());
    fileInp.addEventListener('change', () => restoreConfig(fileInp.files?.[0]));

    syncControlsFromState();
    updateCacheCount();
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
      if (e.altKey && e.code === 'KeyP') {
        e.preventDefault();
        togglePause();
        return;
      }
      if (e.altKey && e.code === 'KeyQ') {
        e.preventDefault();
        toggleAutoFillShortcut();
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

  // -------------------- NGUỒN ĐÁP ÁN, TẠM DỪNG, TRẠNG THÁI --------------------
  function clampNum(v, lo, hi, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(hi, Math.max(lo, n));
  }

  function isReliableSource(src) {
    return src === 'game' || src === 'verified';
  }

  const SOURCE_LABEL = {
    game: 'Game ✓',
    verified: 'Đã xác minh ✓',
    ai: 'AI (đoán)',
    'ai-batch': 'AI (đoán)',
    cache: 'Cache (đoán)',
    none: 'Chưa có',
  };

  // Gợi ý theo TÊN loại câu hỏi, CHƯA xác minh với dữ liệu thật của Wayground: chỉ dùng để loại bớt
  // câu AI không thể "chọn một đáp án" cho đúng (ghép cặp, sắp xếp, poll...). Loại lạ được coi là trắc nghiệm.
  const TYPE_UNSUPPORTED_RE = /POLL|SURVEY|MATCH|REORDER|SEQUENCE|DRAG|DROP|HOTSPOT|DRAW|OPEN|SLIDE|VIDEO|AUDIO/i;
  const TYPE_BLANK_RE = /BLANK|FILL|FIB|TEXT/i;

  function isBatchSolvable(q) {
    const type = String(q.type || '');
    if (TYPE_UNSUPPORTED_RE.test(type)) return false;
    if (q.hasImageOpts) return false;
    const n = (q.options || []).length;
    if (n >= 2) return true;
    if (n === 0) return TYPE_BLANK_RE.test(type);
    return false;
  }

  function currentAnswerInfo() {
    const dom = extractQuestionFromDom();
    if (!dom.text) return null;
    const cur = resolveCurrentAnswers(dom);
    if (!cur) return { src: 'none', answers: [] };
    const q = state.questionsMap.get(cur.key);
    let src = q && q.answers && q.answers.length ? q.source : null;
    if (!src) {
      const e = cacheEntry(dom.text, dom.options);
      src = e ? cacheSourceOf(e) : 'cache';
    }
    return { src, answers: cur.answers };
  }

  function updateCacheCount() {
    const el = state.shadow?.querySelector('#cache-count');
    if (el) el.textContent = String(Object.keys(state.aiCache).length);
  }

  function updateStatusCard() {
    const sh = state.shadow;
    if (!sh) return;
    const set = (id, text, cls) => {
      const sig = text + '|' + (cls || '');
      if (state.statusLast[id] === sig) return;
      const first = state.statusLast[id] === undefined;
      state.statusLast[id] = sig;
      const el = sh.querySelector('#' + id);
      if (!el) return;
      el.textContent = text;
      if (cls !== undefined) el.className = cls;
      if (!first && state.animEnabled && el.classList.contains('stat-val')) {
        el.classList.remove('bump');
        void el.offsetWidth;
        el.classList.add('bump');
      }
    };

    const anyKey = hasAnyApiKey();
    const prof = getActiveProfile();
    const pcfg = prof ? PROVIDER_CONFIG[prof.provider] : null;
    const provName = pcfg ? pcfg.label.split(' ')[0] : '';
    const keyCount = prof ? parseKeys(prof.keys).length : 0;
    set('st-api', anyKey ? `${provName} · ${prof.model || (pcfg && pcfg.defaultModel) || ''} · ${keyCount} key` : 'Chưa có API Key');
    const goto = sh.querySelector('#btn-goto-ai');
    if (goto) goto.style.display = anyKey ? 'none' : '';
    set('btn-pause', state.paused ? '▶ Tiếp tục' : '⏸ Tạm dừng');

    const info = currentAnswerInfo();
    if (!info) {
      set('st-src', '—', 'stat-val src-none');
      set('st-ans', '');
    } else {
      const cls = isReliableSource(info.src) ? 'src-reliable' : info.src === 'none' ? 'src-none' : 'src-ai';
      set('st-src', SOURCE_LABEL[info.src] || info.src, 'stat-val ' + cls);
      const txt = info.answers.join(' | ');
      set('st-ans', txt ? 'Đáp án: ' + (txt.length > 140 ? txt.slice(0, 140) + '…' : txt) : '');
    }

    let solved = 0;
    for (const q of state.questionsMap.values()) if (q.answers && q.answers.length) solved++;
    set('st-solved', `${solved}/${state.questionsMap.size}`);
    set('st-req', String(state.stats.requests));

    let note = '';
    if (state.paused) note = '⏸ Tạm dừng: không tự giải, không tự điền (nút bấm tay vẫn dùng được).';
    else if (state.batchRunning && state.batchProg) note = `📦 Đang giải trước ${state.batchProg.sent}/${state.batchProg.total} câu…`;
    else if (Date.now() < state.batchBackoffUntil) note = `⚠ Lô vừa lỗi, thử lại sau ${Math.ceil((state.batchBackoffUntil - Date.now()) / 1000)}s (câu hiện tại vẫn giải lẻ).`;
    else if (state.batchLast) note = `📦 Lô gần nhất: ${state.batchLast.solved}/${state.batchLast.total} câu có đáp án.`;
    set('st-batch', note);
    set('st-save', state.lastSave ? `💾 Đã lưu ${state.lastSave.n} câu · ${state.lastSave.title}` : '');

    const prog = sh.querySelector('#st-progress');
    if (prog) {
      const running = Boolean(state.batchRunning && state.batchProg);
      const bar = prog.firstElementChild;
      if (bar) {
        if (running) bar.style.width = Math.max(8, Math.round((state.batchProg.sent / state.batchProg.total) * 100)) + '%';
        else if (prog.classList.contains('on')) bar.style.width = '100%';
      }
      prog.classList.toggle('on', running);
    }
  }

  function togglePause(forceVal) {
    state.paused = typeof forceVal === 'boolean' ? forceVal : !state.paused;
    if (state.paused) {
      cancelAutoFill();
      clearTimeout(state.batchTimer);
      state.batchPending = false;
    } else {
      scheduleBatchSolve(0);
      scheduleAutoFill();
    }
    showToast(state.paused ? 'Đã tạm dừng tự động' : 'Đã tiếp tục tự động', state.paused ? 'warn' : 'ok');
    updateStatusCard();
  }

  function toggleAutoFillShortcut() {
    state.autoFillEnabled = !state.autoFillEnabled;
    GM_setValue('autoFillEnabled', state.autoFillEnabled);
    const chk = state.shadow?.querySelector('#chk-autofill');
    if (chk) chk.checked = state.autoFillEnabled;
    if (state.autoFillEnabled) {
      state.autoFillDoneKey = '';
      scheduleAutoFill();
    } else {
      cancelAutoFill();
    }
    syncDependentControls();
    showToast(state.autoFillEnabled ? 'Đã bật tự động điền' : 'Đã tắt tự động điền', state.autoFillEnabled ? 'ok' : 'warn');
  }

  // "Giải trước toàn bộ" chỉ có nghĩa khi AI tự động bật; ô độ trễ chỉ có nghĩa khi tự điền bật
  function syncDependentControls() {
    const sh = state.shadow;
    if (!sh) return;
    const chkBatch = sh.querySelector('#chk-batch');
    const rowBatch = sh.querySelector('#row-batch');
    if (chkBatch) chkBatch.disabled = !state.aiEnabled;
    if (rowBatch) {
      rowBatch.classList.toggle('dim', !state.aiEnabled);
      rowBatch.title = state.aiEnabled ? '' : 'Cần bật "AI giải câu còn thiếu"';
    }
    const rowDelay = sh.querySelector('#row-fill-delay');
    if (rowDelay) rowDelay.classList.toggle('dim', !state.autoFillEnabled);
  }

  function syncControlsFromState() {
    const sh = state.shadow;
    if (!sh) return;
    [
      ['chk-ans', 'ansEnabled'], ['chk-ai', 'aiEnabled'], ['chk-batch', 'batchEnabled'],
      ['chk-autofill', 'autoFillEnabled'], ['chk-vision', 'visionEnabled'], ['chk-notif', 'notificationsEnabled'],
      ['chk-ghost', 'ghostModeEnabled'], ['chk-anticheat', 'antiCheatEnabled'], ['chk-fallback', 'autoFallbackApi'],
      ['chk-autosave', 'autoSaveQuiz'], ['chk-autosave-main', 'autoSaveQuiz'],
    ].forEach(([id, key]) => {
      const el = sh.querySelector('#' + id);
      if (el) el.checked = Boolean(state[key]);
    });
    const setVal = (id, v) => {
      const el = sh.querySelector('#' + id);
      if (el) el.value = v;
    };
    setVal('inp-accent-color', state.uiAccentColor);
    setVal('inp-bg-color', state.uiBgColor);
    setVal('inp-ans-color', state.answerColor);
    setVal('inp-logo-url', state.logoUrl);
    setVal('inp-glass-alpha', String(Math.round(state.glassAlpha * 100)));
    setVal('inp-autofill-delay', String(state.autoFillDelay));
    setVal('inp-batch-size', String(state.batchSize));
    setVal('sel-anim', state.animMode);
    const gv = sh.querySelector('#glass-alpha-val');
    if (gv) gv.textContent = Math.round(state.glassAlpha * 100) + '%';
    syncDependentControls();
    applyAnimMode();
  }

  // Xóa cache lưu lâu dài và các đáp án do AI/cache đang giữ trong phiên (đáp án từ game/xác minh giữ nguyên)
  function clearAiCache() {
    const n = Object.keys(state.aiCache).length;
    state.aiCache = {};
    clearTimeout(state.cacheTimer);
    try {
      GM_setValue('aiGlobalCache', {});
    } catch {}
    let reset = 0;
    for (const q of state.questionsMap.values()) {
      if (q.source === 'ai' || q.source === 'ai-batch' || q.source === 'cache') {
        q.answers = [];
        q.source = 'none';
        state.solvedLockKeys.delete(q.id);
        state.solvedLockKeys.delete('txt_' + normText(q.text).slice(0, 60));
        reset++;
      }
    }
    state.singleBackoff.clear();
    clearAllAnswerMarks();
    highlightCorrectAnswers();
    renderAnswersMenu();
    updateCacheCount();
    updateStatusCard();
    showToast(`Đã xóa ${n} mục cache và ${reset} đáp án AI trong phiên`, 'ok');
  }

  // -------------------- HIỆU ỨNG CHUYỂN ĐỘNG --------------------
  function computeAnimEnabled() {
    return state.animMode === 'on' || (state.animMode === 'system' && !prefersReducedMotion());
  }

  function applyAnimMode() {
    state.animEnabled = computeAnimEnabled();
    state.host?.setAttribute('data-anim', state.animEnabled ? 'on' : 'off');
    document.documentElement.classList.toggle('qk-no-anim', !state.animEnabled);
    const hint = state.shadow?.querySelector('#anim-hint');
    if (hint) {
      if (!prefersReducedMotion()) hint.textContent = '';
      else if (state.animMode === 'system') hint.textContent = 'Hệ điều hành đang bật "giảm chuyển động" nên hiệu ứng đang tắt.';
      else if (state.animMode === 'on') hint.textContent = 'Hệ điều hành đang bật "giảm chuyển động", script bỏ qua vì đang ở chế độ Luôn bật.';
      else hint.textContent = '';
    }
  }

  // Thanh trượt dưới tab đang chọn (instant = đặt ngay không trượt, dùng khi bố cục đổi kích thước)
  function updateTabIndicator(instant) {
    const sh = state.shadow;
    if (!sh) return;
    const tabs = sh.querySelector('.tabs');
    const ind = sh.querySelector('#tab-indicator');
    const btn = sh.querySelector('.tab-btn.active');
    if (!tabs || !ind || !btn || !btn.offsetWidth) return;
    if (instant) ind.style.transition = 'none';
    ind.style.width = btn.offsetWidth + 'px';
    ind.style.transform = `translateX(${btn.offsetLeft}px)`;
    tabs.classList.add('has-indicator');
    if (instant) {
      void ind.offsetWidth;
      ind.style.transition = '';
    }
  }

  function tapEffect(el) {
    if (!state.animEnabled || !el) return;
    el.classList.add('qk-tap');
    setTimeout(() => el.classList.remove('qk-tap'), 650);
  }

  // Panel thu gọn mà có đáp án mới thì phát một vòng sáng
  function pingPanel() {
    if (!state.animEnabled || state.expanded) return;
    const panel = state.shadow?.querySelector('#panel');
    if (!panel) return;
    panel.classList.remove('ping');
    void panel.offsetWidth;
    panel.classList.add('ping');
    setTimeout(() => panel.classList.remove('ping'), 1100);
  }

  function setupMicroInteractions() {
    const sh = state.shadow;
    applyAnimMode();
    setTimeout(() => sh.querySelector('#panel')?.classList.remove('intro'), 900);

    // gợn sóng khi bấm nút
    sh.addEventListener('pointerdown', (e) => {
      if (!state.animEnabled) return;
      const b = e.target && e.target.closest ? e.target.closest('.btn, .icon-btn, .tab-btn') : null;
      if (!b || b.disabled) return;
      const r = b.getBoundingClientRect();
      const size = Math.max(r.width, r.height) * 2;
      const span = document.createElement('span');
      span.className = 'ripple';
      span.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
      b.appendChild(span);
      setTimeout(() => span.remove(), 650);
    });

    // thanh trượt tab bám theo kích thước thật của hàng tab (kể cả khi panel đang co giãn)
    const tabs = sh.querySelector('.tabs');
    const RO = win.ResizeObserver || (typeof ResizeObserver !== 'undefined' ? ResizeObserver : null);
    if (tabs && RO) new RO(() => updateTabIndicator(true)).observe(tabs);

    // mục "Nâng cao": mở/đóng mượt
    sh.querySelectorAll('details.adv').forEach((d) => {
      const sum = d.querySelector('summary');
      const body = d.querySelector('.adv-body');
      if (!sum || !body) return;
      sum.addEventListener('click', (e) => {
        if (!state.animEnabled || typeof body.animate !== 'function') return; // dùng hành vi mặc định
        e.preventDefault();
        if (d._anim) d._anim.cancel();
        const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
        if (d.open) {
          const h = body.offsetHeight;
          const a = body.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 280, easing: ease });
          d._anim = a;
          a.onfinish = () => {
            d.open = false;
            d._anim = null;
          };
        } else {
          d.open = true;
          const h = body.offsetHeight;
          const a = body.animate([{ height: '0px', opacity: 0 }, { height: h + 'px', opacity: 1 }], { duration: 360, easing: ease });
          d._anim = a;
          a.onfinish = () => {
            d._anim = null;
          };
        }
      });
    });
  }

  // -------------------- BÀI ĐÃ LƯU --------------------
  const SAVED_MAX_QUIZZES = 60;
  const SAVED_MAX_QUESTIONS = 500;

  function fnv1a(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36);
  }

  // Dấu vân tay của bài = băm tập các câu hỏi (không phụ thuộc thứ tự), nên cùng một bài ở lần chơi khác vẫn ra cùng mã
  function quizFingerprint(texts) {
    const norms = texts.map(normText).filter(Boolean).sort();
    return norms.length ? 'q' + norms.length + '_' + fnv1a(norms.join('\n')) : '';
  }

  // Khóa tra cứu theo nội dung; sắp xếp lựa chọn để việc xáo trộn thứ tự không làm trượt
  function savedKey(qText, options) {
    return normText(qText) + '||' + (options || []).map(normText).sort().join('|');
  }

  function normalizeSavedSource(src) {
    return src === 'game' || src === 'verified' ? src : 'ai';
  }

  function sanitizeSavedRecord(r) {
    if (!r || typeof r !== 'object') return null;
    const id = String(r.id || '');
    if (!/^[A-Za-z0-9_\-]{1,60}$/.test(id) || id === '__proto__' || id === 'constructor' || id === 'prototype') return null;
    const str = (v, n) => String(v == null ? '' : v).slice(0, n);
    const qs = [];
    (Array.isArray(r.questions) ? r.questions : []).forEach((q) => {
      if (!q || typeof q !== 'object') return;
      const text = str(q.text, 1000).trim();
      const answers = (Array.isArray(q.answers) ? q.answers : []).map((a) => str(a, 500).trim()).filter(Boolean).slice(0, 8);
      if (!text || answers.length === 0) return;
      const options = (Array.isArray(q.options) ? q.options : []).map((o) => str(o, 500)).slice(0, 12);
      qs.push({ text, options, answers, source: normalizeSavedSource(q.source), type: str(q.type, 20) });
    });
    if (qs.length === 0) return null;
    const questions = qs.slice(-SAVED_MAX_QUESTIONS);
    return {
      id,
      title: str(r.title, 120).trim() || 'Bài chưa đặt tên',
      renamed: r.renamed ? true : undefined,
      url: str(r.url, 300),
      savedAt: Number(r.savedAt) || Date.now(),
      updatedAt: Number(r.updatedAt) || Date.now(),
      n: questions.length,
      sig: fnv1a(JSON.stringify(questions)),
      questions,
    };
  }

  function rebuildSavedIndex() {
    const idx = new Map();
    const recs = Object.values(state.savedQuizzes).sort((x, y) => (x.updatedAt || 0) - (y.updatedAt || 0)); // cũ -> mới, mới ghi đè
    for (const rec of recs) {
      for (const q of rec.questions || []) {
        if (!q || !q.text || !Array.isArray(q.answers) || q.answers.length === 0) continue;
        const k = savedKey(q.text, q.options);
        const s = normalizeSavedSource(q.source);
        const old = idx.get(k);
        if (old && isReliableSource(old.s) && !isReliableSource(s)) continue;
        idx.set(k, { a: q.answers, s });
      }
    }
    state.savedIndex = idx;
  }

  // Chạy một lần trước khi script bắt đầu: làm sạch dữ liệu đã lưu, dựng chỉ mục, tính trạng thái hiệu ứng
  function initDerivedState() {
    const raw = state.savedQuizzes;
    const clean = {};
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      Object.values(raw).forEach((r) => {
        const c = sanitizeSavedRecord(r);
        if (c) clean[c.id] = c;
      });
    }
    state.savedQuizzes = clean;
    rebuildSavedIndex();
    state.animEnabled = computeAnimEnabled();
  }

  function persistSavedSoon() {
    clearTimeout(state.savedTimer);
    state.savedTimer = setTimeout(() => {
      try {
        GM_setValue('savedQuizzes', state.savedQuizzes);
      } catch {}
    }, 600);
    updateSavedCount();
  }

  function evictSaved() {
    const ids = Object.keys(state.savedQuizzes);
    if (ids.length <= SAVED_MAX_QUIZZES) return;
    ids.sort((a, b) => (state.savedQuizzes[a].updatedAt || 0) - (state.savedQuizzes[b].updatedAt || 0));
    for (let i = 0; i < ids.length - SAVED_MAX_QUIZZES; i++) delete state.savedQuizzes[ids[i]];
  }

  function mergeSavedQuestions(oldQs, newQs) {
    const merged = new Map();
    (oldQs || []).forEach((q) => merged.set(savedKey(q.text, q.options), q));
    (newQs || []).forEach((q) => {
      const k = savedKey(q.text, q.options);
      const prev = merged.get(k);
      if (prev && isReliableSource(prev.source) && !isReliableSource(q.source)) return; // đáp án đáng tin không bị AI ghi đè
      merged.delete(k);
      merged.set(k, q);
    });
    return Array.from(merged.values()).slice(-SAVED_MAX_QUESTIONS);
  }

  // Nhận diện bài từ danh sách câu hỏi trong payload. Tên trường chứa tên bài (name/title/info.name) là ĐOÁN,
  // chưa xác minh với dữ liệu thật; không có thì dùng tiêu đề trang.
  function noteQuizContext(container, list) {
    const texts = list.map((q) => stripHtml((q && (q.structure?.query?.text || q.query?.text || q.question || q.text)) || '')).filter(Boolean);
    if (texts.length < 2) return; // 1 câu lẻ không đủ để nhận diện cả bài
    const fp = quizFingerprint(texts);
    if (!fp) return;
    if (fp !== state.quizId) {
      state.quizId = fp;
      state.quizTitle = '';
    }
    const c = container || {};
    const t = stripHtml(c.name || c.title || c.info?.name || c.quiz?.info?.name || c.quiz?.name || '');
    if (t) state.quizTitle = t.slice(0, 120);
  }

  function currentQuizMeta() {
    const id = state.quizId || 'u_' + fnv1a(location.origin + location.pathname);
    const title = (state.quizTitle || document.title || '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Bài chưa đặt tên';
    return { id, title };
  }

  function saveCurrentQuiz(manual = false) {
    const { id, title } = currentQuizMeta();
    const items = [];
    for (const q of state.questionsMap.values()) {
      if (!q.text || !q.answers || q.answers.length === 0) continue;
      if (q.quizId && q.quizId !== id) continue;
      items.push({
        text: q.text,
        options: (q.options || []).slice(0, 12),
        answers: q.answers.slice(0, 8),
        source: normalizeSavedSource(q.source),
        type: String(q.type || '').slice(0, 20),
      });
      if (items.length >= SAVED_MAX_QUESTIONS) break;
    }
    if (items.length === 0) {
      if (manual) showToast('Chưa có đáp án nào để lưu', 'warn');
      return false;
    }

    const now = Date.now();
    const old = state.savedQuizzes[id];
    const questions = mergeSavedQuestions(old && old.questions, items);
    const sig = fnv1a(JSON.stringify(questions));
    const effTitle = old && old.renamed ? old.title : title;
    if (old && old.sig === sig && old.title === effTitle) {
      state.lastSave = { n: questions.length, title, at: now };
      updateStatusCard();
      if (manual) showToast(`Đã lưu ${questions.length} câu (không có thay đổi mới)`, 'ok');
      return true;
    }

    state.savedQuizzes[id] = {
      id,
      title: old && old.renamed ? old.title : title,
      renamed: old && old.renamed ? true : undefined,
      url: location.origin + location.pathname,
      savedAt: (old && old.savedAt) || now,
      updatedAt: now,
      n: questions.length,
      sig,
      questions,
    };
    evictSaved();
    persistSavedSoon();
    rebuildSavedIndex();
    state.lastSave = { n: questions.length, title: state.savedQuizzes[id] ? state.savedQuizzes[id].title : title, at: now };
    renderSavedList();
    updateStatusCard();
    if (manual) showToast(`Đã lưu ${questions.length} câu của bài "${state.lastSave.title}"`, 'ok');
    return true;
  }

  function scheduleSaveQuiz(delay = 2000) {
    if (!state.autoSaveQuiz) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => saveCurrentQuiz(false), delay);
  }

  // Đáp án bị trang báo sai thì gỡ khỏi mọi bài đã lưu để lần sau không dùng lại
  function savedRemoveAnswer(qText, options, wrongText) {
    if (!qText) return;
    const k = savedKey(qText, options);
    const nw = normText(wrongText);
    let touched = false;
    Object.values(state.savedQuizzes).forEach((rec) => {
      const qs = rec.questions || [];
      let recTouched = false;
      for (let i = qs.length - 1; i >= 0; i--) {
        const q = qs[i];
        if (savedKey(q.text, q.options) !== k) continue;
        const left = (q.answers || []).filter((a) => normText(a) !== nw);
        if (left.length === (q.answers || []).length) continue;
        recTouched = true;
        if (left.length) q.answers = left;
        else qs.splice(i, 1);
      }
      if (recTouched) {
        rec.n = qs.length;
        rec.sig = fnv1a(JSON.stringify(qs));
        touched = true;
      }
    });
    if (touched) {
      persistSavedSoon();
      rebuildSavedIndex();
      renderSavedList();
    }
  }

  // Nạp các câu của một bài đã lưu vào phiên hiện tại (để xem và đánh dấu ngay)
  function loadSavedQuiz(id) {
    const rec = state.savedQuizzes[id];
    if (!rec) return;
    const have = new Set(Array.from(state.questionsMap.values()).map((e) => e.norm || normText(e.text)));
    let added = 0;
    (rec.questions || []).forEach((q) => {
      const nq = normText(q.text);
      if (!nq || have.has(nq)) return;
      const key = 'txt_' + nq.slice(0, 60);
      state.questionsMap.set(key, {
        id: key,
        text: q.text,
        norm: nq,
        type: q.type || 'MCQ',
        options: q.options || [],
        hasImageOpts: false,
        answers: q.answers.slice(),
        source: normalizeSavedSource(q.source),
        imageUrl: '',
        quizId: rec.id,
      });
      state.solvedLockKeys.add(key);
      have.add(nq);
      added++;
    });
    state.mapVersion++;
    renderAnswersMenu();
    highlightCorrectAnswers();
    updateStatusCard();
    showToast(added ? `Đã nạp ${added} câu từ "${rec.title}"` : 'Các câu của bài này đã có trong phiên', added ? 'ok' : 'info');
  }

  function downloadText(name, content, mime) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function exportSavedQuiz(id, format) {
    const rec = state.savedQuizzes[id];
    if (!rec) return;
    const safe = rec.title.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'quiz';
    if (format === 'json') {
      downloadText(`${safe}.json`, JSON.stringify(rec, null, 2), 'application/json');
    } else {
      const txt = rec.questions.map((q, i) => `Câu ${i + 1}: ${q.text}\nĐáp án: ${q.answers.join(' | ')}`).join('\n\n');
      downloadText(`${safe}.txt`, txt, 'text/plain;charset=utf-8');
    }
    showToast(`Đã xuất ${rec.questions.length} câu (.${format.toUpperCase()})`, 'ok');
  }

  function exportSavedLibrary() {
    const n = Object.keys(state.savedQuizzes).length;
    if (!n) {
      showToast('Chưa có bài nào được lưu', 'warn');
      return;
    }
    downloadText(
      'wayground_saved_quizzes.json',
      JSON.stringify({ _app: 'wayground-helper-library', _version: '1.2.7', savedQuizzes: state.savedQuizzes }, null, 2),
      'application/json'
    );
    showToast(`Đã xuất ${n} bài đã lưu`, 'ok');
  }

  function importSavedLibrary(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || '{}'));
        let recs = [];
        if (Array.isArray(data)) recs = data;
        else if (data && typeof data === 'object' && data.savedQuizzes && typeof data.savedQuizzes === 'object') recs = Object.values(data.savedQuizzes);
        else if (data && typeof data === 'object' && Array.isArray(data.questions)) recs = [data];
        let count = 0;
        recs.forEach((r) => {
          const c = sanitizeSavedRecord(r);
          if (!c) return;
          const old = state.savedQuizzes[c.id];
          if (old) {
            const qs = mergeSavedQuestions(old.questions, c.questions);
            state.savedQuizzes[c.id] = {
              ...old,
              updatedAt: Math.max(old.updatedAt || 0, c.updatedAt),
              n: qs.length,
              sig: fnv1a(JSON.stringify(qs)),
              questions: qs,
            };
          } else {
            state.savedQuizzes[c.id] = c;
          }
          count++;
        });
        if (!count) throw new Error('empty');
        evictSaved();
        persistSavedSoon();
        rebuildSavedIndex();
        renderSavedList();
        highlightCorrectAnswers();
        showToast(`Đã nhập ${count} bài vào thư viện`, 'ok');
      } catch {
        showToast('File thư viện không hợp lệ', 'err');
      }
    };
    reader.readAsText(file);
  }

  function deleteSavedQuiz(id) {
    const rec = state.savedQuizzes[id];
    if (!rec) return;
    delete state.savedQuizzes[id];
    persistSavedSoon();
    rebuildSavedIndex();
    renderSavedList();
    highlightCorrectAnswers();
    showToast(`Đã xóa bài "${rec.title}"`, 'ok');
  }

  function updateSavedCount() {
    const el = state.shadow?.querySelector('#saved-count');
    if (el) el.textContent = '(' + Object.keys(state.savedQuizzes).length + ')';
  }

  function renderSavedList() {
    updateSavedCount();
    const listEl = state.shadow?.querySelector('#saved-list');
    if (!listEl) return;
    if (state.ansView !== 'saved' || state.activeTab !== 'answers') {
      state.savedDirty = true; // vẽ lại khi người dùng mở
      return;
    }
    state.savedDirty = false;
    listEl.classList.toggle('enter', state.savedEnter && state.animEnabled);
    state.savedEnter = false;
    listEl.innerHTML = '';

    const recs = Object.values(state.savedQuizzes).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (recs.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'font-size:12px;color:rgba(255,255,255,0.6);text-align:center;padding:16px;line-height:1.5';
      empty.textContent = 'Chưa có bài nào được lưu. Bật "Tự động lưu đáp án bài" hoặc bấm 💾 Lưu ở mục "Bài này".';
      listEl.appendChild(empty);
      return;
    }

    const fmt = (ts) => {
      try {
        return new Date(ts).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      } catch {
        return '';
      }
    };
    const mk = (tag, cls, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text !== undefined) e.textContent = text;
      return e;
    };

    recs.forEach((rec, idx) => {
      const item = mk('div', 'saved-item');
      item.style.setProperty('--i', String(Math.min(idx, 12)));

      const head = mk('div', 'saved-head');
      const titles = mk('div');
      titles.appendChild(mk('div', 'saved-title', rec.title));
      titles.appendChild(mk('div', 'saved-meta', `${rec.n} câu · ${fmt(rec.updatedAt)}`));
      head.appendChild(titles);
      head.appendChild(mk('span', 'saved-caret', '▾'));
      item.appendChild(head);

      const detail = mk('div', 'saved-detail');
      detail.style.display = 'none';
      head.addEventListener('click', () => {
        const open = detail.style.display === 'none';
        detail.style.display = open ? 'flex' : 'none';
        item.classList.toggle('open', open);
        if (open && !detail.firstChild) {
          rec.questions.slice(0, 200).forEach((q, i) => {
            const row = mk('div', 'ans-item');
            row.appendChild(mk('div', 'ans-q', `${i + 1}. ${q.text}`));
            q.answers.forEach((a) => {
              const pill = mk('span', 'ans-pill', a);
              pill.title = 'Click để copy';
              pill.addEventListener('click', () => {
                navigator.clipboard?.writeText(a).catch(() => {});
                showToast('Đã copy đáp án!', 'ok');
              });
              row.appendChild(pill);
            });
            row.appendChild(mk('span', 'src-tag ' + (isReliableSource(q.source) ? 'src-reliable' : 'src-ai'), SOURCE_LABEL[q.source] || ''));
            detail.appendChild(row);
          });
        }
      });

      const actions = mk('div', 'saved-actions');
      const btn = (label, fn, title) => {
        const b = mk('button', 'btn btn-sm', label);
        if (title) b.title = title;
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          fn(b);
        });
        actions.appendChild(b);
        return b;
      };
      btn('📥 Nạp', () => loadSavedQuiz(rec.id), 'Nạp các câu này vào phiên hiện tại');
      btn('⬇ .TXT', () => exportSavedQuiz(rec.id, 'txt'));
      btn('⬇ .JSON', () => exportSavedQuiz(rec.id, 'json'));
      btn('✎', () => {
        const name = typeof prompt === 'function' ? prompt('Tên bài:', rec.title) : null;
        if (name === null || !String(name).trim()) return;
        rec.title = String(name).trim().slice(0, 120);
        rec.renamed = true;
        persistSavedSoon();
        renderSavedList();
      }, 'Đổi tên bài');
      let armed = false;
      let timer = null;
      btn('🗑', (b) => {
        if (!armed) {
          armed = true;
          b.textContent = 'Bấm lại để xóa';
          b.classList.add('danger');
          timer = setTimeout(() => {
            armed = false;
            b.textContent = '🗑';
            b.classList.remove('danger');
          }, 3000);
          return;
        }
        clearTimeout(timer);
        deleteSavedQuiz(rec.id);
      }, 'Xóa bài này khỏi thư viện');

      item.appendChild(actions);
      item.appendChild(detail);
      listEl.appendChild(item);
    });
  }

  function setAnsView(view) {
    state.ansView = view === 'saved' ? 'saved' : 'current';
    const sh = state.shadow;
    if (!sh) return;
    sh.querySelectorAll('#ans-seg .seg-btn').forEach((b) => b.classList.toggle('active', b.getAttribute('data-view') === state.ansView));
    const cur = sh.querySelector('#ans-view-current');
    const sv = sh.querySelector('#ans-view-saved');
    if (cur) cur.style.display = state.ansView === 'current' ? '' : 'none';
    if (sv) sv.style.display = state.ansView === 'saved' ? '' : 'none';
    if (state.ansView === 'saved') {
      state.savedEnter = true;
      renderSavedList();
    } else {
      state.answersEnter = true;
      renderAnswersMenu();
    }
  }

  function setupSavedAndMotionControls() {
    const sh = state.shadow;
    if (!sh) return;
    const on = (id, fn) => sh.querySelector('#' + id)?.addEventListener('click', fn);

    sh.querySelectorAll('#ans-seg .seg-btn').forEach((b) => {
      b.addEventListener('click', () => setAnsView(b.getAttribute('data-view')));
    });
    on('btn-save-quiz', () => saveCurrentQuiz(true));
    on('btn-saved-export', exportSavedLibrary);
    const fileInp = sh.querySelector('#inp-saved-import');
    on('btn-saved-import', () => fileInp && fileInp.click());
    fileInp?.addEventListener('change', () => {
      importSavedLibrary(fileInp.files?.[0]);
      fileInp.value = '';
    });

    // chế độ hiệu ứng
    const sel = sh.querySelector('#sel-anim');
    if (sel) {
      sel.value = state.animMode;
      sel.addEventListener('change', () => {
        state.animMode = ['on', 'off', 'system'].includes(sel.value) ? sel.value : 'on';
        GM_setValue('animMode', state.animMode);
        applyAnimMode();
        showToast(state.animMode === 'off' ? 'Đã tắt hiệu ứng chuyển động' : 'Đã bật hiệu ứng chuyển động', 'info');
      });
    }
    try {
      const mq = win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)');
      if (mq && mq.addEventListener) mq.addEventListener('change', applyAnimMode);
    } catch {}

    // rời trang: lưu nốt phần đang chờ
    win.addEventListener('pagehide', () => {
      if (state.autoSaveQuiz) saveCurrentQuiz(false);
    });

    updateSavedCount();
    applyAnimMode();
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
    if (!state.autoFillEnabled || state.paused) return;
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

  function runAutoFill(expectedKey, manual = false) {
    if (!manual && (!state.autoFillEnabled || state.paused)) return;
    const dom = extractQuestionFromDom();
    if (!dom.text) return;
    const cur = resolveCurrentAnswers(dom);
    // Câu đã đổi hoặc đã xử lý trong lúc chờ: bỏ, lần quan sát DOM sau sẽ hẹn lại cho câu mới.
    if (!cur || cur.key !== expectedKey || (!manual && cur.key === state.autoFillDoneKey)) return;

    if (dom.optEls.length > 0) {
      if (isFeedbackShown(dom)) {
        state.autoFillDoneKey = cur.key;
        if (manual) showToast('Câu này đã hiện kết quả, không điền nữa', 'warn');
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
          if (getCurrentQuestionId() === cur.key) {
            tapEffect(el);
            el.click();
          }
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
      if (!manual && String(input.value || '').trim()) return;
      setNativeInputValue(input, cur.answers[0]);
      showToast('Đã điền đáp án vào ô trống, bấm Gửi để nộp', 'ok');
    } else if (manual) {
      showToast('Không tìm thấy ô hay lựa chọn để điền', 'warn');
    }
  }

  // Nút "Điền ngay": chạy lại cho câu hiện tại, kể cả khi đã tự điền hoặc đang tạm dừng.
  function fillNow() {
    const dom = extractQuestionFromDom();
    if (!dom.text) {
      showToast('Chưa thấy câu hỏi trên màn hình', 'warn');
      return;
    }
    const cur = resolveCurrentAnswers(dom);
    if (!cur) {
      showToast('Câu này chưa có đáp án để điền', 'warn');
      return;
    }
    runAutoFill(cur.key, true);
  }

  function onQuestionChangedOrUpdated() {
    const dom = extractQuestionFromDom();
    if (!dom.text) {
      updateStatusCard();
      return;
    }

    const qKey = getCurrentQuestionId() || 'txt_' + normText(dom.text).slice(0, 60);
    if (qKey !== state.lastQuestionKey) {
      state.lastQuestionKey = qKey;
      // chỉ xóa dấu "đã điền" nếu nó thuộc câu khác; nếu câu này vừa được điền (đáp án có sẵn từ game/bài đã lưu)
      // thì giữ lại, tránh bấm lần hai khi lần quan sát DOM đầu tiên chạy sau
      if (state.autoFillDoneKey !== qKey) state.autoFillDoneKey = '';
      state.lastFeedbackShown = false;
      clearAllAnswerMarks();
      captureColorBaseline(dom, qKey);
      const box = state.shadow?.querySelector('#explain-box');
      if (box) {
        box.style.display = 'none';
        box.textContent = '';
      }
    }

    // Từ "đã hiện kết quả" quay về "chưa hiện": cùng một câu được hỏi lại, cho phép tự điền lần nữa
    const fb = isFeedbackShown(dom);
    if (state.lastFeedbackShown && !fb) {
      state.autoFillDoneKey = '';
      captureColorBaseline(dom, qKey);
    }
    state.lastFeedbackShown = fb;

    checkWrongAndCaptureRevealedAnswer();
    highlightCorrectAnswers();
    scheduleAutoFill();

    if (state.aiEnabled && !state.paused && hasAnyApiKey()) {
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
    const stripOwn = (v) =>
      String(v || '')
        .split(/\s+/)
        .filter((c) => c && c !== 'qk-correct-ans' && c !== 'qk-tap')
        .join(' ');
    // Thay đổi do chính script tạo ra (class đánh dấu, dấu ✓/AI) không được kích hoạt lại vòng xử lý
    const isOwn = (rec) => {
      if (rec.type === 'attributes') {
        if (rec.attributeName !== 'class') return false;
        return stripOwn(rec.oldValue) === stripOwn(rec.target.getAttribute('class'));
      }
      if (rec.type === 'childList') {
        const nodes = [...rec.addedNodes, ...rec.removedNodes];
        return nodes.length > 0 && nodes.every((n) => n.nodeType === 1 && n.classList.contains('qk-badge'));
      }
      return false;
    };
    const obs = new MutationObserver((records) => {
      if (records.every(isOwn)) return;
      state.domVersion++;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(onQuestionChangedOrUpdated, 260);
    });
    obs.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ['class', 'data-correct'],
    });
  }

  function startQuizSolver() {
    injectPageStyles();
    buildUi();
    setupDomObserver();
    updateStatusCard();
    updateCacheCount();
    setTimeout(onQuestionChangedOrUpdated, 800);
    setTimeout(() => scheduleBatchSolve(0), 2500);
  }

  initDerivedState();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startQuizSolver);
  } else {
    startQuizSolver();
  }
})();
