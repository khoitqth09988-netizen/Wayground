// ==UserScript==
// @name         Wayground & Quizizz Helper - Project Edit by quangkhoi
// @namespace    https://github.com/quangkhoi
// @version      2.0.2
// @description  Project Edit by quangkhoi | Show Answers, AI Solver (Gemini/OpenAI), Ctrl / 3-Finger UI Toggle, Notifications Control & Anti-Cheat Block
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
 *  Version : 2.0.2
 *  Author  : quangkhoi
 * ============================================================================
 */
(function () {
    'use strict';

    const PROJECT_NAME = 'Project Edit by quangkhoi';
    const PROJECT_SHORT = 'Edit by quangkhoi';
    const SCRIPT_VERSION = '2.0.2';

    const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

    // -------------------------------------------------------------------------
    // Persistent Settings & Runtime State
    // -------------------------------------------------------------------------
    let ansEnabled = Boolean(GM_getValue('ansEnabled', true));
    let aiEnabled = Boolean(GM_getValue('aiEnabled', false));
    let notificationsEnabled = Boolean(GM_getValue('notificationsEnabled', true));
    let antiCheatEnabled = Boolean(GM_getValue('antiCheatEnabled', true));
    let apiProvider = String(GM_getValue('apiProvider', 'gemini') || 'gemini');
    let apiKey = String(GM_getValue('apiKey', '') || '');

    let ROOM_DATA = null;
    const QUESTIONS_BY_ID = new Map();
    let QUESTIONS_LIST = [];
    const AI_CACHE = new Map();

    let uiVisible = true;
    let shadow = null;
    let hostEl = null;
    let observerTimer = null;
    let activeTab = 'answers';
    let lastSolvedSignature = '';

    const URL_PATTERNS = [
        /(?:wayground\.com|quizizz\.com|^\/).*(?:join|rejoin|soloJoin|solo-join|play-api|quizserver|getGame|startGame|game)/i
    ];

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
        } catch (_) {
            // Fallback regex below
        }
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

        const blockDocEvents = ['visibilitychange', 'webkitvisibilitychange'];
        blockDocEvents.forEach((evtName) => {
            document.addEventListener(evtName, (e) => {
                if (antiCheatEnabled) {
                    e.stopImmediatePropagation();
                }
            }, true);
            pageWin.addEventListener(evtName, (e) => {
                if (antiCheatEnabled) {
                    e.stopImmediatePropagation();
                }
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
    // Quiz Data Extraction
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
            const text = cleanDisplayText(
                opt?.text ||
                opt?.media?.[0]?.text ||
                opt?.value ||
                ''
            );
            return {
                index: idx,
                id: opt?._id || opt?.id || String(idx),
                text,
                norm: normalizeText(text)
            };
        });

        const ansField = qData?.structure?.answer !== undefined
            ? qData.structure.answer
            : qData?.answer;

        const correctIndices = [];
        const correctTexts = [];

        if (type === 'BLANK' || type === 'FILL' || type === 'OPEN') {
            if (typeof ansField === 'number' && allOptions[ansField] && allOptions[ansField].text) {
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
                } else if (typeof item === 'string') {
                    const asNum = Number(item);
                    if (!Number.isNaN(asNum) && item.trim() !== '' && allOptions[asNum]) {
                        correctIndices.push(asNum);
                        if (allOptions[asNum].text) correctTexts.push(allOptions[asNum].text);
                    } else {
                        const byId = allOptions.find((o) => String(o.id) === item);
                        if (byId) {
                            correctIndices.push(byId.index);
                            if (byId.text) correctTexts.push(byId.text);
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
            showNotification(`Đã tải ${QUESTIONS_LIST.length} câu hỏi (${PROJECT_SHORT})`, 'success');
            scheduleSolve();
        }
    }

    // -------------------------------------------------------------------------
    // Network Interceptors (XHR & Fetch)
    // -------------------------------------------------------------------------
    function installNetworkInterceptors() {
        // XMLHttpRequest Hook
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
                    } catch (_) {
                        // Ignore non-JSON payloads
                    }
                });
                return origSend.apply(this, arguments);
            };
        }

        // window.fetch Hook
        const origFetch = pageWin.fetch;
        if (typeof origFetch === 'function') {
            pageWin.fetch = function (input, init) {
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
                        reject(new Error(`Invalid JSON response (HTTP ${res.status}): ${err.message}`));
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

        // Filter out nested children if parent option trigger is already captured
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

    function findMatchingQuestion(domQuestionText) {
        const domNorm = normalizeText(domQuestionText);
        if (!domNorm || QUESTIONS_LIST.length === 0) return null;

        // 1. Exact match first
        for (const q of QUESTIONS_LIST) {
            if (q.questionNorm && q.questionNorm === domNorm) {
                return q;
            }
        }

        // 2. Safe containment match (require length >= 3 and pick closest length)
        let bestMatch = null;
        let bestScore = -1;
        for (const q of QUESTIONS_LIST) {
            if (!q.questionNorm || q.questionNorm.length < 3 || domNorm.length < 3) continue;
            if (q.questionNorm.includes(domNorm) || domNorm.includes(q.questionNorm)) {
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
        btn.setAttribute('data-quangkhoi-answer', 'true');
        btn.style.outline = ansEnabled ? '3px solid #39be44' : '';
        btn.style.outlineOffset = ansEnabled ? '-2px' : '';
        btn.style.boxShadow = ansEnabled ? '0 0 12px rgba(57, 190, 68, 0.55)' : '';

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
                'background: #39be44',
                'color: #ffffff',
                'font-size: 12px',
                'font-weight: 700',
                'line-height: 1',
                'box-shadow: 0 2px 6px rgba(0,0,0,0.35)',
                'pointer-events: none',
                'z-index: 10'
            ].join('; ');
            btn.appendChild(badge);
        }
    }

    function toggleAllInjectedAnswers() {
        document.querySelectorAll('.quangkhoi-ans-badge').forEach((badge) => {
            badge.style.display = ansEnabled ? 'inline-flex' : 'none';
        });
        document.querySelectorAll('[data-quangkhoi-answer="true"]').forEach((el) => {
            el.style.outline = ansEnabled ? '3px solid #39be44' : '';
            el.style.outlineOffset = ansEnabled ? '-2px' : '';
            el.style.boxShadow = ansEnabled ? '0 0 12px rgba(57, 190, 68, 0.55)' : '';
        });
    }

    function highlightButtonsByTextsAndIndices(optionBtns, targetTexts, targetIndices) {
        if (!optionBtns || optionBtns.length === 0) return 0;

        const targetNorms = (targetTexts || []).map(normalizeText).filter(Boolean);
        let matchedCount = 0;

        // 1. Match by normalized text first (handles shuffled options)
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

        // 2. Fallback to index if text matching found nothing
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
            renderAnswersMenu(entry.questionText, entry.correctTexts, 'DB');
            return;
        }

        highlightButtonsByTextsAndIndices(optionBtns, entry.correctTexts, entry.correctIndices);
        renderAnswersMenu(entry.questionText, entry.correctTexts, 'DB');
    }

    // -------------------------------------------------------------------------
    // AI Solver & API Testing
    // -------------------------------------------------------------------------
    function setAiIndicatorColor(color) {
        if (!shadow) return;
        const dot = shadow.querySelector('#main-ai-indicator');
        if (dot) {
            dot.style.backgroundColor = color;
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

        // Default: Gemini (gemini-flash-lite-latest)
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${encodeURIComponent(key)}`;
        const data = await gmRequestJson({
            method: 'POST',
            url: endpoint,
            headers: {
                'Content-Type': 'application/json'
            },
            body: {
                contents: [
                    {
                        parts: [{ text: promptText }]
                    }
                ],
                generationConfig: {
                    temperature: 0.1
                }
            }
        });
        return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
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

    async function testApi() {
        if (!shadow) return;
        const providerEl = shadow.querySelector('#api-provider-select');
        const keyEl = shadow.querySelector('#api-key-input');
        const statusEl = shadow.querySelector('#api-status-text');

        apiProvider = providerEl ? providerEl.value : 'gemini';
        apiKey = keyEl ? keyEl.value.trim() : '';

        GM_setValue('apiProvider', apiProvider);
        GM_setValue('apiKey', apiKey);

        if (!apiKey) {
            if (statusEl) statusEl.textContent = 'Chưa nhập API key';
            setAiIndicatorColor('#e53935');
            showNotification('Vui lòng nhập API key trước khi kiểm tra.', 'error');
            return;
        }

        if (statusEl) statusEl.textContent = 'Đang kiểm tra API...';
        setAiIndicatorColor('orange');

        try {
            const raw = await callAiProvider(
                apiProvider,
                apiKey,
                'Reply strictly with JSON: {"ok":true}'
            );
            if (!raw) throw new Error('Empty response from API');
            if (statusEl) statusEl.textContent = `OK (${apiProvider})`;
            setAiIndicatorColor(aiEnabled ? '#39be44' : 'gray');
            showNotification(`Kết nối ${apiProvider.toUpperCase()} thành công!`, 'success');
        } catch (err) {
            if (statusEl) statusEl.textContent = `Lỗi: ${err.message}`;
            setAiIndicatorColor('#e53935');
            showNotification(`Lỗi API: ${err.message}`, 'error');
        }
    }

    async function highlightCorrectAnswersAI(domQuestionText, optionBtns) {
        if (!aiEnabled || !apiKey || !domQuestionText) return;

        const optionTexts = optionBtns.map((btn) => getOptionButtonText(btn));
        const cacheKey = `${normalizeText(domQuestionText)}||${optionTexts.map(normalizeText).join('|')}`;

        if (AI_CACHE.has(cacheKey)) {
            const cached = AI_CACHE.get(cacheKey);
            if (cached && cached.pending) return;
            if (cached && !cached.error) {
                clearInjectedAnswers();
                highlightButtonsByTextsAndIndices(optionBtns, cached.answers, cached.indices);
                renderAnswersMenu(domQuestionText, cached.answers, 'AI');
            }
            return;
        }

        AI_CACHE.set(cacheKey, { pending: true });
        setAiIndicatorColor('orange');

        const promptLines = [
            'Solve this quiz question accurately.',
            `Question: ${domQuestionText}`,
            optionTexts.length > 0
                ? 'Options:\n' + optionTexts.map((t, i) => `${i}: ${t}`).join('\n')
                : 'No multiple choice options (fill-in-the-blank/short answer).',
            'Return ONLY valid JSON in the exact shape: {"indices":[0],"answers":["exact answer text"]}'
        ];

        try {
            const raw = await callAiProvider(apiProvider, apiKey, promptLines.join('\n\n'));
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

            // Apply only if question is still active on screen
            if (normalizeText(getDomQuestionText()) === normalizeText(domQuestionText)) {
                const liveBtns = getDomOptionButtons();
                clearInjectedAnswers();
                highlightButtonsByTextsAndIndices(liveBtns, finalAnswers, indices);
                renderAnswersMenu(domQuestionText, finalAnswers, 'AI');
            }
        } catch (err) {
            AI_CACHE.set(cacheKey, { error: err.message });
            setAiIndicatorColor('#e53935');
            logWarn('AI solve failed:', err.message);
            showNotification(`AI lỗi: ${err.message}`, 'error');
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
            renderAnswersMenu('', [], '');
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

            if (aiEnabled && apiKey) {
                lastSolvedSignature = sig;
                highlightCorrectAnswersAI(domQuestionText, optionBtns);
                return;
            }
        }

        // If DOM question not matched yet, still list loaded answers in menu
        if (QUESTIONS_LIST.length > 0 && sig !== lastSolvedSignature) {
            lastSolvedSignature = sig;
            renderAllLoadedQuestionsInMenu();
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
    // UI Helpers (Shadow DOM, Answers Menu, Toasts, Toggle Controls)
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
            setTimeout(() => toast.remove(), 250);
        }, 2600);
    }

    function renderAnswersMenu(questionText, answers, sourceTag) {
        if (!shadow) return;
        const listEl = shadow.querySelector('#answers-list');
        if (!listEl) return;

        if (!questionText && (!answers || answers.length === 0)) {
            listEl.innerHTML = `
                <div class="answer-item empty">
                    <div class="text">Đang chờ dữ liệu câu hỏi...</div>
                    <div class="subtextT">Vào trận hoặc bật AI Mode để tự động giải (${PROJECT_SHORT}).</div>
                </div>
            `;
            return;
        }

        const ansHtml = (answers && answers.length > 0)
            ? answers.map((a) => `<div class="ans-pill">${escapeHtml(a)}</div>`).join('')
            : '<div class="subtextT">Chưa tìm thấy đáp án cho câu này.</div>';

        listEl.innerHTML = `
            <div class="answer-item">
                <div class="badge-row">
                    <span class="src-badge">${escapeHtml(sourceTag || 'INFO')}</span>
                    <span class="subtextT">${escapeHtml(PROJECT_SHORT)}</span>
                </div>
                <div class="text">${escapeHtml(questionText || 'Câu hỏi hiện tại')}</div>
                <div class="ans-group">${ansHtml}</div>
            </div>
        `;
    }

    function renderAllLoadedQuestionsInMenu() {
        if (!shadow) return;
        const listEl = shadow.querySelector('#answers-list');
        if (!listEl) return;

        if (QUESTIONS_LIST.length === 0) {
            renderAnswersMenu('', [], '');
            return;
        }

        const preview = QUESTIONS_LIST.slice(0, 20).map((q, idx) => {
            const ansText = q.correctTexts.length > 0 ? q.correctTexts.join(' | ') : '(Không rõ đáp án)';
            return `
                <div class="answer-item">
                    <div class="badge-row">
                        <span class="src-badge">#${idx + 1}</span>
                        <span class="subtextT">${escapeHtml(q.type)}</span>
                    </div>
                    <div class="text">${escapeHtml(q.questionText || 'Câu hỏi không có text')}</div>
                    <div class="ans-group"><div class="ans-pill">${escapeHtml(ansText)}</div></div>
                </div>
            `;
        }).join('');

        listEl.innerHTML = preview;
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

        // 2. Mobile: Simultaneous 3-finger touch tap (<= 500ms, <= 25px move)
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

    function buildShadowUi() {
        if (hostEl) return;

        hostEl = document.createElement('div');
        hostEl.id = 'quangkhoi-helper-host';
        hostEl.style.cssText = 'position: fixed; top: 14px; right: 14px; z-index: 2147483647; display: block;';
        (document.body || document.documentElement).appendChild(hostEl);

        shadow = hostEl.attachShadow({ mode: 'open' });
        shadow.innerHTML = `
            <style>
                * {
                    box-sizing: border-box;
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                }
                .main {
                    width: 46px;
                    min-height: 46px;
                    background: rgba(18, 20, 28, 0.94);
                    color: #f4f6fb;
                    border: 1px solid rgba(255, 255, 255, 0.14);
                    border-radius: 14px;
                    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42);
                    backdrop-filter: blur(10px);
                    overflow: hidden;
                    transition: width 0.22s ease, padding 0.22s ease;
                    padding: 8px;
                }
                .main:hover {
                    width: 330px;
                    padding: 12px;
                }
                .topbar {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                }
                .brand {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    min-width: 0;
                }
                .logo-pill {
                    width: 28px;
                    height: 28px;
                    border-radius: 8px;
                    background: linear-gradient(135deg, #39be44, #1e88e5);
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    font-weight: 800;
                    font-size: 12px;
                    color: #fff;
                    flex-shrink: 0;
                }
                .brand-text {
                    display: none;
                    flex-direction: column;
                    min-width: 0;
                }
                .main:hover .brand-text {
                    display: flex;
                }
                .brand-title {
                    font-size: 13px;
                    font-weight: 700;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
                .brand-sub {
                    font-size: 10px;
                    color: #9aa4b8;
                }
                #main-ai-indicator {
                    width: 10px;
                    height: 10px;
                    border-radius: 50%;
                    background-color: gray;
                    flex-shrink: 0;
                    opacity: 0;
                    pointer-events: none;
                    transition: opacity 0.2s ease, background-color 0.2s ease;
                }
                .main:hover #main-ai-indicator {
                    opacity: 1;
                }
                .panel-body {
                    display: none;
                    margin-top: 10px;
                }
                .main:hover .panel-body {
                    display: block;
                }
                .tabs {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 6px;
                    margin-bottom: 10px;
                }
                .tab-btn {
                    border: none;
                    border-radius: 8px;
                    padding: 7px 10px;
                    font-size: 12px;
                    font-weight: 600;
                    cursor: pointer;
                    background: rgba(255, 255, 255, 0.08);
                    color: #cfd6e6;
                }
                .tab-btn.active {
                    background: #39be44;
                    color: #ffffff;
                }
                .answers_menu, .settings_menu {
                    display: none;
                    max-height: 310px;
                    overflow-y: auto;
                }
                .answers_menu.active, .settings_menu.active {
                    display: block;
                }
                .answer-item {
                    background: rgba(255, 255, 255, 0.06);
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    border-radius: 10px;
                    padding: 10px;
                    margin-bottom: 8px;
                }
                .answer-item .text {
                    font-size: 12.5px;
                    font-weight: 600;
                    color: #ffffff;
                    opacity: 1;
                    line-height: 1.4;
                    margin-bottom: 6px;
                }
                .subtextT {
                    font-size: 11px;
                    color: #a8b2c7;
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
                    padding: 2px 6px;
                    border-radius: 999px;
                    background: rgba(57, 190, 68, 0.22);
                    color: #6ee778;
                }
                .ans-group {
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                }
                .ans-pill {
                    background: rgba(57, 190, 68, 0.16);
                    border-left: 3px solid #39be44;
                    padding: 5px 8px;
                    border-radius: 6px;
                    font-size: 12px;
                    color: #e8ffea;
                    word-break: break-word;
                }
                .setting-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    padding: 7px 2px;
                    font-size: 12.5px;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.07);
                }
                .field-group {
                    margin-top: 8px;
                    display: flex;
                    flex-direction: column;
                    gap: 5px;
                }
                .field-group label {
                    font-size: 11px;
                    color: #b7c0d4;
                }
                .field-group select,
                .field-group input {
                    width: 100%;
                    padding: 7px 9px;
                    border-radius: 8px;
                    border: 1px solid rgba(255, 255, 255, 0.16);
                    background: rgba(255, 255, 255, 0.07);
                    color: #ffffff;
                    font-size: 12px;
                    outline: none;
                }
                .field-group select option {
                    background: #181b24;
                    color: #ffffff;
                }
                .btn-primary {
                    margin-top: 8px;
                    width: 100%;
                    border: none;
                    border-radius: 8px;
                    padding: 8px 10px;
                    background: #1e88e5;
                    color: #ffffff;
                    font-size: 12px;
                    font-weight: 600;
                    cursor: pointer;
                }
                .btn-primary:hover {
                    background: #1976d2;
                }
                .hint-box {
                    margin-top: 8px;
                    padding: 7px 8px;
                    border-radius: 8px;
                    background: rgba(255, 255, 255, 0.05);
                    font-size: 11px;
                    color: #9aa4b8;
                    line-height: 1.4;
                }
                .footer-credit {
                    margin-top: 8px;
                    text-align: center;
                    font-size: 10.5px;
                    color: #7f8aa3;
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
                    background: rgba(20, 23, 32, 0.94);
                    color: #ffffff;
                    padding: 9px 13px;
                    border-radius: 9px;
                    font-size: 12px;
                    border-left: 4px solid #1e88e5;
                    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
                    transition: opacity 0.25s ease;
                }
                .toast-success { border-left-color: #39be44; }
                .toast-error { border-left-color: #e53935; }
                .toast.fade-out { opacity: 0; }
            </style>

            <div class="main">
                <div class="topbar">
                    <div class="brand">
                        <span class="logo-pill">QK</span>
                        <div class="brand-text">
                            <span class="brand-title">Project Edit by quangkhoi</span>
                            <span class="brand-sub">v${SCRIPT_VERSION} • Quizizz / Wayground</span>
                        </div>
                    </div>
                    <span id="main-ai-indicator" title="AI Status"></span>
                </div>

                <div class="panel-body">
                    <div class="tabs">
                        <button class="tab-btn active" data-tab="answers">Đáp án</button>
                        <button class="tab-btn" data-tab="settings">Settings</button>
                    </div>

                    <div class="answers_menu active" id="answers-list"></div>

                    <div class="settings_menu" id="settings-panel">
                        <div class="setting-row" id="show-answers-toggle">
                            <span>Show Answers</span>
                            <input type="checkbox" ${ansEnabled ? 'checked' : ''} />
                        </div>
                        <div class="setting-row" id="ai-mode-toggle">
                            <span>AI Mode</span>
                            <input type="checkbox" ${aiEnabled ? 'checked' : ''} />
                        </div>
                        <div class="setting-row" id="notifications-toggle">
                            <span>Notifications</span>
                            <input type="checkbox" ${notificationsEnabled ? 'checked' : ''} />
                        </div>
                        <div class="setting-row" id="anticheat-toggle">
                            <span>Anti-Cheat Block</span>
                            <input type="checkbox" ${antiCheatEnabled ? 'checked' : ''} />
                        </div>

                        <div class="field-group">
                            <label for="api-provider-select">AI Provider</label>
                            <select id="api-provider-select">
                                <option value="gemini" ${apiProvider === 'gemini' ? 'selected' : ''}>Google Gemini (gemini-flash-lite-latest)</option>
                                <option value="openai" ${apiProvider === 'openai' ? 'selected' : ''}>OpenAI (gpt-4o-mini)</option>
                            </select>
                        </div>

                        <div class="field-group">
                            <label for="api-key-input">API Key</label>
                            <input id="api-key-input" type="password" placeholder="Nhập API key..." value="${escapeHtml(apiKey)}" />
                        </div>

                        <button class="btn-primary" id="test-api-btn">Lưu &amp; Kiểm tra API</button>
                        <div class="subtextT" id="api-status-text" style="margin-top:6px;">
                            ${apiKey ? 'Đã có API key đã lưu' : 'Chưa cấu hình API key'}
                        </div>

                        <div class="hint-box">
                            • PC: Nhấn-thả phím <b>Ctrl</b> đơn lẻ để Ẩn/Hiện menu.<br>
                            • Mobile: Chạm đồng thời <b>3 ngón tay</b> để Ẩn/Hiện menu.
                        </div>
                    </div>

                    <div class="footer-credit">${PROJECT_NAME}</div>
                </div>
            </div>
        `;

        // Tab Switching
        shadow.querySelectorAll('.tab-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                activeTab = btn.dataset.tab;
                shadow.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
                shadow.querySelector('.answers_menu').classList.toggle('active', activeTab === 'answers');
                shadow.querySelector('.settings_menu').classList.toggle('active', activeTab === 'settings');
            });
        });

        // Show Answers Toggle
        const ansCheckbox = shadow.querySelector('#show-answers-toggle input[type="checkbox"]');
        ansCheckbox.addEventListener('change', () => {
            ansEnabled = ansCheckbox.checked;
            GM_setValue('ansEnabled', ansEnabled);
            toggleAllInjectedAnswers();
            showNotification(ansEnabled ? 'Đã bật Show Answers' : 'Đã tắt Show Answers', 'info');
        });

        // AI Mode Toggle
        const aiCheckbox = shadow.querySelector('#ai-mode-toggle input[type="checkbox"]');
        aiCheckbox.addEventListener('change', () => {
            aiEnabled = aiCheckbox.checked;
            GM_setValue('aiEnabled', aiEnabled);
            setAiIndicatorColor(aiEnabled ? '#39be44' : 'gray');
            if (aiEnabled) {
                lastSolvedSignature = '';
                startQuizSolver();
            }
            showNotification(aiEnabled ? 'Đã bật AI Mode' : 'Đã tắt AI Mode', 'info');
        });

        // Notifications Toggle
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

        // Anti-Cheat Toggle
        const acCheckbox = shadow.querySelector('#anticheat-toggle input[type="checkbox"]');
        acCheckbox.addEventListener('change', () => {
            antiCheatEnabled = acCheckbox.checked;
            GM_setValue('antiCheatEnabled', antiCheatEnabled);
            showNotification(antiCheatEnabled ? 'Đã bật Anti-Cheat Block' : 'Đã tắt Anti-Cheat Block', 'info');
        });

        // Test & Save API
        shadow.querySelector('#test-api-btn').addEventListener('click', testApi);

        setAiIndicatorColor(aiEnabled ? (apiKey ? '#39be44' : '#e53935') : 'gray');
        renderAnswersMenu('', [], '');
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
