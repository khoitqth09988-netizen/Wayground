// ==UserScript==
// @name         Wayground & Quizizz Helper 
// @namespace    https://github.com/khoitqth09988-netizen/Wayground/
// @version      1.0.0
// @description  Project Edit by quangkhoi | Show Answers, Multi-API AI Solver (Gemini/OpenAI)
// @author       quangkhoi (Project Edit by quangkhoi)
// @match        *://*.wayground.com/*
// @match        *://*.quizizz.com/*
// @run-at       document-start
// @grant        unsafeWindow
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @connect      generativelanguage.googleapis.com
// @connect      api.openai.com
// @connect      wayground.com
// @connect      quizizz.com
// ==/UserScript==

/**
 * ============================================================================
 *  Wayground & Quizizz Helper — Project Edit by quangkhoi
 *  Version : 1.0.0
 *  Author  : quangkhoi
 * ============================================================================
 */
(function () {
    'use strict';

    const PROJECT_NAME = 'Project Edit by quangkhoi';
    const PROJECT_SHORT = 'Edit by quangkhoi';
    const SCRIPT_VERSION = '1.0.0';

    const DEFAULT_LOGO_URL = 'https://cdn11.dienmaycholon.vn/filewebdmclnew/public/userupload/files/Image%20FP_2024/hinh-anime-2.jpg';
    const DEFAULT_ANSWER_COLOR = '#39be44';
    const DEFAULT_UI_ACCENT_COLOR = '#39be44';
    const DEFAULT_UI_BG_COLOR = '#131723';

    const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

    // -------------------------------------------------------------------------
    // Persistent Settings & Multi-API State
    // -------------------------------------------------------------------------
    let ansEnabled = Boolean(GM_getValue('ansEnabled', true));
    let aiEnabled = Boolean(GM_getValue('aiEnabled', false));
    let notificationsEnabled = Boolean(GM_getValue('notificationsEnabled', true));
    let antiCheatEnabled = Boolean(GM_getValue('antiCheatEnabled', true));
    let autoFallbackApi = Boolean(GM_getValue('autoFallbackApi', true));

    let answerColor = sanitizeHexColor(GM_getValue('answerColor', DEFAULT_ANSWER_COLOR), DEFAULT_ANSWER_COLOR);
    let uiAccentColor = sanitizeHexColor(GM_getValue('uiAccentColor', DEFAULT_UI_ACCENT_COLOR), DEFAULT_UI_ACCENT_COLOR);
    let uiBgColor = sanitizeHexColor(GM_getValue('uiBgColor', DEFAULT_UI_BG_COLOR), DEFAULT_UI_BG_COLOR);

    const storedLogoRaw = GM_getValue('logoUrl', null);
    let logoUrl = (storedLogoRaw === null || String(storedLogoRaw).trim() === '')
        ? DEFAULT_LOGO_URL
        : (sanitizeImageUrl(storedLogoRaw) || DEFAULT_LOGO_URL);

    let savedPos = GM_getValue('uiPos', null);

    // Multi-API storage + seamless migration from single apiProvider / apiKey
    let apiProfiles = loadInitialApiProfiles();
    let activeApiId = String(GM_getValue('activeApiId', '') || '');
    if (!apiProfiles.some((p) => p.id === activeApiId)) {
        activeApiId = apiProfiles[0] ? apiProfiles[0].id : '';
        if (activeApiId) GM_setValue('activeApiId', activeApiId);
    }

    let apiProvider = 'gemini';
    let apiKey = '';
    syncLegacyActiveApiVars();

    // Quiz runtime state
    let ROOM_DATA = null;
    const QUESTIONS_BY_ID = new Map();
    let QUESTIONS_LIST = [];
    const AI_CACHE = new Map();

    let uiVisible = true;
    let uiPinned = false;
    let shadow = null;
    let hostEl = null;
    let observerTimer = null;
    let activeTab = 'answers';
    let searchQuery = '';
    let lastSolvedSignature = '';
    let currentSolvedState = {
        questionText: '',
        answers: [],
        sourceTag: '',
        matchedId: null
    };

    const URL_PATTERNS = [
        /(?:wayground\.com|quizizz\.com|^\/).*(?:join|rejoin|soloJoin|solo-join|play-api|quizserver|getGame|startGame|game)/i
    ];

    // -------------------------------------------------------------------------
    // Settings & Color Helpers
    // -------------------------------------------------------------------------
    function loadInitialApiProfiles() {
        const stored = GM_getValue('apiProfiles', null);
        if (Array.isArray(stored)) {
            return stored
                .filter((p) => p && typeof p === 'object' && p.key)
                .map((p, idx) => ({
                    id: String(p.id || `api_${Date.now()}_${idx}`),
                    name: String(p.name || `API #${idx + 1}`),
                    provider: p.provider === 'openai' ? 'openai' : 'gemini',
                    key: String(p.key).trim(),
                    status: String(p.status || 'untested')
                }));
        }

        const legacyKey = String(GM_getValue('apiKey', '') || '').trim();
        const legacyProvider = GM_getValue('apiProvider', 'gemini') === 'openai' ? 'openai' : 'gemini';
        if (legacyKey) {
            const migrated = [{
                id: `api_${Date.now()}`,
                name: 'API Mặc định',
                provider: legacyProvider,
                key: legacyKey,
                status: 'untested'
            }];
            GM_setValue('apiProfiles', migrated);
            GM_setValue('activeApiId', migrated[0].id);
            return migrated;
        }
        return [];
    }

    function getActiveApiProfile() {
        if (apiProfiles.length === 0) return null;
        return apiProfiles.find((p) => p.id === activeApiId) || apiProfiles[0] || null;
    }

    function syncLegacyActiveApiVars() {
        const active = getActiveApiProfile();
        if (active) {
            activeApiId = active.id;
            apiProvider = active.provider;
            apiKey = active.key;
        } else {
            apiProvider = 'gemini';
            apiKey = '';
        }
        GM_setValue('activeApiId', activeApiId);
        GM_setValue('apiProvider', apiProvider);
        GM_setValue('apiKey', apiKey);
    }

    function saveApiProfiles() {
        GM_setValue('apiProfiles', apiProfiles);
        syncLegacyActiveApiVars();
    }

    function sanitizeHexColor(val, fallback = DEFAULT_ANSWER_COLOR) {
        const str = String(val || '').trim();
        return /^#[0-9a-fA-F]{6}$/.test(str) ? str.toLowerCase() : fallback;
    }

    function hexToRgba(hex, alpha = 1) {
        const clean = sanitizeHexColor(hex).slice(1);
        const r = parseInt(clean.slice(0, 2), 16);
        const g = parseInt(clean.slice(2, 4), 16);
        const b = parseInt(clean.slice(4, 6), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    function shadeHexColor(hex, delta = -18) {
        const clean = sanitizeHexColor(hex).slice(1);
        const clamp = (n) => Math.max(0, Math.min(255, n));
        const r = clamp(parseInt(clean.slice(0, 2), 16) + delta);
        const g = clamp(parseInt(clean.slice(2, 4), 16) + delta);
        const b = clamp(parseInt(clean.slice(4, 6), 16) + delta);
        return `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
    }

    function sanitizeImageUrl(url) {
        const trimmed = String(url || '').trim();
        if (!trimmed) return '';
        if (/^(https?:\/\/|data:image\/)/i.test(trimmed)) {
            return trimmed;
        }
        return '';
    }

    function maskKey(key) {
        const s = String(key || '');
        if (s.length <= 10) return '••••••';
        return `${s.slice(0, 6)}••••${s.slice(-4)}`;
    }

    // -------------------------------------------------------------------------
    // Utility Helpers
    // -------------------------------------------------------------------------
    function logInfo(...args) {
        console.log(`[${PROJECT_NAME}]`, ...args);
    }

    function logWarn(...args) {
        console.warn(`[${PROJECT_NAME}]`, ...args);
    }

    function stripHtml(input) {
        if (input === null || input === undefined) return '';
        const str = String(input);
        if (!str) return '';
        try {
            if (typeof DOMParser !== 'undefined') {
                const doc = new DOMParser().parseFromString(str, 'text/html');
                return (doc.body && doc.body.textContent) ? doc.body.textContent : str.replace(/<[^>]*>/g, ' ');
            }
        } catch (_) {}
        return str.replace(/<[^>]*>/g, ' ');
    }

    function cleanDisplayText(input) {
        return stripHtml(input).replace(/\s+/g, ' ').trim();
    }

    function normalizeText(input) {
        return cleanDisplayText(input)
            .toLowerCase()
            .replace(/[\u200B-\u200D\uFEFF]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function copyTextToClipboard(text) {
        if (!text) return;
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(() => {
                    showNotification('Đã copy đáp án!', 'success');
                }).catch(() => {});
                return;
            }
        } catch (_) {}
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.cssText = 'position:fixed;opacity:0;left:-9999px;';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
            showNotification('Đã copy đáp án!', 'success');
        } catch (_) {}
    }

    // -------------------------------------------------------------------------
    // Anti-Cheat / Visibility & Focus Blocker (runs at document-start)
    // -------------------------------------------------------------------------
    function installAntiCheat() {
        try {
            const origHasFocus = document.hasFocus ? document.hasFocus.bind(document) : () => true;
            Object.defineProperty(document, 'hasFocus', {
                configurable: true,
                value: function () {
                    return antiCheatEnabled ? true : origHasFocus();
                }
            });
        } catch (_) {}

        const spoofBoolProp = (obj, prop, val) => {
            try {
                const desc = Object.getOwnPropertyDescriptor(obj, prop) ||
                    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(obj), prop);
                Object.defineProperty(obj, prop, {
                    configurable: true,
                    get: function () {
                        if (antiCheatEnabled) return val;
                        return desc && desc.get ? desc.get.call(this) : val;
                    }
                });
            } catch (_) {}
        };

        spoofBoolProp(document, 'hidden', false);
        spoofBoolProp(document, 'webkitHidden', false);
        spoofBoolProp(document, 'visibilityState', 'visible');
        spoofBoolProp(document, 'webkitVisibilityState', 'visible');

        ['visibilitychange', 'webkitvisibilitychange'].forEach((evtName) => {
            document.addEventListener(evtName, (e) => {
                if (antiCheatEnabled) e.stopImmediatePropagation();
            }, true);
            pageWin.addEventListener(evtName, (e) => {
                if (antiCheatEnabled) e.stopImmediatePropagation();
            }, true);
        });

        ['blur', 'pagehide'].forEach((evtName) => {
            pageWin.addEventListener(evtName, (e) => {
                if (antiCheatEnabled && e.target === pageWin) {
                    e.stopImmediatePropagation();
                }
            }, true);
        });
    }

    // -------------------------------------------------------------------------
    // Quiz Data Extraction & Parsing
    // -------------------------------------------------------------------------
    function isQuizPayload(data) {
        if (!data || typeof data !== 'object') return false;
        return Boolean(
            data?.data?.room?.questions ||
            data?.room?.questions ||
            data?.data?.game?.questions ||
            data?.game?.questions ||
            data?.data?.questions ||
            data?.questions
        );
    }

    function extractQuestionsMap(rawQuestions) {
        const list = [];
        if (!rawQuestions) return list;

        if (Array.isArray(rawQuestions)) {
            for (const q of rawQuestions) {
                if (q && typeof q === 'object') list.push(q);
            }
        } else if (typeof rawQuestions === 'object') {
            for (const key of Object.keys(rawQuestions)) {
                const q = rawQuestions[key];
                if (q && typeof q === 'object') {
                    if (!q._id && !q.id) q._id = key;
                    list.push(q);
                }
            }
        }
        return list;
    }

    function parseQuestionEntry(qData, fallbackIndex) {
        const id = String(qData._id || qData.id || `q_${fallbackIndex}`);
        const type = String(qData.type || qData.structure?.kind || 'MCQ').toUpperCase();
        const rawQueryText =
            qData?.structure?.query?.text ||
            qData?.structure?.query?.media?.[0]?.text ||
            qData?.query?.text ||
            qData?.question ||
            '';
        const questionText = cleanDisplayText(rawQueryText);

        const rawOptions = Array.isArray(qData?.structure?.options)
            ? qData.structure.options
            : (Array.isArray(qData?.options) ? qData.options : []);

        const allOptions = rawOptions.map((opt, idx) => {
            const imgUrl = opt?.media?.[0]?.url || '';
            const rawText =
                opt?.text ||
                opt?.media?.[0]?.text ||
                opt?.value ||
                '';
            const text = cleanDisplayText(rawText) || (imgUrl ? `[Hình ảnh #${idx + 1}]` : '');
            return {
                index: idx,
                id: opt?._id || opt?.id || String(idx),
                text,
                norm: normalizeText(text),
                imgUrl: String(imgUrl || '')
            };
        });

        const ansField = qData?.structure?.answer !== undefined
            ? qData.structure.answer
            : qData?.answer;

        const correctIndices = [];
        const correctTexts = [];
        const correctImgUrls = [];

        if (type === 'BLANK' || type === 'FILL' || type === 'OPEN') {
            if (typeof ansField === 'number' && allOptions[ansField]?.text) {
                correctIndices.push(ansField);
                correctTexts.push(allOptions[ansField].text);
            } else if (Array.isArray(ansField) && ansField.length > 0) {
                for (const item of ansField) {
                    if (typeof item === 'number' && allOptions[item]?.text) {
                        correctIndices.push(item);
                        correctTexts.push(allOptions[item].text);
                    } else if (typeof item === 'string' && cleanDisplayText(item)) {
                        correctTexts.push(cleanDisplayText(item));
                    }
                }
            } else if (typeof ansField === 'string' && cleanDisplayText(ansField)) {
                correctTexts.push(cleanDisplayText(ansField));
            }

            if (correctTexts.length === 0 && allOptions.length > 0) {
                for (const opt of allOptions) {
                    if (opt.text) correctTexts.push(opt.text);
                }
            }
        } else {
            const rawAnswers = Array.isArray(ansField)
                ? ansField
                : (ansField !== undefined && ansField !== null ? [ansField] : []);

            for (const item of rawAnswers) {
                if (typeof item === 'number' && allOptions[item]) {
                    correctIndices.push(item);
                    if (allOptions[item].text) correctTexts.push(allOptions[item].text);
                    if (allOptions[item].imgUrl) correctImgUrls.push(allOptions[item].imgUrl);
                } else if (typeof item === 'string') {
                    const asNum = Number(item);
                    if (!Number.isNaN(asNum) && item.trim() !== '' && allOptions[asNum]) {
                        correctIndices.push(asNum);
                        if (allOptions[asNum].text) correctTexts.push(allOptions[asNum].text);
                        if (allOptions[asNum].imgUrl) correctImgUrls.push(allOptions[asNum].imgUrl);
                    } else {
                        const byId = allOptions.find((o) => String(o.id) === item);
                        if (byId) {
                            correctIndices.push(byId.index);
                            if (byId.text) correctTexts.push(byId.text);
                            if (byId.imgUrl) correctImgUrls.push(byId.imgUrl);
                        } else if (cleanDisplayText(item)) {
                            correctTexts.push(cleanDisplayText(item));
                        }
                    }
                }
            }
        }

        return {
            id,
            type,
            questionText,
            questionNorm: normalizeText(questionText),
            correctIndices: [...new Set(correctIndices)],
            correctTexts: [...new Set(correctTexts)],
            correctImgUrls: [...new Set(correctImgUrls)],
            allOptions
        };
    }

    function handleInterceptedPayload(url, payload) {
        if (!payload || typeof payload !== 'object') return;
        const urlStr = String(url || '');
        const matchesUrl = URL_PATTERNS.some((re) => re.test(urlStr));
        if (!matchesUrl && !isQuizPayload(payload)) return;

        const roomCandidate =
            payload?.data?.room ||
            payload?.room ||
            payload?.data?.game ||
            payload?.game ||
            payload?.data ||
            payload;

        const rawQuestions =
            roomCandidate?.questions ||
            payload?.data?.room?.questions ||
            payload?.room?.questions ||
            payload?.data?.game?.questions ||
            payload?.game?.questions ||
            payload?.data?.questions ||
            payload?.questions;

        const rawList = extractQuestionsMap(rawQuestions);
        if (rawList.length === 0) return;

        ROOM_DATA = roomCandidate;
        let addedCount = 0;

        rawList.forEach((qData, idx) => {
            const parsed = parseQuestionEntry(qData, idx);
            if (!QUESTIONS_BY_ID.has(parsed.id)) {
                addedCount++;
            }
            QUESTIONS_BY_ID.set(parsed.id, parsed);
        });

        QUESTIONS_LIST = Array.from(QUESTIONS_BY_ID.values());
        logInfo(`Captured ${QUESTIONS_LIST.length} questions (${addedCount} new) from ${urlStr || 'network'}`);

        if (shadow) {
            updateHeaderStats();
            showNotification(`Đã tải ${QUESTIONS_LIST.length} câu hỏi (${PROJECT_SHORT})`, 'success');
            lastSolvedSignature = '';
            scheduleSolve();
        }
    }

    // -------------------------------------------------------------------------
    // Network Interceptors (XHR & Fetch)
    // -------------------------------------------------------------------------
    function installNetworkInterceptors() {
        const OrigXHR = pageWin.XMLHttpRequest;
        if (OrigXHR && OrigXHR.prototype) {
            const origOpen = OrigXHR.prototype.open;
            const origSend = OrigXHR.prototype.send;

            OrigXHR.prototype.open = function (method, url) {
                this.__qkUrl = url ? String(url) : '';
                return origOpen.apply(this, arguments);
            };

            OrigXHR.prototype.send = function () {
                this.addEventListener('load', function () {
                    try {
                        const url = this.responseURL || this.__qkUrl || '';
                        const matchesUrl = URL_PATTERNS.some((re) => re.test(url));
                        if (!matchesUrl && this.responseType && this.responseType !== 'json' && this.responseType !== 'text') {
                            return;
                        }

                        let json = null;
                        if (this.responseType === 'json' && this.response && typeof this.response === 'object') {
                            json = this.response;
                        } else if ((this.responseType === '' || this.responseType === 'text') && typeof this.responseText === 'string') {
                            const txt = this.responseText.trim();
                            if (txt.startsWith('{') || txt.startsWith('[')) {
                                json = JSON.parse(txt);
                            }
                        }

                        if (json) {
                            handleInterceptedPayload(url, json);
                        }
                    } catch (_) {}
                });
                return origSend.apply(this, arguments);
            };
        }

        const origFetch = pageWin.fetch;
        if (typeof origFetch === 'function') {
            pageWin.fetch = function (input) {
                const reqUrl = typeof input === 'string'
                    ? input
                    : (input && typeof input.url === 'string' ? input.url : '');

                return origFetch.apply(this, arguments).then((response) => {
                    try {
                        const cloned = response.clone();
                        const ct = cloned.headers ? String(cloned.headers.get('content-type') || '') : '';
                        if (ct.includes('json') || URL_PATTERNS.some((re) => re.test(reqUrl))) {
                            cloned.text().then((txt) => {
                                try {
                                    const trimmed = txt.trim();
                                    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
                                        const json = JSON.parse(trimmed);
                                        handleInterceptedPayload(response.url || reqUrl, json);
                                    }
                                } catch (_) {}
                            }).catch(() => {});
                        }
                    } catch (_) {}
                    return response;
                });
            };
        }
    }

    // -------------------------------------------------------------------------
    // GM_xmlhttpRequest Wrapper (Bypasses Page CSP)
    // -------------------------------------------------------------------------
    function gmRequestJson({ method = 'GET', url, headers = {}, body = null, timeout = 20000 }) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method,
                url,
                headers,
                data: body ? JSON.stringify(body) : undefined,
                timeout,
                onload: (res) => {
                    try {
                        const data = res.responseText ? JSON.parse(res.responseText) : {};
                        if (res.status >= 200 && res.status < 300) {
                            resolve(data);
                        } else {
                            const errMsg = data?.error?.message || `HTTP ${res.status}`;
                            reject(new Error(errMsg));
                        }
                    } catch (err) {
                        reject(new Error(`Invalid JSON (HTTP ${res.status}): ${err.message}`));
                    }
                },
                onerror: () => reject(new Error('Network request failed')),
                ontimeout: () => reject(new Error('Request timed out'))
            });
        });
    }

    // -------------------------------------------------------------------------
    // DOM Question / Option Extraction & Highlighting
    // -------------------------------------------------------------------------
    function getDomQuestionText() {
        const selectors = [
            '[data-testid="question-container-text"]',
            '[data-testid="question-text"]',
            '[data-cy="question-text"]',
            '.question-text-color',
            '.query-text',
            '[class*="questionText"]',
            '[class*="question-text"]'
        ];

        for (const sel of selectors) {
            const el = document.querySelector(sel);
            if (el) {
                const txt = cleanDisplayText(el.textContent);
                if (txt) return txt;
            }
        }
        return '';
    }

    function getDomOptionButtons() {
        const selectors = [
            '[data-testid^="option-trigger-"]',
            '[data-testid^="option-"]',
            'button.option',
            '.option-inner',
            '.option',
            '[class*="option-card"]',
            '[role="option"]'
        ];

        const raw = [];
        for (const sel of selectors) {
            document.querySelectorAll(sel).forEach((el) => {
                if (!el || el.offsetParent === null) return;
                raw.push(el);
            });
        }

        const unique = [];
        for (const el of raw) {
            if (unique.includes(el)) continue;
            const hasCapturedAncestor = raw.some((other) => other !== el && other.contains(el));
            if (!hasCapturedAncestor) {
                unique.push(el);
            }
        }
        return unique;
    }

    function getOptionButtonText(btn) {
        if (!btn) return '';
        const clone = btn.cloneNode(true);
        clone.querySelectorAll('.quangkhoi-ans-badge').forEach((badge) => badge.remove());
        return cleanDisplayText(clone.textContent);
    }

    function getCurrentQuestionId() {
        const domQuestionText = getDomQuestionText();
        const matched = findMatchingQuestion(domQuestionText);
        return matched ? matched.id : null;
    }

    function findMatchingQuestion(domQuestionText) {
        const domNorm = normalizeText(domQuestionText);
        if (!domNorm || QUESTIONS_LIST.length === 0) return null;

        for (const q of QUESTIONS_LIST) {
            if (q.questionNorm && q.questionNorm === domNorm) {
                return q;
            }
        }

        let bestMatch = null;
        let bestScore = -1;
        for (const q of QUESTIONS_LIST) {
            if (!q.questionNorm || q.questionNorm.length < 3 || domNorm.length < 3) continue;
            if ((q.questionNorm && q.questionNorm.includes(domNorm)) || (domNorm && domNorm.includes(q.questionNorm))) {
                const score = Math.min(q.questionNorm.length, domNorm.length);
                if (score > bestScore) {
                    bestScore = score;
                    bestMatch = q;
                }
            }
        }
        return bestMatch;
    }

    function clearInjectedAnswers() {
        document.querySelectorAll('.quangkhoi-ans-badge').forEach((el) => el.remove());
        document.querySelectorAll('[data-quangkhoi-answer="true"]').forEach((el) => {
            el.removeAttribute('data-quangkhoi-answer');
            el.style.outline = '';
            el.style.outlineOffset = '';
            el.style.boxShadow = '';
        });
    }

    function applyHighlightToButton(btn) {
        if (!btn) return;
        const glow = hexToRgba(answerColor, 0.55);
        const badgeGlow = hexToRgba(answerColor, 0.45);

        btn.setAttribute('data-quangkhoi-answer', 'true');
        btn.style.outline = ansEnabled ? `3px solid ${answerColor}` : '';
        btn.style.outlineOffset = ansEnabled ? '-2px' : '';
        btn.style.boxShadow = ansEnabled ? `0 0 14px ${glow}` : '';

        if (!btn.querySelector('.quangkhoi-ans-badge')) {
            const badge = document.createElement('span');
            badge.className = 'quangkhoi-ans-badge';
            badge.textContent = '✓';
            badge.title = PROJECT_NAME;
            badge.style.cssText = [
                `display: ${ansEnabled ? 'inline-flex' : 'none'}`,
                'align-items: center',
                'justify-content: center',
                'min-width: 22px',
                'height: 22px',
                'padding: 0 6px',
                'margin-left: 8px',
                'border-radius: 999px',
                `background: ${answerColor}`,
                'color: #ffffff',
                'font-size: 12px',
                'font-weight: 800',
                'line-height: 1',
                `box-shadow: 0 2px 8px ${badgeGlow}`,
                'pointer-events: none',
                'z-index: 10'
            ].join('; ');
            btn.appendChild(badge);
        }
    }

    function toggleAllInjectedAnswers() {
        const glow = hexToRgba(answerColor, 0.55);
        const badgeGlow = hexToRgba(answerColor, 0.45);

        document.querySelectorAll('.quangkhoi-ans-badge').forEach((badge) => {
            badge.style.display = ansEnabled ? 'inline-flex' : 'none';
            badge.style.background = answerColor;
            badge.style.boxShadow = `0 2px 8px ${badgeGlow}`;
        });
        document.querySelectorAll('[data-quangkhoi-answer="true"]').forEach((el) => {
            el.style.outline = ansEnabled ? `3px solid ${answerColor}` : '';
            el.style.outlineOffset = ansEnabled ? '-2px' : '';
            el.style.boxShadow = ansEnabled ? `0 0 14px ${glow}` : '';
        });
    }

    function toggleAnswersEn() {
        toggleAllInjectedAnswers();
    }

    function highlightButtonsByTextsAndIndices(optionBtns, targetTexts, targetIndices, targetImgUrls = []) {
        if (!optionBtns || optionBtns.length === 0) return 0;

        const targetNorms = (targetTexts || []).map(normalizeText).filter(Boolean);
        const imgTargets = (targetImgUrls || []).filter(Boolean);
        let matchedCount = 0;

        if (targetNorms.length > 0) {
            for (const btn of optionBtns) {
                const btnNorm = normalizeText(getOptionButtonText(btn));
                if (!btnNorm) continue;

                const isMatch = targetNorms.some((tNorm) =>
                    btnNorm === tNorm ||
                    (btnNorm.length >= 2 && tNorm.length >= 2 && (btnNorm.includes(tNorm) || tNorm.includes(btnNorm)))
                );

                if (isMatch) {
                    applyHighlightToButton(btn);
                    matchedCount++;
                }
            }
        }

        if (matchedCount === 0 && imgTargets.length > 0) {
            for (const btn of optionBtns) {
                const imgs = btn.querySelectorAll('img');
                for (const img of imgs) {
                    const src = img.getAttribute('src') || '';
                    if (src && imgTargets.some((tUrl) => src.includes(tUrl) || tUrl.includes(src))) {
                        applyHighlightToButton(btn);
                        matchedCount++;
                        break;
                    }
                }
            }
        }

        if (matchedCount === 0 && Array.isArray(targetIndices) && targetIndices.length > 0) {
            for (const idx of targetIndices) {
                if (typeof idx === 'number' && optionBtns[idx]) {
                    applyHighlightToButton(optionBtns[idx]);
                    matchedCount++;
                }
            }
        }

        return matchedCount;
    }

    function highlightCorrectAnswers(entry) {
        clearInjectedAnswers();
        const optionBtns = getDomOptionButtons();

        if (entry.type === 'BLANK' || entry.type === 'FILL' || entry.type === 'OPEN') {
            renderAnswersMenu(entry.questionText, entry.correctTexts, 'DB', entry.id);
            return;
        }

        highlightButtonsByTextsAndIndices(
            optionBtns,
            entry.correctTexts,
            entry.correctIndices,
            entry.correctImgUrls
        );
        renderAnswersMenu(entry.questionText, entry.correctTexts, 'DB', entry.id);
    }

    // -------------------------------------------------------------------------
    // Multi-API Solver & Testing
    // -------------------------------------------------------------------------
    function setAiIndicatorColor(colorOrEl, maybeColor) {
        const dot = (typeof colorOrEl === 'object' && colorOrEl !== null)
            ? colorOrEl
            : (shadow ? shadow.querySelector('#main-ai-indicator') : null);
        const color = (typeof colorOrEl === 'string') ? colorOrEl : maybeColor;
        if (dot && color) {
            dot.style.backgroundColor = color;
            dot.style.boxShadow = color === '#39be44'
                ? '0 0 8px rgba(57, 190, 68, 0.85)'
                : (color === 'orange'
                    ? '0 0 8px rgba(255, 165, 0, 0.85)'
                    : (color === '#e53935' ? '0 0 8px rgba(229, 57, 53, 0.85)' : 'none'));
        }
    }

    function refreshAiIndicatorDefault() {
        const active = getActiveApiProfile();
        if (!aiEnabled) {
            setAiIndicatorColor('gray');
        } else if (!active || !active.key || active.status === 'err') {
            setAiIndicatorColor('#e53935');
        } else {
            setAiIndicatorColor('#39be44');
        }
    }

    async function callAiProvider(provider, key, promptText) {
        if (provider === 'openai') {
            const data = await gmRequestJson({
                method: 'POST',
                url: 'https://api.openai.com/v1/chat/completions',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${key}`
                },
                body: {
                    model: 'gpt-4o-mini',
                    temperature: 0.1,
                    messages: [
                        {
                            role: 'system',
                            content: 'You are a concise quiz solver. Reply strictly with valid JSON: {"indices":[0],"answers":["exact option text"]}.'
                        },
                        {
                            role: 'user',
                            content: promptText
                        }
                    ]
                }
            });
            return data?.choices?.[0]?.message?.content || '';
        }

        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${encodeURIComponent(key)}`;
        const data = await gmRequestJson({
            method: 'POST',
            url: endpoint,
            headers: {
                'Content-Type': 'application/json'
            },
            body: {
                contents: [{ parts: [{ text: promptText }] }],
                generationConfig: { temperature: 0.1 }
            }
        });
        return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    }

    async function callAiWithMultiFallback(promptText) {
        const active = getActiveApiProfile();
        if (!active || !active.key) {
            throw new Error('Chưa có API key nào được cấu hình');
        }

        const ordered = autoFallbackApi
            ? [active, ...apiProfiles.filter((p) => p.id !== active.id)]
            : [active];

        let lastErr = null;
        for (const profile of ordered) {
            try {
                const raw = await callAiProvider(profile.provider, profile.key, promptText);
                if (!raw) throw new Error('API trả về rỗng');

                profile.status = 'ok';
                if (profile.id !== activeApiId) {
                    activeApiId = profile.id;
                    showNotification(`Đã tự chuyển sang API "${profile.name}"`, 'info');
                }
                saveApiProfiles();
                renderApiProfiles();
                return { raw, profile };
            } catch (err) {
                lastErr = err;
                profile.status = 'err';
                saveApiProfiles();
                renderApiProfiles();
            }
        }
        throw lastErr || new Error('Tất cả API key đều thất bại');
    }

    function parseAiJsonResponse(rawText) {
        const cleaned = String(rawText || '')
            .replace(/```json/gi, '')
            .replace(/```/g, '')
            .trim();

        const startIdx = cleaned.indexOf('{');
        const endIdx = cleaned.lastIndexOf('}');
        if (startIdx !== -1 && endIdx !== -1 && endIdx >= startIdx) {
            return JSON.parse(cleaned.slice(startIdx, endIdx + 1));
        }
        return JSON.parse(cleaned);
    }

    async function testApi(targetProfileId = null) {
        if (!shadow) return;
        const profile = targetProfileId
            ? apiProfiles.find((p) => p.id === targetProfileId)
            : getActiveApiProfile();

        if (!profile || !profile.key) {
            setAiIndicatorColor('#e53935');
            showNotification('Chưa chọn hoặc chưa thêm API key nào.', 'error');
            return;
        }

        profile.status = 'testing';
        renderApiProfiles();
        setAiIndicatorColor('orange');

        try {
            const raw = await callAiProvider(
                profile.provider,
                profile.key,
                'Reply strictly with JSON: {"ok":true}'
            );
            if (!raw) throw new Error('API trả về rỗng');
            profile.status = 'ok';
            saveApiProfiles();
            renderApiProfiles();
            refreshAiIndicatorDefault();
            showNotification(`API "${profile.name}" (${profile.provider.toUpperCase()}) OK!`, 'success');
        } catch (err) {
            profile.status = 'err';
            saveApiProfiles();
            renderApiProfiles();
            setAiIndicatorColor('#e53935');
            showNotification(`API "${profile.name}" lỗi: ${err.message}`, 'error');
        }
    }

    async function highlightCorrectAnswersAI(domQuestionText, optionBtns) {
        const active = getActiveApiProfile();
        if (!aiEnabled || !active || !active.key || !domQuestionText) return;

        const optionTexts = optionBtns.map((btn) => getOptionButtonText(btn));
        const cacheKey = `${normalizeText(domQuestionText)}||${optionTexts.map(normalizeText).join('|')}`;

        if (AI_CACHE.has(cacheKey)) {
            const cached = AI_CACHE.get(cacheKey);
            if (cached && cached.pending) return;
            if (cached && !cached.error) {
                clearInjectedAnswers();
                highlightButtonsByTextsAndIndices(optionBtns, cached.answers, cached.indices);
                renderAnswersMenu(domQuestionText, cached.answers, 'AI', null);
            }
            return;
        }

        AI_CACHE.set(cacheKey, { pending: true });
        setAiIndicatorColor('orange');
        renderAnswersMenu(domQuestionText, ['Đang hỏi AI...'], 'AI', null);

        const promptLines = [
            'Solve this quiz question accurately.',
            `Question: ${domQuestionText}`,
            optionTexts.length > 0
                ? 'Options:\n' + optionTexts.map((t, i) => `${i}: ${t}`).join('\n')
                : 'No multiple choice options (fill-in-the-blank/short answer).',
            'Return ONLY valid JSON in the exact shape: {"indices":[0],"answers":["exact answer text"]}'
        ];

        try {
            const { raw, profile } = await callAiWithMultiFallback(promptLines.join('\n\n'));
            const parsed = parseAiJsonResponse(raw);
            const indices = Array.isArray(parsed.indices)
                ? parsed.indices.map(Number).filter((n) => !Number.isNaN(n))
                : [];
            const answers = Array.isArray(parsed.answers)
                ? parsed.answers.map(cleanDisplayText).filter(Boolean)
                : [];

            const finalAnswers = answers.length > 0
                ? answers
                : indices.map((i) => optionTexts[i]).filter(Boolean);

            AI_CACHE.set(cacheKey, { indices, answers: finalAnswers });
            setAiIndicatorColor('#39be44');

            if (normalizeText(getDomQuestionText()) === normalizeText(domQuestionText)) {
                const liveBtns = getDomOptionButtons();
                clearInjectedAnswers();
                highlightButtonsByTextsAndIndices(liveBtns, finalAnswers, indices);
                renderAnswersMenu(domQuestionText, finalAnswers, `AI • ${profile.name}`, null);
            }
        } catch (err) {
            AI_CACHE.set(cacheKey, { error: err.message });
            setAiIndicatorColor('#e53935');
            logWarn('AI solve failed:', err.message);
            showNotification(`AI lỗi: ${err.message}`, 'error');
            renderAnswersMenu(domQuestionText, [`Lỗi AI: ${err.message}`], 'ERR', null);
        }
    }

    // -------------------------------------------------------------------------
    // Main Quiz Solver Loop & Observer
    // -------------------------------------------------------------------------
    function startQuizSolver() {
        if (!shadow) return;

        const domQuestionText = getDomQuestionText();
        const optionBtns = getDomOptionButtons();
        const sig = `${normalizeText(domQuestionText)}::${optionBtns.map(getOptionButtonText).join('|')}::${QUESTIONS_LIST.length}`;

        if (!domQuestionText && QUESTIONS_LIST.length === 0) {
            renderAnswersMenu('', [], '', null);
            return;
        }

        if (domQuestionText) {
            const matched = findMatchingQuestion(domQuestionText);
            if (matched) {
                if (sig !== lastSolvedSignature || document.querySelectorAll('.quangkhoi-ans-badge').length === 0) {
                    lastSolvedSignature = sig;
                    highlightCorrectAnswers(matched);
                }
                return;
            }

            if (aiEnabled && getActiveApiProfile()) {
                if (sig !== lastSolvedSignature) {
                    lastSolvedSignature = sig;
                    highlightCorrectAnswersAI(domQuestionText, optionBtns);
                }
                return;
            }
        }

        if (sig !== lastSolvedSignature) {
            lastSolvedSignature = sig;
            renderAnswersMenu(domQuestionText, [], domQuestionText ? 'MISS' : '', null);
        }
    }

    function scheduleSolve() {
        if (observerTimer) clearTimeout(observerTimer);
        observerTimer = setTimeout(() => {
            startQuizSolver();
        }, 150);
    }

    function setupDomObserver() {
        const target = document.body || document.documentElement;
        if (!target) return;

        const observer = new MutationObserver(() => {
            scheduleSolve();
        });

        observer.observe(target, {
            childList: true,
            subtree: true
        });
    }

    // -------------------------------------------------------------------------
    // UI Helpers (Theme Colors, Logo, Notifications, Multi-API UI)
    // -------------------------------------------------------------------------
    function verifyBackgroundColor() {
        try {
            const el = document.querySelector('.test-theme-waiting') || document.body;
            if (!el) return null;
            return pageWin.getComputedStyle(el).backgroundColor || null;
        } catch (_) {
            return null;
        }
    }

    function showNotification(message, type = 'info') {
        if (!notificationsEnabled || !shadow) return;

        let container = shadow.querySelector('#toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'toast-container';
            shadow.appendChild(container);
        }

        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.textContent = message;
        container.appendChild(toast);

        setTimeout(() => {
            toast.classList.add('fade-out');
            setTimeout(() => toast.remove(), 240);
        }, 2500);
    }

    function updateHeaderStats() {
        if (!shadow) return;
        const countBadge = shadow.querySelector('#q-count-badge');
        if (countBadge) {
            countBadge.textContent = `${QUESTIONS_LIST.length} câu`;
        }
    }

    function applyLogoToElement(containerEl, url) {
        if (!containerEl) return;
        containerEl.innerHTML = '';

        const validUrl = sanitizeImageUrl(url);
        if (!validUrl) {
            const span = document.createElement('span');
            span.className = 'logo-fallback';
            span.textContent = 'QK';
            containerEl.appendChild(span);
            return;
        }

        const img = document.createElement('img');
        img.src = validUrl;
        img.alt = 'Logo';
        img.referrerPolicy = 'no-referrer';
        img.className = 'logo-img';
        img.onerror = () => {
            containerEl.innerHTML = '<span class="logo-fallback">QK</span>';
        };
        containerEl.appendChild(img);
    }

    function updateLogoEverywhere(rawUrl, notifyOnSave = false) {
        const trimmed = String(rawUrl || '').trim();
        const cleaned = trimmed ? sanitizeImageUrl(trimmed) : DEFAULT_LOGO_URL;

        if (trimmed && !cleaned) {
            if (notifyOnSave) {
                showNotification('Link ảnh không hợp lệ (cần https://, http:// hoặc data:image/).', 'error');
            }
            return;
        }

        logoUrl = cleaned;
        GM_setValue('logoUrl', logoUrl);

        if (shadow) {
            applyLogoToElement(shadow.querySelector('#header-logo-pill'), logoUrl);
            applyLogoToElement(shadow.querySelector('#settings-logo-preview'), logoUrl);
        }

        if (notifyOnSave) {
            showNotification(
                logoUrl === DEFAULT_LOGO_URL ? 'Đã đặt lại Logo mặc định!' : 'Đã lưu Logo mới!',
                'success'
            );
        }
    }

    function applyAnswerColorTheme(newColor) {
        answerColor = sanitizeHexColor(newColor, DEFAULT_ANSWER_COLOR);
        GM_setValue('answerColor', answerColor);

        if (shadow) {
            const card = shadow.querySelector('#main-card');
            if (card) {
                card.style.setProperty('--ans-color', answerColor);
                card.style.setProperty('--ans-soft', hexToRgba(answerColor, 0.16));
                card.style.setProperty('--ans-border', hexToRgba(answerColor, 0.36));
                card.style.setProperty('--ans-glow', hexToRgba(answerColor, 0.45));
            }
            const picker = shadow.querySelector('#answer-color-picker');
            if (picker && picker.value.toLowerCase() !== answerColor) {
                picker.value = answerColor;
            }
            const hexBadge = shadow.querySelector('#answer-color-hex');
            if (hexBadge) {
                hexBadge.textContent = answerColor.toUpperCase();
            }
            shadow.querySelectorAll('.ans-swatch').forEach((sw) => {
                sw.classList.toggle('active', sw.dataset.color.toLowerCase() === answerColor);
            });
        }

        toggleAllInjectedAnswers();
    }

    function applyUiThemeColors(newAccent, newBg) {
        uiAccentColor = sanitizeHexColor(newAccent ?? uiAccentColor, DEFAULT_UI_ACCENT_COLOR);
        uiBgColor = sanitizeHexColor(newBg ?? uiBgColor, DEFAULT_UI_BG_COLOR);

        GM_setValue('uiAccentColor', uiAccentColor);
        GM_setValue('uiBgColor', uiBgColor);

        if (shadow) {
            const card = shadow.querySelector('#main-card');
            if (card) {
                const bgBottom = shadeHexColor(uiBgColor, -10);
                card.style.setProperty('--ui-accent', uiAccentColor);
                card.style.setProperty('--ui-accent-dark', shadeHexColor(uiAccentColor, -24));
                card.style.setProperty('--ui-accent-soft', hexToRgba(uiAccentColor, 0.18));
                card.style.setProperty('--ui-accent-border', hexToRgba(uiAccentColor, 0.44));
                card.style.setProperty('--ui-accent-glow', hexToRgba(uiAccentColor, 0.42));
                card.style.setProperty('--ui-bg-top', hexToRgba(uiBgColor, 0.94));
                card.style.setProperty('--ui-bg-bottom', hexToRgba(bgBottom, 0.97));
            }

            const accentPicker = shadow.querySelector('#ui-accent-picker');
            if (accentPicker && accentPicker.value.toLowerCase() !== uiAccentColor) {
                accentPicker.value = uiAccentColor;
            }
            const accentHex = shadow.querySelector('#ui-accent-hex');
            if (accentHex) accentHex.textContent = uiAccentColor.toUpperCase();

            const bgPicker = shadow.querySelector('#ui-bg-picker');
            if (bgPicker && bgPicker.value.toLowerCase() !== uiBgColor) {
                bgPicker.value = uiBgColor;
            }
            const bgHex = shadow.querySelector('#ui-bg-hex');
            if (bgHex) bgHex.textContent = uiBgColor.toUpperCase();

            shadow.querySelectorAll('.accent-swatch').forEach((sw) => {
                sw.classList.toggle('active', sw.dataset.color.toLowerCase() === uiAccentColor);
            });
            shadow.querySelectorAll('.bg-swatch').forEach((sw) => {
                sw.classList.toggle('active', sw.dataset.color.toLowerCase() === uiBgColor);
            });
        }
    }

    function renderApiProfiles() {
        if (!shadow) return;
        const listEl = shadow.querySelector('#api-profiles-list');
        const countEl = shadow.querySelector('#api-count-label');
        if (!listEl) return;

        if (countEl) {
            countEl.textContent = `${apiProfiles.length} API đã lưu`;
        }

        if (apiProfiles.length === 0) {
            listEl.innerHTML = `<div class="empty-api">Chưa có API nào. Thêm API ở bên dưới để bật AI Mode.</div>`;
            return;
        }

        listEl.innerHTML = apiProfiles.map((p) => {
            const isActive = p.id === activeApiId;
            const statusText = p.status === 'ok'
                ? 'OK'
                : (p.status === 'err' ? 'Lỗi' : (p.status === 'testing' ? 'Đang test...' : 'Chưa test'));
            const statusClass = p.status === 'ok'
                ? 'ok'
                : (p.status === 'err' ? 'err' : (p.status === 'testing' ? 'warn' : 'idle'));

            return `
                <div class="api-item ${isActive ? 'active' : ''}" data-id="${escapeHtml(p.id)}">
                    <div class="api-item-top">
                        <div class="api-title-wrap">
                            <span class="api-name">${escapeHtml(p.name)}</span>
                            <span class="provider-tag ${p.provider}">${escapeHtml(p.provider.toUpperCase())}</span>
                        </div>
                        <span class="api-status-dot ${statusClass}">${escapeHtml(statusText)}</span>
                    </div>
                    <div class="api-item-bottom">
                        <span class="api-key-mask">${escapeHtml(maskKey(p.key))}</span>
                        <div class="api-actions">
                            <button type="button" class="xs-btn use-api-btn ${isActive ? 'is-active' : ''}" data-id="${escapeHtml(p.id)}">
                                ${isActive ? 'Đang dùng' : 'Dùng'}
                            </button>
                            <button type="button" class="xs-btn test-one-btn" data-id="${escapeHtml(p.id)}">Test</button>
                            <button type="button" class="xs-btn del-api-btn" data-id="${escapeHtml(p.id)}" title="Xóa API">✕</button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        listEl.querySelectorAll('.use-api-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-id');
                if (id && id !== activeApiId) {
                    activeApiId = id;
                    saveApiProfiles();
                    renderApiProfiles();
                    refreshAiIndicatorDefault();
                    const p = getActiveApiProfile();
                    if (p) showNotification(`Đang dùng API "${p.name}"`, 'success');
                }
            });
        });

        listEl.querySelectorAll('.test-one-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                testApi(btn.getAttribute('data-id'));
            });
        });

        listEl.querySelectorAll('.del-api-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-id');
                const target = apiProfiles.find((p) => p.id === id);
                apiProfiles = apiProfiles.filter((p) => p.id !== id);
                if (activeApiId === id) {
                    activeApiId = apiProfiles[0] ? apiProfiles[0].id : '';
                }
                saveApiProfiles();
                renderApiProfiles();
                refreshAiIndicatorDefault();
                if (target) showNotification(`Đã xóa API "${target.name}"`, 'info');
            });
        });
    }

    function renderAnswersMenu(questionText, answers, sourceTag, matchedId) {
        if (!shadow) return;

        if (questionText !== undefined) {
            currentSolvedState = {
                questionText: questionText || '',
                answers: Array.isArray(answers) ? answers : [],
                sourceTag: sourceTag || '',
                matchedId: matchedId || null
            };
        }

        updateHeaderStats();

        const currentBox = shadow.querySelector('#current-answer-box');
        const bankBox = shadow.querySelector('#question-bank-list');
        if (!currentBox || !bankBox) return;

        if (!currentSolvedState.questionText && currentSolvedState.answers.length === 0) {
            currentBox.innerHTML = `
                <div class="answer-item current empty">
                    <div class="badge-row">
                        <span class="src-badge idle">WAITING</span>
                        <span class="subtextT">${escapeHtml(PROJECT_SHORT)}</span>
                    </div>
                    <div class="text">Đang chờ vào câu hỏi...</div>
                    <div class="subtextT">Vào trận để tự động bắt đáp án hoặc bật AI Mode.</div>
                </div>
            `;
        } else {
            const ansPills = currentSolvedState.answers.length > 0
                ? currentSolvedState.answers.map((a) => `
                    <button type="button" class="ans-pill copyable" data-copy="${escapeHtml(a)}" title="Click để copy">
                        <span>✓ ${escapeHtml(a)}</span>
                        <span class="copy-hint">Copy</span>
                    </button>
                `).join('')
                : `<div class="subtextT">${currentSolvedState.sourceTag === 'MISS' ? 'Chưa thấy câu này trong DB — hãy bật AI Mode nếu cần.' : 'Chưa có dữ liệu đáp án.'}</div>`;

            const badgeClass = String(currentSolvedState.sourceTag).startsWith('AI')
                ? 'ai'
                : (currentSolvedState.sourceTag === 'ERR' || currentSolvedState.sourceTag === 'MISS' ? 'warn' : 'db');

            currentBox.innerHTML = `
                <div class="answer-item current">
                    <div class="badge-row">
                        <span class="src-badge ${badgeClass}">${escapeHtml(currentSolvedState.sourceTag || 'ACTIVE')}</span>
                        <span class="subtextT">Câu hiện tại</span>
                    </div>
                    <div class="text">${escapeHtml(currentSolvedState.questionText || 'Câu hỏi hiện tại')}</div>
                    <div class="ans-group">${ansPills}</div>
                </div>
            `;
        }

        if (QUESTIONS_LIST.length === 0) {
            bankBox.innerHTML = '';
        } else {
            const qNorm = normalizeText(searchQuery);
            const filtered = qNorm
                ? QUESTIONS_LIST.filter((q) =>
                    q.questionNorm.includes(qNorm) ||
                    q.correctTexts.some((t) => normalizeText(t).includes(qNorm))
                )
                : QUESTIONS_LIST;

            if (filtered.length === 0) {
                bankBox.innerHTML = `<div class="subtextT" style="padding:8px 2px;">Không tìm thấy câu hỏi phù hợp "${escapeHtml(searchQuery)}".</div>`;
            } else {
                bankBox.innerHTML = filtered.slice(0, 60).map((q) => {
                    const idx = QUESTIONS_LIST.indexOf(q) + 1;
                    const isCurrent = currentSolvedState.matchedId && q.id === currentSolvedState.matchedId;
                    const ansText = q.correctTexts.length > 0 ? q.correctTexts.join(' | ') : '(Không rõ đáp án)';
                    return `
                        <div class="answer-item ${isCurrent ? 'highlight-bank' : ''}">
                            <div class="badge-row">
                                <span class="src-badge">#${idx} • ${escapeHtml(q.type)}</span>
                                <span class="subtextT">${isCurrent ? 'Đang mở' : ''}</span>
                            </div>
                            <div class="text">${escapeHtml(q.questionText || 'Câu hỏi không có text')}</div>
                            <div class="ans-group">
                                <button type="button" class="ans-pill copyable" data-copy="${escapeHtml(ansText)}" title="Click để copy">
                                    <span>${escapeHtml(ansText)}</span>
                                    <span class="copy-hint">Copy</span>
                                </button>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }

        shadow.querySelectorAll('.ans-pill.copyable').forEach((btn) => {
            btn.addEventListener('click', () => {
                copyTextToClipboard(btn.getAttribute('data-copy') || '');
            });
        });
    }

    function toggleUiVisibility() {
        if (!hostEl) return;
        uiVisible = !uiVisible;
        hostEl.style.display = uiVisible ? 'block' : 'none';
    }

    function setupToggleControls() {
        // 1. PC: Single Ctrl press-and-release (never triggers on Ctrl+C / Ctrl+V / combos)
        let ctrlAlone = false;

        pageWin.addEventListener('keydown', (e) => {
            if (e.key === 'Control' && !e.altKey && !e.shiftKey && !e.metaKey && !e.repeat) {
                ctrlAlone = true;
            } else {
                ctrlAlone = false;
            }
        }, true);

        pageWin.addEventListener('keyup', (e) => {
            if (e.key === 'Control' && ctrlAlone) {
                ctrlAlone = false;
                toggleUiVisibility();
            } else if (e.key !== 'Control') {
                ctrlAlone = false;
            }
        }, true);

        pageWin.addEventListener('mousedown', () => {
            ctrlAlone = false;
        }, true);

        pageWin.addEventListener('blur', () => {
            ctrlAlone = false;
        }, true);

        // 2. Mobile: Simultaneous 3-finger touch tap (<= 500ms, <= 25px travel)
        let threeFingerActive = false;
        let threeFingerStartTime = 0;
        let startPoints = new Map();

        pageWin.addEventListener('touchstart', (e) => {
            if (e.touches.length === 3) {
                threeFingerActive = true;
                threeFingerStartTime = Date.now();
                startPoints = new Map();
                for (let i = 0; i < e.touches.length; i++) {
                    const t = e.touches[i];
                    startPoints.set(t.identifier, { x: t.clientX, y: t.clientY });
                }
            } else if (e.touches.length > 3) {
                threeFingerActive = false;
            }
        }, { passive: true, capture: true });

        pageWin.addEventListener('touchmove', (e) => {
            if (!threeFingerActive) return;
            for (let i = 0; i < e.touches.length; i++) {
                const t = e.touches[i];
                const start = startPoints.get(t.identifier);
                if (start) {
                    const dx = t.clientX - start.x;
                    const dy = t.clientY - start.y;
                    if (Math.hypot(dx, dy) > 25) {
                        threeFingerActive = false;
                        break;
                    }
                }
            }
        }, { passive: true, capture: true });

        pageWin.addEventListener('touchend', (e) => {
            if (!threeFingerActive) return;
            if (e.touches.length === 0) {
                const elapsed = Date.now() - threeFingerStartTime;
                threeFingerActive = false;
                if (elapsed <= 500) {
                    toggleUiVisibility();
                }
            }
        }, { passive: true, capture: true });

        pageWin.addEventListener('touchcancel', () => {
            threeFingerActive = false;
        }, { passive: true, capture: true });
    }

    function setupDragBehavior(dragHandle) {
        if (!dragHandle || !hostEl) return;
        let dragging = false;
        let moved = false;
        let startX = 0;
        let startY = 0;
        let origLeft = 0;
        let origTop = 0;

        dragHandle.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button')) return;
            dragging = true;
            moved = false;
            const rect = hostEl.getBoundingClientRect();
            startX = e.clientX;
            startY = e.clientY;
            origLeft = rect.left;
            origTop = rect.top;
            dragHandle.setPointerCapture(e.pointerId);
        });

        dragHandle.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            if (!moved && Math.hypot(dx, dy) > 4) {
                moved = true;
            }
            if (!moved) return;

            const maxLeft = Math.max(8, window.innerWidth - hostEl.offsetWidth - 8);
            const maxTop = Math.max(8, window.innerHeight - 54);
            const nextLeft = Math.min(maxLeft, Math.max(8, origLeft + dx));
            const nextTop = Math.min(maxTop, Math.max(8, origTop + dy));

            hostEl.style.left = `${nextLeft}px`;
            hostEl.style.top = `${nextTop}px`;
            hostEl.style.right = 'auto';
        });

        const endDrag = () => {
            if (!dragging) return;
            dragging = false;
            if (moved) {
                const rect = hostEl.getBoundingClientRect();
                GM_setValue('uiPos', { left: rect.left, top: rect.top });
            }
        };

        dragHandle.addEventListener('pointerup', endDrag);
        dragHandle.addEventListener('pointercancel', endDrag);
    }

    function buildShadowUi() {
        if (hostEl) return;

        hostEl = document.createElement('div');
        hostEl.id = 'quangkhoi-helper-host';

        const posStyle = (savedPos && typeof savedPos.left === 'number' && typeof savedPos.top === 'number')
            ? `left: ${Math.max(8, Math.min(window.innerWidth - 60, savedPos.left))}px; top: ${Math.max(8, Math.min(window.innerHeight - 60, savedPos.top))}px;`
            : 'top: 16px; right: 16px;';

        hostEl.style.cssText = `position: fixed; ${posStyle} z-index: 2147483647; display: block;`;
        (document.body || document.documentElement).appendChild(hostEl);

        shadow = hostEl.attachShadow({ mode: 'open' });
        shadow.innerHTML = `
            <style>
                * {
                    box-sizing: border-box;
                    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                }
                .main {
                    --ans-color: ${answerColor};
                    --ans-soft: ${hexToRgba(answerColor, 0.16)};
                    --ans-border: ${hexToRgba(answerColor, 0.36)};
                    --ans-glow: ${hexToRgba(answerColor, 0.45)};

                    --ui-accent: ${uiAccentColor};
                    --ui-accent-dark: ${shadeHexColor(uiAccentColor, -24)};
                    --ui-accent-soft: ${hexToRgba(uiAccentColor, 0.18)};
                    --ui-accent-border: ${hexToRgba(uiAccentColor, 0.44)};
                    --ui-accent-glow: ${hexToRgba(uiAccentColor, 0.42)};
                    --ui-bg-top: ${hexToRgba(uiBgColor, 0.94)};
                    --ui-bg-bottom: ${hexToRgba(shadeHexColor(uiBgColor, -10), 0.97)};

                    width: 50px;
                    min-height: 50px;
                    background: linear-gradient(155deg, var(--ui-bg-top), var(--ui-bg-bottom));
                    color: #f3f6fc;
                    border: 1px solid rgba(255, 255, 255, 0.14);
                    border-radius: 17px;
                    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 255, 255, 0.1);
                    backdrop-filter: blur(18px);
                    -webkit-backdrop-filter: blur(18px);
                    overflow: hidden;
                    padding: 8px;
                    transition: width 0.25s cubic-bezier(0.22, 1, 0.36, 1), padding 0.22s ease, border-color 0.22s ease, box-shadow 0.22s ease, background 0.22s ease;
                }
                .main:hover,
                .main.pinned {
                    width: 378px;
                    padding: 13px;
                    border-color: var(--ui-accent-border);
                    box-shadow: 0 20px 48px rgba(0, 0, 0, 0.64), 0 0 24px var(--ui-accent-soft), inset 0 1px 0 rgba(255, 255, 255, 0.12);
                }
                .topbar {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    cursor: grab;
                    user-select: none;
                    touch-action: none;
                }
                .topbar:active {
                    cursor: grabbing;
                }
                .brand {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    min-width: 0;
                }
                .logo-pill {
                    width: 32px;
                    height: 32px;
                    border-radius: 11px;
                    background: linear-gradient(135deg, var(--ui-accent) 0%, var(--ui-accent-dark) 100%);
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    color: #ffffff;
                    font-weight: 800;
                    font-size: 12px;
                    letter-spacing: 0.4px;
                    box-shadow: 0 4px 14px var(--ui-accent-glow);
                    overflow: hidden;
                    flex-shrink: 0;
                    border: 1.5px solid rgba(255, 255, 255, 0.22);
                }
                .logo-img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                    display: block;
                }
                .logo-fallback {
                    line-height: 1;
                }
                .brand-text {
                    display: none;
                    flex-direction: column;
                    min-width: 0;
                }
                .main:hover .brand-text,
                .main.pinned .brand-text {
                    display: flex;
                }
                .brand-title {
                    font-size: 13px;
                    font-weight: 700;
                    color: #ffffff;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    letter-spacing: -0.1px;
                }
                .brand-sub {
                    font-size: 10.5px;
                    color: #93a1b9;
                }
                .header-actions {
                    display: none;
                    align-items: center;
                    gap: 6px;
                    flex-shrink: 0;
                }
                .main:hover .header-actions,
                .main.pinned .header-actions {
                    display: flex;
                }
                .q-count {
                    font-size: 10.5px;
                    font-weight: 700;
                    padding: 3px 8px;
                    border-radius: 999px;
                    background: var(--ui-accent-soft);
                    color: #ffffff;
                    border: 1px solid var(--ui-accent-border);
                }
                .icon-btn {
                    width: 27px;
                    height: 27px;
                    border-radius: 9px;
                    border: 1px solid rgba(255, 255, 255, 0.12);
                    background: rgba(255, 255, 255, 0.06);
                    color: #cbd5e1;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                    font-size: 12px;
                    transition: all 0.16s ease;
                }
                .icon-btn:hover {
                    background: rgba(255, 255, 255, 0.15);
                    color: #ffffff;
                }
                .icon-btn.active {
                    background: var(--ui-accent-soft);
                    border-color: var(--ui-accent);
                    color: #ffffff;
                }
                #main-ai-indicator {
                    width: 9px;
                    height: 9px;
                    border-radius: 50%;
                    background-color: gray;
                    flex-shrink: 0;
                    opacity: 0;
                    pointer-events: none;
                    transition: opacity 0.2s ease, background-color 0.2s ease;
                }
                .main:hover #main-ai-indicator,
                .main.pinned #main-ai-indicator {
                    opacity: 1;
                }
                .panel-body {
                    display: none;
                    margin-top: 12px;
                }
                .main:hover .panel-body,
                .main.pinned .panel-body {
                    display: block;
                }
                .tabs {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 6px;
                    padding: 4px;
                    border-radius: 12px;
                    background: rgba(255, 255, 255, 0.05);
                    border: 1px solid rgba(255, 255, 255, 0.06);
                    margin-bottom: 10px;
                }
                .tab-btn {
                    border: none;
                    border-radius: 9px;
                    padding: 7px 10px;
                    font-size: 12px;
                    font-weight: 600;
                    cursor: pointer;
                    background: transparent;
                    color: #9aa6be;
                    transition: all 0.18s ease;
                }
                .tab-btn:hover {
                    color: #ffffff;
                }
                .tab-btn.active {
                    background: linear-gradient(135deg, var(--ui-accent), var(--ui-accent-dark));
                    color: #ffffff;
                    box-shadow: 0 4px 12px var(--ui-accent-glow);
                }
                .answers_menu,
                .settings_menu {
                    display: none;
                }
                .answers_menu.active,
                .settings_menu.active {
                    display: block;
                }
                .answers-toolbar {
                    display: flex;
                    gap: 6px;
                    margin-bottom: 9px;
                }
                .search-input,
                .text-input,
                .select-input {
                    width: 100%;
                    padding: 7.5px 10px;
                    border-radius: 9px;
                    border: 1px solid rgba(255, 255, 255, 0.13);
                    background: rgba(0, 0, 0, 0.35);
                    color: #f8fafc;
                    font-size: 12px;
                    outline: none;
                    transition: border-color 0.15s ease, box-shadow 0.15s ease;
                }
                .search-input:focus,
                .text-input:focus,
                .select-input:focus {
                    border-color: var(--ui-accent);
                    box-shadow: 0 0 0 2px var(--ui-accent-soft);
                }
                .select-input option {
                    background: #141824;
                    color: #ffffff;
                }
                .mini-btn {
                    padding: 7px 10px;
                    border-radius: 9px;
                    border: 1px solid rgba(255, 255, 255, 0.13);
                    background: rgba(255, 255, 255, 0.07);
                    color: #e2e8f0;
                    font-size: 11.5px;
                    font-weight: 600;
                    cursor: pointer;
                    white-space: nowrap;
                    transition: all 0.15s ease;
                }
                .mini-btn:hover {
                    background: rgba(255, 255, 255, 0.15);
                    color: #ffffff;
                }
                .scroll-area {
                    max-height: 325px;
                    overflow-y: auto;
                    padding-right: 3px;
                }
                .scroll-area::-webkit-scrollbar {
                    width: 5px;
                }
                .scroll-area::-webkit-scrollbar-track {
                    background: transparent;
                }
                .scroll-area::-webkit-scrollbar-thumb {
                    background: rgba(255, 255, 255, 0.18);
                    border-radius: 999px;
                }
                .answer-item {
                    background: rgba(255, 255, 255, 0.045);
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    border-radius: 12px;
                    padding: 10px;
                    margin-bottom: 8px;
                    transition: border-color 0.18s ease;
                }
                .answer-item.current {
                    background: linear-gradient(160deg, var(--ans-soft), rgba(255, 255, 255, 0.03));
                    border-color: var(--ans-border);
                }
                .answer-item.highlight-bank {
                    border-color: var(--ans-color);
                }
                .answer-item .text {
                    font-size: 12.5px;
                    font-weight: 600;
                    color: #f8fafc;
                    opacity: 1;
                    line-height: 1.42;
                    margin-bottom: 7px;
                    word-break: break-word;
                }
                .subtextT {
                    font-size: 11px;
                    color: #94a3b8;
                    opacity: 1;
                }
                .badge-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    margin-bottom: 5px;
                }
                .src-badge {
                    font-size: 10px;
                    font-weight: 700;
                    padding: 2px 7px;
                    border-radius: 999px;
                    background: rgba(255, 255, 255, 0.1);
                    color: #cbd5e1;
                }
                .src-badge.db {
                    background: var(--ans-soft);
                    color: #ffffff;
                    border: 1px solid var(--ans-border);
                }
                .src-badge.ai {
                    background: var(--ui-accent-soft);
                    color: #ffffff;
                    border: 1px solid var(--ui-accent-border);
                }
                .src-badge.warn {
                    background: rgba(245, 158, 11, 0.22);
                    color: #fcd34d;
                }
                .ans-group {
                    display: flex;
                    flex-direction: column;
                    gap: 5px;
                }
                .ans-pill {
                    width: 100%;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    text-align: left;
                    background: var(--ans-soft);
                    border: 1px solid var(--ans-border);
                    border-left: 3px solid var(--ans-color);
                    padding: 6px 9px;
                    border-radius: 8px;
                    font-size: 12px;
                    font-weight: 500;
                    color: #f8fafc;
                    cursor: pointer;
                    word-break: break-word;
                    transition: transform 0.12s ease, filter 0.15s ease;
                }
                .ans-pill:hover {
                    filter: brightness(1.12);
                    transform: translateY(-1px);
                }
                .copy-hint {
                    font-size: 10px;
                    color: #cbd5e1;
                    opacity: 0.8;
                    flex-shrink: 0;
                }
                .setting-card {
                    background: rgba(255, 255, 255, 0.04);
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    border-radius: 12px;
                    padding: 6px 10px;
                    margin-bottom: 9px;
                }
                .card-title {
                    font-size: 11px;
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 0.5px;
                    color: #94a3b8;
                    margin: 3px 0 8px;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 6px;
                }
                .setting-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    padding: 7px 0;
                    font-size: 12.5px;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
                }
                .setting-row:last-child {
                    border-bottom: none;
                }
                .setting-label {
                    display: flex;
                    flex-direction: column;
                    gap: 1px;
                }
                .setting-desc {
                    font-size: 10.5px;
                    color: #8f9bb3;
                }
                .switch {
                    position: relative;
                    display: inline-block;
                    width: 38px;
                    height: 21px;
                    flex-shrink: 0;
                }
                .switch input {
                    opacity: 0;
                    width: 0;
                    height: 0;
                }
                .slider {
                    position: absolute;
                    cursor: pointer;
                    inset: 0;
                    background-color: rgba(255, 255, 255, 0.16);
                    border-radius: 999px;
                    transition: 0.2s ease;
                }
                .slider::before {
                    position: absolute;
                    content: "";
                    height: 15px;
                    width: 15px;
                    left: 3px;
                    bottom: 3px;
                    background-color: #ffffff;
                    border-radius: 50%;
                    transition: 0.2s ease;
                }
                .switch input:checked + .slider {
                    background-color: var(--ui-accent);
                    box-shadow: 0 0 10px var(--ui-accent-glow);
                }
                .switch input:checked + .slider::before {
                    transform: translateX(17px);
                }
                /* Color Customization UI */
                .color-section {
                    padding: 6px 0;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
                }
                .color-section:last-child {
                    border-bottom: none;
                    padding-bottom: 2px;
                }
                .color-sub-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    margin-bottom: 6px;
                    font-size: 11.5px;
                    color: #cbd5e1;
                    font-weight: 600;
                }
                .color-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                }
                .swatches {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    flex-wrap: wrap;
                }
                .color-swatch {
                    width: 20px;
                    height: 20px;
                    border-radius: 50%;
                    border: 2px solid rgba(255, 255, 255, 0.18);
                    cursor: pointer;
                    transition: transform 0.15s ease, border-color 0.15s ease;
                }
                .color-swatch:hover {
                    transform: scale(1.14);
                }
                .color-swatch.active {
                    border-color: #ffffff;
                    box-shadow: 0 0 8px rgba(255, 255, 255, 0.65);
                }
                .color-picker-wrap {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                }
                input[type="color"] {
                    width: 28px;
                    height: 24px;
                    padding: 0;
                    border: 1px solid rgba(255, 255, 255, 0.25);
                    border-radius: 6px;
                    background: transparent;
                    cursor: pointer;
                }
                .hex-chip {
                    font-size: 10px;
                    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
                    color: #cbd5e1;
                    background: rgba(255, 255, 255, 0.08);
                    padding: 2px 6px;
                    border-radius: 6px;
                }
                /* Custom Logo URL UI */
                .logo-config-row {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                }
                .logo-preview {
                    width: 36px;
                    height: 36px;
                    border-radius: 10px;
                    background: linear-gradient(135deg, var(--ui-accent), var(--ui-accent-dark));
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    color: #fff;
                    font-weight: 800;
                    font-size: 12px;
                    overflow: hidden;
                    flex-shrink: 0;
                    border: 1px solid rgba(255, 255, 255, 0.22);
                }
                /* Multi-API Profiles UI */
                .api-list {
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                    margin-bottom: 9px;
                }
                .empty-api {
                    font-size: 11px;
                    color: #8f9bb3;
                    padding: 8px;
                    border-radius: 8px;
                    background: rgba(255, 255, 255, 0.03);
                    text-align: center;
                }
                .api-item {
                    background: rgba(0, 0, 0, 0.32);
                    border: 1px solid rgba(255, 255, 255, 0.09);
                    border-radius: 10px;
                    padding: 8px;
                    transition: border-color 0.15s ease;
                }
                .api-item.active {
                    border-color: var(--ui-accent);
                    background: linear-gradient(135deg, var(--ui-accent-soft), rgba(0, 0, 0, 0.35));
                }
                .api-item-top,
                .api-item-bottom {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 6px;
                }
                .api-item-bottom {
                    margin-top: 6px;
                }
                .api-title-wrap {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    min-width: 0;
                }
                .api-name {
                    font-size: 12px;
                    font-weight: 600;
                    color: #f8fafc;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    max-width: 145px;
                }
                .provider-tag {
                    font-size: 9.5px;
                    font-weight: 700;
                    padding: 2px 6px;
                    border-radius: 999px;
                    background: rgba(59, 130, 246, 0.2);
                    color: #93c5fd;
                }
                .provider-tag.openai {
                    background: rgba(16, 185, 129, 0.2);
                    color: #6ee7b7;
                }
                .api-status-dot {
                    font-size: 10px;
                    font-weight: 600;
                    padding: 2px 6px;
                    border-radius: 999px;
                    background: rgba(255, 255, 255, 0.08);
                    color: #94a3b8;
                }
                .api-status-dot.ok {
                    background: rgba(57, 190, 68, 0.2);
                    color: #86efac;
                }
                .api-status-dot.err {
                    background: rgba(239, 68, 68, 0.2);
                    color: #fca5a5;
                }
                .api-status-dot.warn {
                    background: rgba(245, 158, 11, 0.2);
                    color: #fcd34d;
                }
                .api-key-mask {
                    font-size: 10.5px;
                    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
                    color: #94a3b8;
                }
                .api-actions {
                    display: flex;
                    align-items: center;
                    gap: 4px;
                }
                .xs-btn {
                    border: 1px solid rgba(255, 255, 255, 0.14);
                    background: rgba(255, 255, 255, 0.07);
                    color: #e2e8f0;
                    border-radius: 6px;
                    padding: 3px 7px;
                    font-size: 10.5px;
                    font-weight: 600;
                    cursor: pointer;
                }
                .xs-btn:hover {
                    background: rgba(255, 255, 255, 0.16);
                }
                .xs-btn.is-active {
                    background: var(--ui-accent);
                    border-color: var(--ui-accent);
                    color: #ffffff;
                }
                .xs-btn.del-api-btn:hover {
                    background: rgba(239, 68, 68, 0.35);
                    border-color: rgba(239, 68, 68, 0.6);
                }
                .add-api-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 6px;
                    margin-bottom: 6px;
                }
                .input-wrap {
                    display: flex;
                    gap: 6px;
                    margin-bottom: 7px;
                }
                .btn-row {
                    display: grid;
                    grid-template-columns: 1fr auto;
                    gap: 6px;
                }
                .btn-primary {
                    border: none;
                    border-radius: 9px;
                    padding: 8px 10px;
                    background: linear-gradient(135deg, var(--ui-accent), var(--ui-accent-dark));
                    color: #ffffff;
                    font-size: 12px;
                    font-weight: 600;
                    cursor: pointer;
                    box-shadow: 0 4px 12px var(--ui-accent-glow);
                    transition: filter 0.15s ease;
                }
                .btn-primary:hover {
                    filter: brightness(1.12);
                }
                .hint-box {
                    padding: 8px 10px;
                    border-radius: 10px;
                    background: rgba(255, 255, 255, 0.04);
                    border: 1px dashed rgba(255, 255, 255, 0.12);
                    font-size: 11px;
                    color: #94a3b8;
                    line-height: 1.5;
                }
                .footer-credit {
                    margin-top: 9px;
                    padding-top: 7px;
                    border-top: 1px solid rgba(255, 255, 255, 0.08);
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    font-size: 10.5px;
                    color: #8492ab;
                }
                #toast-container {
                    position: fixed;
                    bottom: 18px;
                    right: 18px;
                    display: flex;
                    flex-direction: column;
                    gap: 8px;
                    z-index: 2147483647;
                    pointer-events: none;
                }
                .toast {
                    background: var(--ui-bg-bottom);
                    color: #f8fafc;
                    padding: 9px 13px;
                    border-radius: 10px;
                    font-size: 12px;
                    border: 1px solid rgba(255, 255, 255, 0.12);
                    border-left: 4px solid var(--ui-accent);
                    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
                    backdrop-filter: blur(8px);
                    transition: opacity 0.24s ease;
                }
                .toast-success { border-left-color: var(--ans-color); }
                .toast-error { border-left-color: #e53935; }
                .toast.fade-out { opacity: 0; }
            </style>

            <div class="main" id="main-card">
                <div class="topbar" id="drag-handle" title="Kéo để di chuyển menu">
                    <div class="brand">
                        <span class="logo-pill" id="header-logo-pill"></span>
                        <div class="brand-text">
                            <span class="brand-title">Project Edit by quangkhoi</span>
                            <span class="brand-sub">v${SCRIPT_VERSION} • Quizizz / Wayground</span>
                        </div>
                    </div>
                    <div class="header-actions">
                        <span class="q-count" id="q-count-badge">0 câu</span>
                        <button type="button" class="icon-btn" id="pin-ui-btn" title="Ghim / Giữ mở menu">📌</button>
                    </div>
                    <span id="main-ai-indicator" title="AI Status"></span>
                </div>

                <div class="panel-body">
                    <div class="tabs">
                        <button type="button" class="tab-btn active" data-tab="answers">Đáp án</button>
                        <button type="button" class="tab-btn" data-tab="settings">Settings</button>
                    </div>

                    <div class="answers_menu active" id="answers-list">
                        <div class="answers-toolbar">
                            <input type="text" class="search-input" id="answer-search-input" placeholder="Tìm câu hỏi / đáp án..." />
                            <button type="button" class="mini-btn" id="rescan-btn">Quét lại</button>
                        </div>
                        <div class="scroll-area">
                            <div id="current-answer-box"></div>
                            <div id="question-bank-list"></div>
                        </div>
                    </div>

                    <div class="settings_menu" id="settings-panel">
                        <div class="scroll-area">
                            <div class="setting-card">
                                <div class="setting-row" id="show-answers-toggle">
                                    <div class="setting-label">
                                        <span>Show Answers</span>
                                        <span class="setting-desc">Tô viền &amp; gắn dấu ✓ lên đáp án đúng</span>
                                    </div>
                                    <label class="switch">
                                        <input type="checkbox" ${ansEnabled ? 'checked' : ''} />
                                        <span class="slider"></span>
                                    </label>
                                </div>
                                <div class="setting-row" id="ai-mode-toggle">
                                    <div class="setting-label">
                                        <span>AI Mode</span>
                                        <span class="setting-desc">Tự giải câu chưa có trong dữ liệu</span>
                                    </div>
                                    <label class="switch">
                                        <input type="checkbox" ${aiEnabled ? 'checked' : ''} />
                                        <span class="slider"></span>
                                    </label>
                                </div>
                                <div class="setting-row" id="notifications-toggle">
                                    <div class="setting-label">
                                        <span>Notifications</span>
                                        <span class="setting-desc">Hiện thông báo nổi ở góc màn hình</span>
                                    </div>
                                    <label class="switch">
                                        <input type="checkbox" ${notificationsEnabled ? 'checked' : ''} />
                                        <span class="slider"></span>
                                    </label>
                                </div>
                                <div class="setting-row" id="anticheat-toggle">
                                    <div class="setting-label">
                                        <span>Anti-Cheat Block</span>
                                        <span class="setting-desc">Chặn phát hiện chuyển tab / mất focus</span>
                                    </div>
                                    <label class="switch">
                                        <input type="checkbox" ${antiCheatEnabled ? 'checked' : ''} />
                                        <span class="slider"></span>
                                    </label>
                                </div>
                            </div>

                            <!-- UI Theme & Answer Colors -->
                            <div class="setting-card" style="padding: 9px 10px;">
                                <div class="card-title">
                                    <span>Tùy chỉnh màu sắc</span>
                                    <button type="button" class="xs-btn" id="reset-colors-btn">Mặc định</button>
                                </div>

                                <!-- UI Accent Color -->
                                <div class="color-section">
                                    <div class="color-sub-header">
                                        <span>Màu chủ đạo giao diện</span>
                                        <span class="hex-chip" id="ui-accent-hex">${escapeHtml(uiAccentColor.toUpperCase())}</span>
                                    </div>
                                    <div class="color-row">
                                        <div class="swatches">
                                            <button type="button" class="color-swatch accent-swatch" data-color="#39be44" style="background:#39be44;" title="Xanh lá"></button>
                                            <button type="button" class="color-swatch accent-swatch" data-color="#3b82f6" style="background:#3b82f6;" title="Xanh dương"></button>
                                            <button type="button" class="color-swatch accent-swatch" data-color="#8b5cf6" style="background:#8b5cf6;" title="Tím"></button>
                                            <button type="button" class="color-swatch accent-swatch" data-color="#ec4899" style="background:#ec4899;" title="Hồng"></button>
                                            <button type="button" class="color-swatch accent-swatch" data-color="#06b6d4" style="background:#06b6d4;" title="Cyan"></button>
                                            <button type="button" class="color-swatch accent-swatch" data-color="#f97316" style="background:#f97316;" title="Cam"></button>
                                        </div>
                                        <div class="color-picker-wrap">
                                            <input type="color" id="ui-accent-picker" value="${escapeHtml(uiAccentColor)}" title="Chọn màu chủ đạo UI" />
                                        </div>
                                    </div>
                                </div>

                                <!-- UI Background Color -->
                                <div class="color-section">
                                    <div class="color-sub-header">
                                        <span>Màu nền giao diện</span>
                                        <span class="hex-chip" id="ui-bg-hex">${escapeHtml(uiBgColor.toUpperCase())}</span>
                                    </div>
                                    <div class="color-row">
                                        <div class="swatches">
                                            <button type="button" class="color-swatch bg-swatch" data-color="#131723" style="background:#131723;" title="Midnight"></button>
                                            <button type="button" class="color-swatch bg-swatch" data-color="#09090b" style="background:#09090b;" title="Obsidian"></button>
                                            <button type="button" class="color-swatch bg-swatch" data-color="#16122e" style="background:#16122e;" title="Deep Indigo"></button>
                                            <button type="button" class="color-swatch bg-swatch" data-color="#0c1b2e" style="background:#0c1b2e;" title="Ocean Navy"></button>
                                            <button type="button" class="color-swatch bg-swatch" data-color="#0d1f18" style="background:#0d1f18;" title="Forest Dark"></button>
                                            <button type="button" class="color-swatch bg-swatch" data-color="#24101a" style="background:#24101a;" title="Wine Dark"></button>
                                        </div>
                                        <div class="color-picker-wrap">
                                            <input type="color" id="ui-bg-picker" value="${escapeHtml(uiBgColor)}" title="Chọn màu nền UI" />
                                        </div>
                                    </div>
                                </div>

                                <!-- Answer & Checkmark Color -->
                                <div class="color-section">
                                    <div class="color-sub-header">
                                        <span>Màu đáp án &amp; dấu tích ✓</span>
                                        <span class="hex-chip" id="answer-color-hex">${escapeHtml(answerColor.toUpperCase())}</span>
                                    </div>
                                    <div class="color-row">
                                        <div class="swatches">
                                            <button type="button" class="color-swatch ans-swatch" data-color="#39be44" style="background:#39be44;" title="Xanh lá"></button>
                                            <button type="button" class="color-swatch ans-swatch" data-color="#06b6d4" style="background:#06b6d4;" title="Cyan"></button>
                                            <button type="button" class="color-swatch ans-swatch" data-color="#3b82f6" style="background:#3b82f6;" title="Xanh dương"></button>
                                            <button type="button" class="color-swatch ans-swatch" data-color="#a855f7" style="background:#a855f7;" title="Tím"></button>
                                            <button type="button" class="color-swatch ans-swatch" data-color="#f59e0b" style="background:#f59e0b;" title="Vàng cam"></button>
                                            <button type="button" class="color-swatch ans-swatch" data-color="#ec4899" style="background:#ec4899;" title="Hồng"></button>
                                        </div>
                                        <div class="color-picker-wrap">
                                            <input type="color" id="answer-color-picker" value="${escapeHtml(answerColor)}" title="Chọn màu đáp án" />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <!-- Custom Logo URL (Auto-saved) -->
                            <div class="setting-card" style="padding: 9px 10px;">
                                <div class="card-title">
                                    <span>Logo Menu (Tự động lưu)</span>
                                    <button type="button" class="xs-btn" id="reset-logo-btn">Mặc định</button>
                                </div>
                                <div class="logo-config-row">
                                    <span class="logo-preview" id="settings-logo-preview"></span>
                                    <input type="text" class="text-input" id="logo-url-input" placeholder="Dán link ảnh logo (https://...)" value="${escapeHtml(logoUrl)}" />
                                </div>
                            </div>

                            <!-- Multi-API Key Manager -->
                            <div class="setting-card" style="padding: 9px 10px;">
                                <div class="card-title">
                                    <span>Quản lý nhiều API Key</span>
                                    <span id="api-count-label">${apiProfiles.length} API đã lưu</span>
                                </div>

                                <div class="api-list" id="api-profiles-list"></div>

                                <div class="setting-row" id="auto-fallback-toggle" style="padding: 5px 0 9px; margin-bottom: 8px;">
                                    <div class="setting-label">
                                        <span style="font-size:12px;">Tự đổi API khi lỗi / hết quota</span>
                                    </div>
                                    <label class="switch">
                                        <input type="checkbox" ${autoFallbackApi ? 'checked' : ''} />
                                        <span class="slider"></span>
                                    </label>
                                </div>

                                <div class="add-api-grid">
                                    <input type="text" class="text-input" id="new-api-name" placeholder="Tên API (VD: Key 1)" />
                                    <select class="select-input" id="new-api-provider">
                                        <option value="gemini">Gemini Flash Lite</option>
                                        <option value="openai">OpenAI GPT-4o-mini</option>
                                    </select>
                                </div>
                                <div class="input-wrap">
                                    <input type="password" class="text-input" id="new-api-key" placeholder="Dán API key mới..." />
                                    <button type="button" class="mini-btn" id="toggle-new-key-vis">Hiện</button>
                                </div>
                                <div class="btn-row">
                                    <button type="button" class="btn-primary" id="add-api-btn">+ Thêm &amp; Dùng API</button>
                                    <button type="button" class="mini-btn" id="clear-ai-cache-btn">Xóa Cache AI</button>
                                </div>
                            </div>

                            <div class="hint-box">
                                • <b>PC:</b> Nhấn-thả phím <b>Ctrl</b> đơn lẻ để Ẩn/Hiện UI.<br>
                                • <b>Mobile:</b> Chạm đồng thời <b>3 ngón tay</b> để Ẩn/Hiện UI.<br>
                                • Kéo thanh tiêu đề trên cùng để đổi vị trí menu.
                            </div>
                        </div>
                    </div>

                    <div class="footer-credit">
                        <span>${PROJECT_NAME}</span>
                        <span>v${SCRIPT_VERSION}</span>
                    </div>
                </div>
            </div>
        `;

        const mainCard = shadow.querySelector('#main-card');
        const pinBtn = shadow.querySelector('#pin-ui-btn');

        // Init Logo, UI Theme & Answer Color
        applyLogoToElement(shadow.querySelector('#header-logo-pill'), logoUrl);
        applyLogoToElement(shadow.querySelector('#settings-logo-preview'), logoUrl);
        applyUiThemeColors(uiAccentColor, uiBgColor);
        applyAnswerColorTheme(answerColor);
        renderApiProfiles();

        // Pin / Expand Toggle
        pinBtn.addEventListener('click', () => {
            uiPinned = !uiPinned;
            mainCard.classList.toggle('pinned', uiPinned);
            pinBtn.classList.toggle('active', uiPinned);
        });

        shadow.querySelector('#header-logo-pill').addEventListener('click', () => {
            if (window.matchMedia('(hover: none)').matches) {
                uiPinned = !uiPinned;
                mainCard.classList.toggle('pinned', uiPinned);
                pinBtn.classList.toggle('active', uiPinned);
            }
        });

        // Dragging
        setupDragBehavior(shadow.querySelector('#drag-handle'));

        // Tabs
        shadow.querySelectorAll('.tab-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                activeTab = btn.dataset.tab;
                shadow.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
                shadow.querySelector('.answers_menu').classList.toggle('active', activeTab === 'answers');
                shadow.querySelector('.settings_menu').classList.toggle('active', activeTab === 'settings');
            });
        });

        // Search & Re-scan
        shadow.querySelector('#answer-search-input').addEventListener('input', (e) => {
            searchQuery = e.target.value || '';
            renderAnswersMenu();
        });

        shadow.querySelector('#rescan-btn').addEventListener('click', () => {
            lastSolvedSignature = '';
            startQuizSolver();
            showNotification('Đã quét lại câu hỏi hiện tại!', 'info');
        });

        // Core Switches
        const ansCheckbox = shadow.querySelector('#show-answers-toggle input[type="checkbox"]');
        ansCheckbox.addEventListener('change', () => {
            ansEnabled = ansCheckbox.checked;
            GM_setValue('ansEnabled', ansEnabled);
            toggleAnswersEn();
            showNotification(ansEnabled ? 'Đã bật Show Answers' : 'Đã tắt Show Answers', 'info');
        });

        const aiCheckbox = shadow.querySelector('#ai-mode-toggle input[type="checkbox"]');
        aiCheckbox.addEventListener('change', () => {
            aiEnabled = aiCheckbox.checked;
            GM_setValue('aiEnabled', aiEnabled);
            refreshAiIndicatorDefault();
            if (aiEnabled) {
                lastSolvedSignature = '';
                startQuizSolver();
            }
            showNotification(aiEnabled ? 'Đã bật AI Mode' : 'Đã tắt AI Mode', 'info');
        });

        const notifCheckbox = shadow.querySelector('#notifications-toggle input[type="checkbox"]');
        notifCheckbox.addEventListener('change', () => {
            notificationsEnabled = notifCheckbox.checked;
            GM_setValue('notificationsEnabled', notificationsEnabled);
            if (!notificationsEnabled) {
                const container = shadow.querySelector('#toast-container');
                if (container) container.remove();
            } else {
                showNotification('Đã bật Notifications', 'success');
            }
        });

        const acCheckbox = shadow.querySelector('#anticheat-toggle input[type="checkbox"]');
        acCheckbox.addEventListener('change', () => {
            antiCheatEnabled = acCheckbox.checked;
            GM_setValue('antiCheatEnabled', antiCheatEnabled);
            showNotification(antiCheatEnabled ? 'Đã bật Anti-Cheat Block' : 'Đã tắt Anti-Cheat Block', 'info');
        });

        // UI Accent Color Picker & Swatches
        const uiAccentPicker = shadow.querySelector('#ui-accent-picker');
        uiAccentPicker.addEventListener('input', (e) => applyUiThemeColors(e.target.value, null));
        uiAccentPicker.addEventListener('change', (e) => {
            applyUiThemeColors(e.target.value, null);
            showNotification('Đã lưu màu chủ đạo giao diện!', 'success');
        });
        shadow.querySelectorAll('.accent-swatch').forEach((sw) => {
            sw.addEventListener('click', () => {
                applyUiThemeColors(sw.dataset.color, null);
                showNotification('Đã đổi & lưu màu chủ đạo giao diện!', 'success');
            });
        });

        // UI Background Color Picker & Swatches
        const uiBgPicker = shadow.querySelector('#ui-bg-picker');
        uiBgPicker.addEventListener('input', (e) => applyUiThemeColors(null, e.target.value));
        uiBgPicker.addEventListener('change', (e) => {
            applyUiThemeColors(null, e.target.value);
            showNotification('Đã lưu màu nền giao diện!', 'success');
        });
        shadow.querySelectorAll('.bg-swatch').forEach((sw) => {
            sw.addEventListener('click', () => {
                applyUiThemeColors(null, sw.dataset.color);
                showNotification('Đã đổi & lưu màu nền giao diện!', 'success');
            });
        });

        // Answer Color Picker & Swatches
        const colorPicker = shadow.querySelector('#answer-color-picker');
        colorPicker.addEventListener('input', (e) => applyAnswerColorTheme(e.target.value));
        colorPicker.addEventListener('change', (e) => {
            applyAnswerColorTheme(e.target.value);
            showNotification('Đã lưu màu đáp án!', 'success');
        });
        shadow.querySelectorAll('.ans-swatch').forEach((sw) => {
            sw.addEventListener('click', () => {
                applyAnswerColorTheme(sw.dataset.color);
                showNotification('Đã đổi & lưu màu đáp án!', 'success');
            });
        });

        // Reset All Colors
        shadow.querySelector('#reset-colors-btn').addEventListener('click', () => {
            applyUiThemeColors(DEFAULT_UI_ACCENT_COLOR, DEFAULT_UI_BG_COLOR);
            applyAnswerColorTheme(DEFAULT_ANSWER_COLOR);
            showNotification('Đã khôi phục toàn bộ màu mặc định!', 'success');
        });

        // Custom Logo URL (Auto-save)
        const logoInput = shadow.querySelector('#logo-url-input');
        let logoSaveTimer = null;
        logoInput.addEventListener('input', () => {
            if (logoSaveTimer) clearTimeout(logoSaveTimer);
            logoSaveTimer = setTimeout(() => {
                updateLogoEverywhere(logoInput.value, false);
            }, 250);
        });
        logoInput.addEventListener('change', () => {
            if (logoSaveTimer) clearTimeout(logoSaveTimer);
            updateLogoEverywhere(logoInput.value, true);
        });
        shadow.querySelector('#reset-logo-btn').addEventListener('click', () => {
            logoInput.value = DEFAULT_LOGO_URL;
            updateLogoEverywhere(DEFAULT_LOGO_URL, true);
        });

        // Multi-API Controls
        const fallbackCheckbox = shadow.querySelector('#auto-fallback-toggle input[type="checkbox"]');
        fallbackCheckbox.addEventListener('change', () => {
            autoFallbackApi = fallbackCheckbox.checked;
            GM_setValue('autoFallbackApi', autoFallbackApi);
        });

        const newApiKeyInput = shadow.querySelector('#new-api-key');
        const toggleNewKeyBtn = shadow.querySelector('#toggle-new-key-vis');
        toggleNewKeyBtn.addEventListener('click', () => {
            const hidden = newApiKeyInput.type === 'password';
            newApiKeyInput.type = hidden ? 'text' : 'password';
            toggleNewKeyBtn.textContent = hidden ? 'Ẩn' : 'Hiện';
        });

        shadow.querySelector('#add-api-btn').addEventListener('click', () => {
            const nameInput = shadow.querySelector('#new-api-name');
            const providerSelect = shadow.querySelector('#new-api-provider');
            const rawKey = newApiKeyInput.value.trim();

            if (!rawKey) {
                showNotification('Vui lòng dán API key trước khi thêm.', 'error');
                return;
            }

            const existing = apiProfiles.find((p) => p.key === rawKey);
            if (existing) {
                activeApiId = existing.id;
                saveApiProfiles();
                renderApiProfiles();
                refreshAiIndicatorDefault();
                showNotification(`Key này đã có ("${existing.name}") — đã chuyển sang dùng!`, 'info');
                return;
            }

            const newProfile = {
                id: `api_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                name: nameInput.value.trim() || `API #${apiProfiles.length + 1}`,
                provider: providerSelect.value === 'openai' ? 'openai' : 'gemini',
                key: rawKey,
                status: 'untested'
            };

            apiProfiles.push(newProfile);
            activeApiId = newProfile.id;
            saveApiProfiles();
            renderApiProfiles();
            refreshAiIndicatorDefault();

            nameInput.value = '';
            newApiKeyInput.value = '';
            showNotification(`Đã lưu & chọn API "${newProfile.name}"!`, 'success');
        });

        shadow.querySelector('#clear-ai-cache-btn').addEventListener('click', () => {
            AI_CACHE.clear();
            lastSolvedSignature = '';
            showNotification('Đã xóa cache câu trả lời AI!', 'info');
            if (aiEnabled) startQuizSolver();
        });

        refreshAiIndicatorDefault();
        renderAnswersMenu('', [], '', null);
    }

    function toLoad() {
        verifyBackgroundColor();
        buildShadowUi();
        setupToggleControls();
        setupDomObserver();
        startQuizSolver();
        logInfo(`Initialized v${SCRIPT_VERSION}`);
    }

    // -------------------------------------------------------------------------
    // Bootstrap
    // -------------------------------------------------------------------------
    installAntiCheat();
    installNetworkInterceptors();

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', toLoad, { once: true });
    } else {
        toLoad();
    }
})();
