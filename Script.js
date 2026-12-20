// ==UserScript==
// @name         Wayground & Quizizz Helper - Project Edit by quangkhoi
// @namespace    Project Edit by quangkhoi
// @version      1.0.0
// @description  Wayground & Quizizz Helper - Show answers, AI solver, Anti-Cheat, Multi-API, Theme & Logo customization (Project Edit by quangkhoi)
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

(function () {
    'use strict';

    const TAG = '[Project Edit by quangkhoi]';
    const VERSION = '1.0.0';
    const targetWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

    const DEFAULT_LOGO_URL = 'https://cdn11.dienmaycholon.vn/filewebdmclnew/public/userupload/files/Image%20FP_2024/hinh-anime-2.jpg';
    const DEFAULT_ANSWER_COLOR = '#39be44';
    const DEFAULT_UI_ACCENT_COLOR = '#39be44';
    const DEFAULT_UI_BG_COLOR = '#131723';

    // ================= STATE & STORAGE =================
    let ansEnabled = GM_getValue('ansEnabled', true);
    let aiEnabled = GM_getValue('aiEnabled', false);
    let notificationsEnabled = GM_getValue('notificationsEnabled', true);
    let antiCheatEnabled = GM_getValue('antiCheatEnabled', true);
    let autoFallbackApi = GM_getValue('autoFallbackApi', true);

    let logoUrl = GM_getValue('logoUrl', DEFAULT_LOGO_URL) || DEFAULT_LOGO_URL;
    let answerColor = GM_getValue('answerColor', DEFAULT_ANSWER_COLOR) || DEFAULT_ANSWER_COLOR;
    let uiAccentColor = GM_getValue('uiAccentColor', DEFAULT_UI_ACCENT_COLOR) || DEFAULT_UI_ACCENT_COLOR;
    let uiBgColor = GM_getValue('uiBgColor', DEFAULT_UI_BG_COLOR) || DEFAULT_UI_BG_COLOR;

    let apiProfiles = [];
    let activeApiId = GM_getValue('activeApiId', '');

    const questionsMap = new Map(); // id -> parsedQuestion
    const aiCache = new Map();      // cacheKey -> { answers: [...], raw: string }
    const aiInFlight = new Set();   // prevent duplicate simultaneous AI calls

    let uiHost = null;
    let shadow = null;
    let uiMounted = false;
    let isPinned = false;
    let isUiHidden = false;
    let currentTab = 'main';
    let lastSolvedKey = '';
    let observerTimer = null;

    // ================= LOGGING & TOAST =================
    function logInfo(...args) {
        console.log(TAG, ...args);
    }

    function logWarn(...args) {
        console.warn(TAG, ...args);
    }

    function showToast(message, type = 'info') {
        if (!notificationsEnabled || !shadow) return;
        const container = shadow.querySelector('#qk-toast-container');
        if (!container) return;

        const toast = document.createElement('div');
        toast.className = `qk-toast qk-toast-${type}`;
        toast.textContent = message;
        container.appendChild(toast);

        requestAnimationFrame(() => toast.classList.add('show'));
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 250);
        }, 2600);
    }

    // ================= ANTI-CHEAT SPOOFING =================
    function installAntiCheat() {
        try {
            const docProto = Document.prototype;
            const origVisDesc = Object.getOwnPropertyDescriptor(docProto, 'visibilityState');
            const origHiddenDesc = Object.getOwnPropertyDescriptor(docProto, 'hidden');

            if (origVisDesc && origVisDesc.configurable) {
                Object.defineProperty(document, 'visibilityState', {
                    configurable: true,
                    get() {
                        return antiCheatEnabled ? 'visible' : origVisDesc.get.call(this);
                    }
                });
            }

            if (origHiddenDesc && origHiddenDesc.configurable) {
                Object.defineProperty(document, 'hidden', {
                    configurable: true,
                    get() {
                        return antiCheatEnabled ? false : origHiddenDesc.get.call(this);
                    }
                });
            }

            const origHasFocus = document.hasFocus.bind(document);
            document.hasFocus = function () {
                return antiCheatEnabled ? true : origHasFocus();
            };

            const blockedEvents = new Set(['visibilitychange', 'webkitvisibilitychange', 'blur', 'mouseleave', 'pagehide']);
            const origDocAdd = document.addEventListener.bind(document);
            document.addEventListener = function (type, listener, options) {
                if (antiCheatEnabled && blockedEvents.has(type)) {
                    return;
                }
                return origDocAdd(type, listener, options);
            };

            const origWinAdd = targetWindow.addEventListener.bind(targetWindow);
            targetWindow.addEventListener = function (type, listener, options) {
                if (antiCheatEnabled && (type === 'blur' || type === 'pagehide' || type === 'visibilitychange')) {
                    return;
                }
                return origWinAdd(type, listener, options);
            };
        } catch (err) {
            logWarn('Anti-Cheat init partial:', err);
        }
    }

    // ================= API PROFILES & AI CALLS =================
    function loadInitialApiProfiles() {
        let saved = GM_getValue('apiProfiles', null);
        if (Array.isArray(saved) && saved.length > 0) {
            apiProfiles = saved.filter(p => p && typeof p.key === 'string' && p.key.trim());
        } else {
            apiProfiles = [];
            const legacyKey = GM_getValue('apiKey', '');
            const legacyProvider = GM_getValue('apiProvider', 'gemini');
            if (legacyKey && typeof legacyKey === 'string' && legacyKey.trim()) {
                const profile = {
                    id: 'api_' + Date.now(),
                    name: `${legacyProvider === 'openai' ? 'OpenAI' : 'Gemini'} #1`,
                    provider: legacyProvider === 'openai' ? 'openai' : 'gemini',
                    key: legacyKey.trim(),
                    status: 'untested'
                };
                apiProfiles.push(profile);
                activeApiId = profile.id;
                GM_setValue('apiProfiles', apiProfiles);
                GM_setValue('activeApiId', activeApiId);
            }
        }

        if (apiProfiles.length > 0 && !apiProfiles.some(p => p.id === activeApiId)) {
            activeApiId = apiProfiles[0].id;
            GM_setValue('activeApiId', activeApiId);
        }
        syncLegacyApiKeys();
    }

    function syncLegacyApiKeys() {
        const active = apiProfiles.find(p => p.id === activeApiId) || apiProfiles[0];
        if (active) {
            GM_setValue('apiProvider', active.provider);
            GM_setValue('apiKey', active.key);
        } else {
            GM_setValue('apiKey', '');
        }
    }

    function saveApiProfiles() {
        GM_setValue('apiProfiles', apiProfiles);
        GM_setValue('activeApiId', activeApiId);
        syncLegacyApiKeys();
    }

    function gmRequestJson(options) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: options.method || 'POST',
                url: options.url,
                headers: options.headers || { 'Content-Type': 'application/json' },
                data: options.data ? JSON.stringify(options.data) : undefined,
                timeout: options.timeout || 20000,
                onload(res) {
                    let parsed = null;
                    try {
                        parsed = JSON.parse(res.responseText || '{}');
                    } catch (_) {}
                    if (res.status >= 200 && res.status < 300) {
                        resolve({ status: res.status, data: parsed, raw: res.responseText });
                    } else {
                        const errMsg = (parsed && parsed.error && parsed.error.message)
                            ? parsed.error.message
                            : `HTTP ${res.status}`;
                        reject(new Error(errMsg));
                    }
                },
                onerror() {
                    reject(new Error('Network error (GM_xmlhttpRequest)'));
                },
                ontimeout() {
                    reject(new Error('Request timeout'));
                }
            });
        });
    }

    async function callSingleApiProfile(profile, promptText) {
        if (!profile || !profile.key) {
            throw new Error('Missing API Key');
        }

        if (profile.provider === 'openai') {
            const res = await gmRequestJson({
                method: 'POST',
                url: 'https://api.openai.com/v1/chat/completions',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${profile.key}`
                },
                data: {
                    model: 'gpt-4o-mini',
                    temperature: 0.1,
                    messages: [
                        {
                            role: 'system',
                            content: 'You are a concise quiz solver. Reply strictly with valid JSON: {"answers":["exact option text or number"], "indices":[1]}. Use 1-based option index when options are given.'
                        },
                        { role: 'user', content: promptText }
                    ]
                }
            });
            const text = res.data?.choices?.[0]?.message?.content || '';
            return text.trim();
        }

        // Default: Gemini
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${encodeURIComponent(profile.key)}`;
        const res = await gmRequestJson({
            method: 'POST',
            url: endpoint,
            headers: { 'Content-Type': 'application/json' },
            data: {
                contents: [
                    {
                        parts: [
                            {
                                text: `You are a concise quiz solver. Reply strictly with valid JSON: {"answers":["exact option text or value"], "indices":[1]}. Use 1-based option index when options are provided.\n\n${promptText}`
                            }
                        ]
                    }
                ],
                generationConfig: {
                    temperature: 0.1
                }
            }
        });
        const parts = res.data?.candidates?.[0]?.content?.parts || [];
        const text = parts.map(p => p.text || '').join('\n').trim();
        return text;
    }

    async function callAiWithMultiFallback(promptText) {
        if (!apiProfiles.length) {
            throw new Error('Chưa có API Key nào được lưu');
        }

        const active = apiProfiles.find(p => p.id === activeApiId) || apiProfiles[0];
        const queue = autoFallbackApi
            ? [active, ...apiProfiles.filter(p => p.id !== active.id)]
            : [active];

        let lastError = null;
        for (const profile of queue) {
            try {
                const reply = await callSingleApiProfile(profile, promptText);
                profile.status = 'ok';
                if (profile.id !== activeApiId) {
                    activeApiId = profile.id;
                    showToast(`Fallback sang ${profile.name} thành công`, 'info');
                }
                saveApiProfiles();
                renderApiProfiles();
                return { reply, profile };
            } catch (err) {
                lastError = err;
                profile.status = 'error';
                logWarn(`AI error [${profile.name}]:`, err.message);
            }
        }

        saveApiProfiles();
        renderApiProfiles();
        throw lastError || new Error('Tất cả API Key đều thất bại');
    }

    async function testApi(profileIdOrObj) {
        const profile = typeof profileIdOrObj === 'string'
            ? apiProfiles.find(p => p.id === profileIdOrObj)
            : profileIdOrObj;

        if (!profile || !profile.key) {
            showToast('API Key không hợp lệ', 'error');
            return false;
        }

        setAiIndicatorColor('#f59e0b');
        try {
            const reply = await callSingleApiProfile(profile, 'Question: What is 2 + 2?\nOptions:\n1. 3\n2. 4\nReturn JSON only.');
            profile.status = 'ok';
            saveApiProfiles();
            renderApiProfiles();
            setAiIndicatorColor(uiAccentColor);
            showToast(`Test ${profile.name} OK: ${reply.slice(0, 40)}`, 'success');
            return true;
        } catch (err) {
            profile.status = 'error';
            saveApiProfiles();
            renderApiProfiles();
            setAiIndicatorColor('#ef4444');
            showToast(`Test ${profile.name} lỗi: ${err.message}`, 'error');
            return false;
        }
    }

    // ================= NETWORK INTERCEPTORS (FIXED FOR SOCKET.IO) =================
    function shouldInspectGameUrl(rawUrl) {
        if (!rawUrl || typeof rawUrl !== 'string') return false;
        const u = rawUrl.toLowerCase();

        // Tuyệt đối bỏ qua notification/Socket.IO/telemetry để không dính stack trace & không can thiệp polling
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
            u.includes('generativelanguage.googleapis.com') ||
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
            u.includes('/attempt')
        );
    }

    function stripHtml(input) {
        if (!input || typeof input !== 'string') return '';
        return input
            .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
            .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
            .replace(/<br\s*\/?>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&quot;/gi, '"')
            .replace(/&#39;/gi, "'")
            .replace(/\s+/g, ' ')
            .trim();
    }

    function normalizeText(str) {
        return stripHtml(String(str || ''))
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim();
    }

    function extractMediaUrls(mediaList) {
        if (!Array.isArray(mediaList)) return [];
        return mediaList
            .map(m => (m && (m.url || m.src)) ? String(m.url || m.src) : '')
            .filter(Boolean);
    }

    function parseQuestionObject(rawQ) {
        if (!rawQ || typeof rawQ !== 'object') return null;
        const struct = rawQ.structure || rawQ;
        const id = String(rawQ._id || rawQ.id || rawQ.questionId || '');
        if (!id || !struct) return null;

        const queryObj = struct.query || rawQ.query || {};
        const qText = stripHtml(queryObj.text || rawQ.question || rawQ.text || '');
        const qMedia = extractMediaUrls(queryObj.media);
        const type = String(rawQ.type || struct.kind || 'MCQ').toUpperCase();

        const rawOpts = Array.isArray(struct.options)
            ? struct.options
            : (Array.isArray(rawQ.options) ? rawQ.options : []);

        const ansField = struct.answer !== undefined ? struct.answer : rawQ.answer;
        const correctIndexSet = new Set();

        if (typeof ansField === 'number' && ansField >= 0) {
            correctIndexSet.add(ansField);
        } else if (Array.isArray(ansField)) {
            ansField.forEach(item => {
                if (typeof item === 'number' && item >= 0) correctIndexSet.add(item);
                else if (item && typeof item === 'object' && typeof item.index === 'number') {
                    correctIndexSet.add(item.index);
                }
            });
        } else if (typeof ansField === 'string' && /^\d+$/.test(ansField.trim())) {
            correctIndexSet.add(parseInt(ansField.trim(), 10));
        }

        const options = rawOpts.map((opt, idx) => {
            const optText = stripHtml(opt?.text || opt?.value || '');
            const optMedia = extractMediaUrls(opt?.media);
            const markedCorrect = Boolean(
                opt?.correct === true ||
                opt?.isCorrect === true ||
                correctIndexSet.has(idx)
            );
            return {
                index: idx,
                text: optText,
                media: optMedia,
                isCorrect: markedCorrect
            };
        });

        let correctTexts = options.filter(o => o.isCorrect).map(o => o.text || (o.media[0] ? `[Image]` : `Option ${o.index + 1}`));

        // Handle BLANK / FILL / OPEN questions
        const isTextType = type.includes('BLANK') || type.includes('FILL') || type.includes('OPEN');
        if (isTextType) {
            const blankAnswers = [];
            if (typeof ansField === 'string' && ansField.trim()) {
                blankAnswers.push(stripHtml(ansField));
            } else if (Array.isArray(ansField)) {
                ansField.forEach(a => {
                    if (typeof a === 'string' && a.trim()) blankAnswers.push(stripHtml(a));
                    else if (a && typeof a === 'object' && (a.text || a.value)) {
                        blankAnswers.push(stripHtml(a.text || a.value));
                    }
                });
            }
            if (!blankAnswers.length && options.length) {
                options.forEach(o => {
                    if (o.text && (o.isCorrect || options.length === 1 || !ansField)) {
                        blankAnswers.push(o.text);
                    }
                });
            }
            if (blankAnswers.length) {
                correctTexts = [...new Set(blankAnswers.filter(Boolean))];
            }
        }

        const hasAnswer = correctTexts.length > 0 || options.some(o => o.isCorrect);

        if (!qText && !qMedia.length && !options.length) return null;

        return {
            id,
            type,
            question: qText || (qMedia.length ? '[Câu hỏi hình ảnh]' : ''),
            media: qMedia,
            options,
            correctTexts,
            hasAnswer
        };
    }

    function collectQuestionsFromObject(root) {
        const found = [];
        const visited = new Set();

        function walk(node, depth) {
            if (!node || typeof node !== 'object' || depth > 7 || visited.has(node)) return;
            visited.add(node);

            if (Array.isArray(node)) {
                for (const item of node) {
                    if (item && typeof item === 'object') {
                        if ((item._id || item.id) && (item.structure || item.query || item.options)) {
                            const parsed = parseQuestionObject(item);
                            if (parsed) found.push(parsed);
                        } else {
                            walk(item, depth + 1);
                        }
                    }
                }
                return;
            }

            if ((node._id || node.id) && (node.structure || (node.query && node.options))) {
                const parsed = parseQuestionObject(node);
                if (parsed) found.push(parsed);
            }

            for (const key of Object.keys(node)) {
                const val = node[key];
                if (val && typeof val === 'object') {
                    walk(val, depth + 1);
                }
            }
        }

        walk(root, 0);
        return found;
    }

    function handleInterceptedPayload(rawData, sourceUrl) {
        let json = rawData;
        if (typeof rawData === 'string') {
            const trimmed = rawData.trim();
            if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) return;
            try {
                json = JSON.parse(trimmed);
            } catch (_) {
                return;
            }
        }
        if (!json || typeof json !== 'object') return;

        const parsedList = collectQuestionsFromObject(json);
        if (!parsedList.length) return;

        let newCount = 0;
        let withAnswerCount = 0;

        for (const q of parsedList) {
            const prev = questionsMap.get(q.id);
            if (!prev) {
                questionsMap.set(q.id, q);
                newCount++;
            } else if (!prev.hasAnswer && q.hasAnswer) {
                questionsMap.set(q.id, q);
            } else if (q.question && !prev.question) {
                questionsMap.set(q.id, q);
            }
            if (q.hasAnswer) withAnswerCount++;
        }

        if (newCount > 0 || withAnswerCount > 0) {
            logInfo(`Captured ${parsedList.length} questions (${newCount} new, ${withAnswerCount} with answers) from ${sourceUrl}`);
            if (uiMounted) {
                renderAnswersMenu();
                startQuizSolver();
            }
        }
    }

    function installNetworkInterceptors() {
        // 1. Chỉ hook XMLHttpRequest.prototype.open (KHÔNG đụng vào prototype.send)
        const XHRProto = targetWindow.XMLHttpRequest && targetWindow.XMLHttpRequest.prototype;
        if (XHRProto && !XHRProto.__qkOpenHooked) {
            XHRProto.__qkOpenHooked = true;
            const origOpen = XHRProto.open;
            XHRProto.open = function (method, url, ...rest) {
                try {
                    const urlStr = typeof url === 'string'
                        ? url
                        : (url && url.href ? url.href : String(url || ''));
                    if (shouldInspectGameUrl(urlStr) && !this.__qkLoadBound) {
                        this.__qkLoadBound = true;
                        this.addEventListener('load', function () {
                            try {
                                if (this.status >= 200 && this.status < 300) {
                                    if (this.responseType === 'json' && this.response) {
                                        handleInterceptedPayload(this.response, urlStr);
                                    } else if ((!this.responseType || this.responseType === 'text') && this.responseText) {
                                        handleInterceptedPayload(this.responseText, urlStr);
                                    }
                                }
                            } catch (_) {}
                        });
                    }
                } catch (_) {}
                return origOpen.call(this, method, url, ...rest);
            };
        }

        // 2. Hook window.fetch có lọc URL
        if (typeof targetWindow.fetch === 'function' && !targetWindow.fetch.__qkHooked) {
            const origFetch = targetWindow.fetch;
            const hookedFetch = function (input, init) {
                const urlStr = typeof input === 'string'
                    ? input
                    : (input && typeof input.url === 'string' ? input.url : '');
                const inspect = shouldInspectGameUrl(urlStr);
                const promise = origFetch.apply(this, arguments);
                if (inspect) {
                    promise.then((res) => {
                        try {
                            if (!res || !res.ok) return;
                            const ct = (res.headers && res.headers.get('content-type')) || '';
                            if (ct && !ct.includes('json') && !ct.includes('text')) return;
                            res.clone().text().then((txt) => {
                                if (txt) handleInterceptedPayload(txt, urlStr);
                            }).catch(() => {});
                        } catch (_) {}
                    }).catch(() => {});
                }
                return promise;
            };
            hookedFetch.__qkHooked = true;
            targetWindow.fetch = hookedFetch;
        }
    }

    // ================= DOM QUESTION & OPTION DETECTION =================
    function getDomQuestionText() {
        const selectors = [
            '[data-testid="question-container-text"]',
            '[data-testid="question-text"]',
            '.question-text-color',
            '.question-text',
            '[class*="question-text"]',
            '[class*="query-text"]',
            '.resizeable-text'
        ];
        for (const sel of selectors) {
            const el = document.querySelector(sel);
            if (el) {
                const txt = stripHtml(el.innerText || el.textContent || '');
                if (txt) return txt;
            }
        }
        return '';
    }

    function getDomQuestionImages() {
        const container = document.querySelector('[data-testid*="question"], [class*="question-container"], [class*="query"]');
        if (!container) return [];
        return Array.from(container.querySelectorAll('img'))
            .map(img => img.src || '')
            .filter(src => src && !src.startsWith('data:image/svg'));
    }

    function getDomOptionButtons() {
        const selectors = [
            '[data-testid^="option-"]',
            '[data-testid*="option"]',
            'button.option',
            '.option-inner',
            '.option',
            '[class*="option-card"]',
            '[role="option"]'
        ];

        const raw = [];
        for (const sel of selectors) {
            document.querySelectorAll(sel).forEach(el => {
                if (el.closest('#qk-helper-host') || el.hasAttribute('data-qk-injected')) return;
                const rect = el.getBoundingClientRect();
                if (rect.width > 20 && rect.height > 20) {
                    raw.push(el);
                }
            });
            if (raw.length >= 2) break;
        }

        // Deduplicate parent/child wrappers
        return raw.filter(el => !raw.some(other => other !== el && el.contains(other)));
    }

    function getOptionInfo(el, idx) {
        const text = stripHtml(el.innerText || el.textContent || '');
        const imgs = Array.from(el.querySelectorAll('img'))
            .map(img => img.src || '')
            .filter(Boolean);
        return { el, idx, text, norm: normalizeText(text), imgs };
    }

    function findMatchingQuestion() {
        if (!questionsMap.size) return null;

        // 1. Check DOM question id attributes
        const idAttrEl = document.querySelector('[data-quesid], [data-question-id], [data-testid*="question-"]');
        if (idAttrEl) {
            const attrId = idAttrEl.getAttribute('data-quesid') || idAttrEl.getAttribute('data-question-id');
            if (attrId && questionsMap.has(attrId)) {
                return questionsMap.get(attrId);
            }
        }

        const domQ = normalizeText(getDomQuestionText());
        const domOpts = getDomOptionButtons().map(getOptionInfo);

        // 2. Match by question text (avoid operator precedence bug & empty string match)
        if (domQ && domQ.length >= 3) {
            for (const qData of questionsMap.values()) {
                const qNorm = normalizeText(qData.question);
                if (!qNorm) continue;
                if (qNorm === domQ || (qNorm.length >= 8 && (domQ.includes(qNorm) || qNorm.includes(domQ)))) {
                    return qData;
                }
            }
        }

        // 3. Fallback: match by option overlap (useful for image/short questions)
        if (domOpts.length >= 2) {
            let bestMatch = null;
            let bestScore = 0;
            for (const qData of questionsMap.values()) {
                if (!qData.options.length) continue;
                let score = 0;
                for (const dOpt of domOpts) {
                    if (dOpt.norm && qData.options.some(o => normalizeText(o.text) === dOpt.norm)) {
                        score++;
                    } else if (dOpt.imgs.length && qData.options.some(o => o.media.some(m => dOpt.imgs.some(di => di.includes(m) || m.includes(di))))) {
                        score++;
                    }
                }
                if (score >= 2 && score > bestScore) {
                    bestScore = score;
                    bestMatch = qData;
                }
            }
            if (bestMatch) return bestMatch;
        }

        return null;
    }

    function getCurrentQuestionId() {
        const matched = findMatchingQuestion();
        return matched ? matched.id : null;
    }

    // ================= PAGE HIGHLIGHT STYLES & INJECTION =================
    function ensurePageStyles() {
        let styleEl = document.getElementById('qk-page-styles');
        if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = 'qk-page-styles';
            (document.head || document.documentElement).appendChild(styleEl);
        }
        styleEl.textContent = `
            :root { --qk-ans-color: ${answerColor}; }
            .qk-correct-ans {
                outline: 3px solid var(--qk-ans-color) !important;
                box-shadow: 0 0 14px color-mix(in srgb, var(--qk-ans-color) 55%, transparent) !important;
                position: relative !important;
            }
            .qk-correct-ans.qk-ans-hidden {
                outline: none !important;
                box-shadow: none !important;
            }
            .qk-ans-badge {
                position: absolute !important;
                top: 6px !important;
                right: 6px !important;
                width: 24px !important;
                height: 24px !important;
                border-radius: 50% !important;
                background: var(--qk-ans-color) !important;
                color: #ffffff !important;
                font-weight: 800 !important;
                font-size: 14px !important;
                line-height: 24px !important;
                text-align: center !important;
                z-index: 9999 !important;
                pointer-events: none !important;
                box-shadow: 0 2px 8px rgba(0,0,0,0.35) !important;
            }
            .qk-blank-hint {
                display: inline-flex !important;
                align-items: center !important;
                gap: 6px !important;
                margin: 8px 0 !important;
                padding: 6px 12px !important;
                border-radius: 10px !important;
                background: rgba(19, 23, 35, 0.92) !important;
                border: 2px solid var(--qk-ans-color) !important;
                color: #ffffff !important;
                font-size: 14px !important;
                font-weight: 600 !important;
                z-index: 9999 !important;
            }
            .qk-ans-hidden .qk-ans-badge,
            .qk-blank-hint.qk-ans-hidden {
                display: none !important;
            }
        `;
    }

    function applyAnswerColorTheme(color) {
        answerColor = color || DEFAULT_ANSWER_COLOR;
        GM_setValue('answerColor', answerColor);
        ensurePageStyles();
        if (shadow) {
            shadow.host.style.setProperty('--ans-color', answerColor);
        }
    }

    function clearInjectedAnswers() {
        document.querySelectorAll('.qk-correct-ans').forEach(el => {
            el.classList.remove('qk-correct-ans', 'qk-ans-hidden');
        });
        document.querySelectorAll('[data-qk-injected="true"]').forEach(el => el.remove());
    }

    function markOptionCorrect(el) {
        if (!el) return;
        ensurePageStyles();
        el.classList.add('qk-correct-ans');
        if (!ansEnabled) el.classList.add('qk-ans-hidden');

        if (!el.querySelector('.qk-ans-badge')) {
            const badge = document.createElement('span');
            badge.className = 'qk-ans-badge';
            badge.setAttribute('data-qk-injected', 'true');
            badge.textContent = '✓';
            el.appendChild(badge);
        }
    }

    function injectBlankAnswerHint(answerTexts) {
        if (!answerTexts || !answerTexts.length) return;
        ensurePageStyles();

        const targetInput = document.querySelector('input[type="text"], textarea, [data-testid*="fill-in-the-blank"], [contenteditable="true"]');
        const anchor = targetInput ? (targetInput.parentElement || targetInput) : document.querySelector('[data-testid*="question"], .question-text-color, .question-text');
        if (!anchor) return;

        if (anchor.parentElement && anchor.parentElement.querySelector('.qk-blank-hint')) return;

        const hint = document.createElement('div');
        hint.className = 'qk-blank-hint' + (ansEnabled ? '' : ' qk-ans-hidden');
        hint.setAttribute('data-qk-injected', 'true');
        hint.textContent = `✓ Đáp án: ${answerTexts.join(' | ')}`;
        anchor.insertAdjacentElement('afterend', hint);
    }

    function toggleAllInjectedAnswers(show) {
        document.querySelectorAll('.qk-correct-ans, .qk-blank-hint').forEach(el => {
            el.classList.toggle('qk-ans-hidden', !show);
        });
    }

    function toggleAnswersEn(nextState) {
        ansEnabled = typeof nextState === 'boolean' ? nextState : !ansEnabled;
        GM_setValue('ansEnabled', ansEnabled);
        toggleAllInjectedAnswers(ansEnabled);
        if (shadow) {
            const cb = shadow.querySelector('#toggle-ans');
            if (cb) cb.checked = ansEnabled;
        }
        if (ansEnabled) startQuizSolver();
    }

    // ================= SOLVERS =================
    function highlightCorrectAnswers(qIdOrObj) {
        const qData = typeof qIdOrObj === 'string' ? questionsMap.get(qIdOrObj) : qIdOrObj;
        if (!qData || !qData.hasAnswer) return false;

        clearInjectedAnswers();

        const isTextType = qData.type.includes('BLANK') || qData.type.includes('FILL') || qData.type.includes('OPEN');
        if (isTextType || !qData.options.length) {
            injectBlankAnswerHint(qData.correctTexts);
            return qData.correctTexts.length > 0;
        }

        const domOpts = getDomOptionButtons().map(getOptionInfo);
        if (!domOpts.length) return false;

        const correctOpts = qData.options.filter(o => o.isCorrect);
        let matchedAny = false;

        for (const cOpt of correctOpts) {
            const cNorm = normalizeText(cOpt.text);
            let matchedEl = null;

            // 1. Match by text
            if (cNorm) {
                const found = domOpts.find(d => d.norm === cNorm || (cNorm.length >= 4 && (d.norm.includes(cNorm) || cNorm.includes(d.norm))));
                if (found) matchedEl = found.el;
            }

            // 2. Match by image URL (handling image-only options)
            if (!matchedEl && cOpt.media.length) {
                const foundImg = domOpts.find(d =>
                    d.imgs.some(di => cOpt.media.some(cm => di.includes(cm) || cm.includes(di)))
                );
                if (foundImg) matchedEl = foundImg.el;
            }

            // 3. Fallback by index when options have no text/media or exact count aligns
            if (!matchedEl && domOpts[cOpt.index] && !cNorm && !cOpt.media.length) {
                matchedEl = domOpts[cOpt.index].el;
            }

            if (matchedEl) {
                markOptionCorrect(matchedEl);
                matchedAny = true;
            }
        }

        if (!matchedAny && qData.correctTexts.length) {
            injectBlankAnswerHint(qData.correctTexts);
            matchedAny = true;
        }

        return matchedAny;
    }

    function parseAiReply(replyText) {
        const result = { answers: [], indices: [] };
        if (!replyText) return result;

        const jsonMatch = replyText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            try {
                const obj = JSON.parse(jsonMatch[0]);
                if (Array.isArray(obj.answers)) result.answers = obj.answers.map(a => String(a).trim()).filter(Boolean);
                if (Array.isArray(obj.indices)) result.indices = obj.indices.map(n => parseInt(n, 10)).filter(n => !Number.isNaN(n));
                if (result.answers.length || result.indices.length) return result;
            } catch (_) {}
        }

        const lines = replyText.split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
        for (const line of lines) {
            if (/^\d+$/.test(line)) result.indices.push(parseInt(line, 10));
            else result.answers.push(line);
        }
        return result;
    }

    async function highlightCorrectAnswersAI() {
        if (!aiEnabled) return false;
        const domQ = getDomQuestionText();
        const domOpts = getDomOptionButtons().map(getOptionInfo);
        const qImgs = getDomQuestionImages();

        if (!domQ && !qImgs.length && !domOpts.length) return false;

        const cacheKey = `${normalizeText(domQ)}::${domOpts.map(o => o.norm).join('|')}`;
        if (aiCache.has(cacheKey)) {
            applyAiMatchToDom(aiCache.get(cacheKey), domOpts);
            setAiIndicatorColor(uiAccentColor);
            return true;
        }

        if (aiInFlight.has(cacheKey)) return false;
        aiInFlight.add(cacheKey);
        setAiIndicatorColor('#f59e0b');

        try {
            let prompt = `Question: ${domQ || '[Image Question]'}\n`;
            if (qImgs.length) prompt += `Question Image URLs: ${qImgs.join(', ')}\n`;
            if (domOpts.length) {
                prompt += 'Options:\n';
                domOpts.forEach((o, i) => {
                    const desc = o.text || (o.imgs.length ? `[Image: ${o.imgs[0]}]` : '[Empty]');
                    prompt += `${i + 1}. ${desc}\n`;
                });
            } else {
                prompt += 'Question Type: Fill in the blank / Open ended. Provide the exact short answer.\n';
            }

            const { reply } = await callAiWithMultiFallback(prompt);
            const parsed = parseAiReply(reply);
            aiCache.set(cacheKey, parsed);
            applyAiMatchToDom(parsed, domOpts);
            setAiIndicatorColor(uiAccentColor);
            return true;
        } catch (err) {
            setAiIndicatorColor('#ef4444');
            showToast(`AI lỗi: ${err.message}`, 'error');
            return false;
        } finally {
            aiInFlight.delete(cacheKey);
        }
    }

    function applyAiMatchToDom(parsed, domOpts) {
        clearInjectedAnswers();
        if (!domOpts.length) {
            if (parsed.answers.length) injectBlankAnswerHint(parsed.answers);
            return;
        }

        let matched = false;
        // Match by text first (safe against shuffled options)
        for (const ans of parsed.answers) {
            const normAns = normalizeText(ans);
            if (!normAns) continue;
            const found = domOpts.find(o => o.norm === normAns || (normAns.length >= 3 && (o.norm.includes(normAns) || normAns.includes(o.norm))));
            if (found) {
                markOptionCorrect(found.el);
                matched = true;
            }
        }

        // Match by 1-based index
        if (!matched && parsed.indices.length) {
            for (const idx1 of parsed.indices) {
                const target = domOpts[idx1 - 1];
                if (target) {
                    markOptionCorrect(target.el);
                    matched = true;
                }
            }
        }

        if (!matched && parsed.answers.length) {
            injectBlankAnswerHint(parsed.answers);
        }
    }

    function startQuizSolver() {
        const domQ = getDomQuestionText();
        const domOpts = getDomOptionButtons();
        if (!domQ && !domOpts.length) return;

        const currentKey = `${normalizeText(domQ)}::${domOpts.length}`;
        const matched = findMatchingQuestion();

        if (matched && matched.hasAnswer) {
            if (currentKey !== lastSolvedKey || !document.querySelector('.qk-correct-ans, .qk-blank-hint')) {
                const ok = highlightCorrectAnswers(matched);
                if (ok) lastSolvedKey = currentKey;
            }
            return;
        }

        if (aiEnabled && currentKey !== lastSolvedKey) {
            lastSolvedKey = currentKey;
            highlightCorrectAnswersAI();
        }
    }

    function setupDomObserver() {
        const target = document.body || document.documentElement;
        if (!target) return;

        const observer = new MutationObserver((mutations) => {
            // Bỏ qua mutation do chính UI hoặc badge của script tạo ra
            const allSelf = mutations.every(m => {
                const t = m.target;
                return t && (t.id === 'qk-helper-host' || (t.closest && t.closest('#qk-helper-host')) || (t.hasAttribute && t.hasAttribute('data-qk-injected')));
            });
            if (allSelf) return;

            clearTimeout(observerTimer);
            observerTimer = setTimeout(() => {
                startQuizSolver();
            }, 180);
        });

        observer.observe(target, { childList: true, subtree: true });
    }

    // ================= THEME & LOGO HELPERS =================
    function verifyBackgroundColor(hex) {
        if (!hex || typeof hex !== 'string') return DEFAULT_UI_BG_COLOR;
        const clean = hex.trim();
        return /^#[0-9a-fA-F]{6}$/.test(clean) ? clean : DEFAULT_UI_BG_COLOR;
    }

    function hexToRgb(hex) {
        const valid = verifyBackgroundColor(hex).slice(1);
        return {
            r: parseInt(valid.slice(0, 2), 16),
            g: parseInt(valid.slice(2, 4), 16),
            b: parseInt(valid.slice(4, 6), 16)
        };
    }

    function applyUiThemeColors(accentHex, bgHex) {
        uiAccentColor = /^#[0-9a-fA-F]{6}$/.test(accentHex || '') ? accentHex : DEFAULT_UI_ACCENT_COLOR;
        uiBgColor = verifyBackgroundColor(bgHex);
        GM_setValue('uiAccentColor', uiAccentColor);
        GM_setValue('uiBgColor', uiBgColor);

        if (!shadow) return;
        const { r, g, b } = hexToRgb(uiBgColor);
        const topRgba = `rgba(${r}, ${g}, ${b}, 0.92)`;
        const botRgba = `rgba(${Math.max(0, r - 8)}, ${Math.max(0, g - 8)}, ${Math.max(0, b - 6)}, 0.96)`;

        shadow.host.style.setProperty('--ui-accent', uiAccentColor);
        shadow.host.style.setProperty('--ui-bg-top', topRgba);
        shadow.host.style.setProperty('--ui-bg-bottom', botRgba);
    }

    function applyLogoToElement(container, url) {
        if (!container) return;
        container.innerHTML = '';
        const img = document.createElement('img');
        img.src = url || DEFAULT_LOGO_URL;
        img.alt = 'QK';
        img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;';
        img.onerror = () => {
            container.innerHTML = '<span class="qk-logo-fallback">QK</span>';
        };
        container.appendChild(img);
    }

    function updateLogoEverywhere(newUrl) {
        logoUrl = (newUrl && newUrl.trim()) ? newUrl.trim() : DEFAULT_LOGO_URL;
        GM_setValue('logoUrl', logoUrl);
        if (!shadow) return;
        applyLogoToElement(shadow.querySelector('#qk-main-logo'), logoUrl);
        applyLogoToElement(shadow.querySelector('#qk-settings-logo-preview'), logoUrl);
    }

    function setAiIndicatorColor(color) {
        if (!shadow) return;
        const dot = shadow.querySelector('#main-ai-indicator');
        if (dot) {
            dot.style.background = color || uiAccentColor;
            dot.style.boxShadow = `0 0 8px ${color || uiAccentColor}`;
        }
    }

    // ================= UI RENDERERS =================
    function renderAnswersMenu() {
        if (!shadow) return;
        const listEl = shadow.querySelector('#answers-list');
        const countEl = shadow.querySelector('#captured-count');
        const searchVal = normalizeText(shadow.querySelector('#answers-search')?.value || '');

        if (countEl) countEl.textContent = `${questionsMap.size} câu`;
        if (!listEl) return;

        const items = Array.from(questionsMap.values()).filter(q => {
            if (!searchVal) return true;
            const hay = normalizeText(q.question + ' ' + q.correctTexts.join(' '));
            return hay.includes(searchVal);
        });

        if (!items.length) {
            listEl.innerHTML = `<div class="qk-empty">Chưa có câu hỏi nào khớp. Vào trận để script tự bắt API.</div>`;
            return;
        }

        listEl.innerHTML = '';
        items.forEach((q, idx) => {
            const card = document.createElement('div');
            card.className = 'answer-item';

            const qTitle = document.createElement('div');
            qTitle.className = 'q-title';
            qTitle.textContent = `${idx + 1}. ${q.question || '[Hình ảnh]'}`;
            card.appendChild(qTitle);

            const pillsWrap = document.createElement('div');
            pillsWrap.className = 'pills-wrap';

            if (q.correctTexts.length) {
                q.correctTexts.forEach(ansText => {
                    const pill = document.createElement('button');
                    pill.className = 'ans-pill';
                    pill.type = 'button';
                    pill.title = 'Bấm để copy';
                    pill.innerHTML = `<span class="text">✓ ${ansText}</span>`;
                    pill.addEventListener('click', () => {
                        navigator.clipboard?.writeText(ansText).then(() => {
                            showToast(`Đã copy: ${ansText.slice(0, 35)}`, 'success');
                        }).catch(() => {});
                    });
                    pillsWrap.appendChild(pill);
                });
            } else {
                const noAns = document.createElement('span');
                noAns.className = 'no-ans';
                noAns.textContent = 'Chế độ này ẩn đáp án gốc (dùng AI Answer)';
                pillsWrap.appendChild(noAns);
            }

            card.appendChild(pillsWrap);
            listEl.appendChild(card);
        });
    }

    function renderApiProfiles() {
        if (!shadow) return;
        const container = shadow.querySelector('#api-profiles-list');
        if (!container) return;

        if (!apiProfiles.length) {
            container.innerHTML = `<div class="qk-empty">Chưa có API Key nào. Hãy thêm Gemini hoặc OpenAI key bên trên.</div>`;
            return;
        }

        container.innerHTML = '';
        apiProfiles.forEach(p => {
            const isActive = p.id === activeApiId;
            const row = document.createElement('div');
            row.className = `api-profile-row ${isActive ? 'active' : ''}`;

            const masked = p.key.length > 10 ? `${p.key.slice(0, 6)}...${p.key.slice(-4)}` : '••••••';
            const statusClass = p.status === 'ok' ? 'ok' : (p.status === 'error' ? 'err' : 'idle');

            row.innerHTML = `
                <div class="api-meta" data-action="select">
                    <span class="api-dot ${statusClass}"></span>
                    <div>
                        <div class="api-name">${p.name} <span class="api-badge">${p.provider.toUpperCase()}</span></div>
                        <div class="api-key-mask">${masked}</div>
                    </div>
                </div>
                <div class="api-actions">
                    <button type="button" class="mini-btn" data-action="test">Test</button>
                    <button type="button" class="mini-btn danger" data-action="delete">Xóa</button>
                </div>
            `;

            row.querySelector('[data-action="select"]').addEventListener('click', () => {
                activeApiId = p.id;
                saveApiProfiles();
                renderApiProfiles();
                showToast(`Đã chọn ${p.name}`, 'info');
            });

            row.querySelector('[data-action="test"]').addEventListener('click', () => testApi(p.id));

            row.querySelector('[data-action="delete"]').addEventListener('click', () => {
                apiProfiles = apiProfiles.filter(item => item.id !== p.id);
                if (activeApiId === p.id) {
                    activeApiId = apiProfiles[0]?.id || '';
                }
                saveApiProfiles();
                renderApiProfiles();
                showToast(`Đã xóa ${p.name}`, 'info');
            });

            container.appendChild(row);
        });
    }

    // ================= DRAG, TOGGLE & SHORTCUTS =================
    function setupDragBehavior(mainEl, handleEl) {
        let dragging = false;
        let startX = 0;
        let startY = 0;
        let origLeft = 0;
        let origTop = 0;

        handleEl.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button, input, select')) return;
            dragging = true;
            startX = e.clientX;
            startY = e.clientY;
            const rect = mainEl.getBoundingClientRect();
            origLeft = rect.left;
            origTop = rect.top;
            mainEl.style.right = 'auto';
            mainEl.style.bottom = 'auto';
            mainEl.style.left = `${origLeft}px`;
            mainEl.style.top = `${origTop}px`;
            handleEl.setPointerCapture?.(e.pointerId);
        });

        window.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            const nextLeft = Math.max(8, Math.min(window.innerWidth - 64, origLeft + dx));
            const nextTop = Math.max(8, Math.min(window.innerHeight - 64, origTop + dy));
            mainEl.style.left = `${nextLeft}px`;
            mainEl.style.top = `${nextTop}px`;
        });

        window.addEventListener('pointerup', () => {
            if (!dragging) return;
            dragging = false;
            GM_setValue('uiPos', {
                left: mainEl.style.left,
                top: mainEl.style.top
            });
        });
    }

    function setUiVisibility(hidden) {
        isUiHidden = hidden;
        if (!shadow) return;
        const main = shadow.querySelector('.main');
        if (main) {
            main.classList.toggle('qk-ui-hidden', isUiHidden);
        }
    }

    function setupGlobalShowHideShortcuts() {
        // PC: Nhấn và nhả duy nhất phím Ctrl (bỏ qua Ctrl+C, Ctrl+V, tổ hợp phím)
        let ctrlDownAlone = false;

        window.addEventListener('keydown', (e) => {
            if (e.key === 'Control' && !e.repeat) {
                ctrlDownAlone = true;
            } else if (e.key !== 'Control') {
                ctrlDownAlone = false;
            }
        }, true);

        window.addEventListener('keyup', (e) => {
            if (e.key === 'Control' && ctrlDownAlone) {
                ctrlDownAlone = false;
                setUiVisibility(!isUiHidden);
            }
        }, true);

        window.addEventListener('blur', () => {
            ctrlDownAlone = false;
        });

        // Mobile: Chạm đồng thời 3 ngón tay (<= 500ms, di chuyển <= 25px)
        let threeFinger = null;

        window.addEventListener('touchstart', (e) => {
            if (e.touches.length === 3) {
                threeFinger = {
                    startTime: Date.now(),
                    maxMove: 0,
                    starts: Array.from(e.touches).map(t => ({ id: t.identifier, x: t.clientX, y: t.clientY }))
                };
            } else if (e.touches.length > 3) {
                threeFinger = null;
            }
        }, { passive: true, capture: true });

        window.addEventListener('touchmove', (e) => {
            if (!threeFinger) return;
            for (const t of Array.from(e.touches)) {
                const start = threeFinger.starts.find(s => s.id === t.identifier);
                if (start) {
                    const dist = Math.hypot(t.clientX - start.x, t.clientY - start.y);
                    if (dist > threeFinger.maxMove) threeFinger.maxMove = dist;
                }
            }
        }, { passive: true, capture: true });

        window.addEventListener('touchend', (e) => {
            if (!threeFinger) return;
            if (e.touches.length === 0) {
                const elapsed = Date.now() - threeFinger.startTime;
                if (elapsed <= 500 && threeFinger.maxMove <= 25) {
                    setUiVisibility(!isUiHidden);
                }
                threeFinger = null;
            }
        }, { passive: true, capture: true });
    }

    function setupToggleControls() {
        if (!shadow) return;
        const main = shadow.querySelector('.main');

        // Pin & Hide
        const pinBtn = shadow.querySelector('#btn-pin');
        pinBtn.addEventListener('click', () => {
            isPinned = !isPinned;
            main.classList.toggle('pinned', isPinned);
            pinBtn.classList.toggle('active', isPinned);
        });

        shadow.querySelector('#btn-hide').addEventListener('click', () => {
            setUiVisibility(true);
            showToast('Đã ẩn menu (nhấn Ctrl hoặc chạm 3 ngón để mở lại)', 'info');
        });

        // Tabs
        shadow.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                currentTab = btn.dataset.tab;
                shadow.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
                shadow.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.dataset.panel === currentTab));
            });
        });

        // Main switches
        const cbAns = shadow.querySelector('#toggle-ans');
        cbAns.checked = ansEnabled;
        cbAns.addEventListener('change', () => toggleAnswersEn(cbAns.checked));

        const cbAi = shadow.querySelector('#toggle-ai');
        cbAi.checked = aiEnabled;
        cbAi.addEventListener('change', () => {
            aiEnabled = cbAi.checked;
            GM_setValue('aiEnabled', aiEnabled);
            if (aiEnabled) {
                lastSolvedKey = '';
                startQuizSolver();
            }
        });

        const cbAnti = shadow.querySelector('#toggle-anticheat');
        cbAnti.checked = antiCheatEnabled;
        cbAnti.addEventListener('change', () => {
            antiCheatEnabled = cbAnti.checked;
            GM_setValue('antiCheatEnabled', antiCheatEnabled);
            showToast(`Anti-Cheat: ${antiCheatEnabled ? 'BẬT' : 'TẮT'}`, 'info');
        });

        shadow.querySelector('#btn-solve-now').addEventListener('click', () => {
            lastSolvedKey = '';
            startQuizSolver();
            showToast('Đã quét câu hỏi hiện tại', 'info');
        });

        // Answers search
        shadow.querySelector('#answers-search').addEventListener('input', renderAnswersMenu);

        // AI tab controls
        const cbFallback = shadow.querySelector('#toggle-fallback');
        cbFallback.checked = autoFallbackApi;
        cbFallback.addEventListener('change', () => {
            autoFallbackApi = cbFallback.checked;
            GM_setValue('autoFallbackApi', autoFallbackApi);
        });

        shadow.querySelector('#btn-add-api').addEventListener('click', () => {
            const nameInput = shadow.querySelector('#new-api-name');
            const providerSelect = shadow.querySelector('#new-api-provider');
            const keyInput = shadow.querySelector('#new-api-key');

            const key = keyInput.value.trim();
            if (!key) {
                showToast('Vui lòng nhập API Key', 'error');
                return;
            }
            const provider = providerSelect.value === 'openai' ? 'openai' : 'gemini';
            const name = nameInput.value.trim() || `${provider === 'openai' ? 'OpenAI' : 'Gemini'} #${apiProfiles.length + 1}`;
            const profile = {
                id: 'api_' + Date.now(),
                name,
                provider,
                key,
                status: 'untested'
            };

            apiProfiles.push(profile);
            activeApiId = profile.id;
            saveApiProfiles();
            renderApiProfiles();

            nameInput.value = '';
            keyInput.value = '';
            showToast(`Đã lưu ${name}`, 'success');
        });

        // Settings tab
        const cbNotif = shadow.querySelector('#toggle-notif');
        cbNotif.checked = notificationsEnabled;
        cbNotif.addEventListener('change', () => {
            notificationsEnabled = cbNotif.checked;
            GM_setValue('notificationsEnabled', notificationsEnabled);
        });

        const logoInput = shadow.querySelector('#input-logo-url');
        logoInput.value = logoUrl;
        logoInput.addEventListener('change', () => {
            updateLogoEverywhere(logoInput.value);
            showToast('Đã lưu Logo mới', 'success');
        });
        shadow.querySelector('#btn-reset-logo').addEventListener('click', () => {
            logoInput.value = DEFAULT_LOGO_URL;
            updateLogoEverywhere(DEFAULT_LOGO_URL);
            showToast('Đã khôi phục Logo mặc định', 'info');
        });

        // Theme pickers & swatches
        const accentPicker = shadow.querySelector('#picker-ui-accent');
        const bgPicker = shadow.querySelector('#picker-ui-bg');
        const ansPicker = shadow.querySelector('#picker-ans-color');

        accentPicker.value = uiAccentColor;
        bgPicker.value = uiBgColor;
        ansPicker.value = answerColor;

        accentPicker.addEventListener('input', () => applyUiThemeColors(accentPicker.value, uiBgColor));
        bgPicker.addEventListener('input', () => applyUiThemeColors(uiAccentColor, bgPicker.value));
        ansPicker.addEventListener('input', () => applyAnswerColorTheme(ansPicker.value));

        shadow.querySelectorAll('[data-swatch-accent]').forEach(btn => {
            btn.addEventListener('click', () => {
                accentPicker.value = btn.dataset.swatchAccent;
                applyUiThemeColors(btn.dataset.swatchAccent, uiBgColor);
            });
        });

        shadow.querySelectorAll('[data-swatch-bg]').forEach(btn => {
            btn.addEventListener('click', () => {
                bgPicker.value = btn.dataset.swatchBg;
                applyUiThemeColors(uiAccentColor, btn.dataset.swatchBg);
            });
        });

        shadow.querySelectorAll('[data-swatch-ans]').forEach(btn => {
            btn.addEventListener('click', () => {
                ansPicker.value = btn.dataset.swatchAns;
                applyAnswerColorTheme(btn.dataset.swatchAns);
            });
        });

        shadow.querySelector('#btn-reset-theme').addEventListener('click', () => {
            accentPicker.value = DEFAULT_UI_ACCENT_COLOR;
            bgPicker.value = DEFAULT_UI_BG_COLOR;
            ansPicker.value = DEFAULT_ANSWER_COLOR;
            applyUiThemeColors(DEFAULT_UI_ACCENT_COLOR, DEFAULT_UI_BG_COLOR);
            applyAnswerColorTheme(DEFAULT_ANSWER_COLOR);
            showToast('Đã khôi phục màu mặc định', 'info');
        });
    }

    // ================= SHADOW DOM UI MOUNT =================
    function toLoad() {
        if (uiMounted || !document.body) return;
        uiMounted = true;

        uiHost = document.createElement('div');
        uiHost.id = 'qk-helper-host';
        uiHost.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
        document.body.appendChild(uiHost);

        shadow = uiHost.attachShadow({ mode: 'open' });

        shadow.innerHTML = `
            <style>
                :host {
                    --ui-accent: ${uiAccentColor};
                    --ui-bg-top: rgba(19, 23, 35, 0.92);
                    --ui-bg-bottom: rgba(11, 15, 29, 0.96);
                    --ans-color: ${answerColor};
                    font-family: 'Segoe UI', Inter, system-ui, -apple-system, sans-serif;
                }
                * { box-sizing: border-box; }

                .main {
                    position: fixed;
                    top: 16px;
                    right: 16px;
                    width: 48px;
                    height: 48px;
                    border-radius: 16px;
                    background: linear-gradient(160deg, var(--ui-bg-top), var(--ui-bg-bottom));
                    backdrop-filter: blur(16px);
                    -webkit-backdrop-filter: blur(16px);
                    border: 1px solid rgba(255,255,255,0.14);
                    box-shadow: 0 12px 34px rgba(0,0,0,0.45);
                    color: #eef2ff;
                    overflow: hidden;
                    pointer-events: auto;
                    transition: width 0.24s cubic-bezier(.22,1,.36,1), height 0.24s cubic-bezier(.22,1,.36,1), border-radius 0.22s ease, opacity 0.2s ease, transform 0.2s ease;
                    display: flex;
                    flex-direction: column;
                }
                .main:hover,
                .main.pinned {
                    width: 348px;
                    height: 452px;
                    border-radius: 18px;
                }
                .main.qk-ui-hidden {
                    opacity: 0 !important;
                    pointer-events: none !important;
                    transform: scale(0.92);
                }

                .header {
                    height: 48px;
                    min-height: 48px;
                    padding: 0 10px;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    cursor: grab;
                    border-bottom: 1px solid rgba(255,255,255,0.08);
                    user-select: none;
                }
                .header:active { cursor: grabbing; }

                .logo-box {
                    width: 30px;
                    height: 30px;
                    min-width: 30px;
                    border-radius: 10px;
                    overflow: hidden;
                    background: rgba(255,255,255,0.08);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border: 1px solid rgba(255,255,255,0.16);
                }
                .qk-logo-fallback {
                    font-size: 12px;
                    font-weight: 800;
                    color: var(--ui-accent);
                }

                .title-wrap {
                    flex: 1;
                    min-width: 0;
                    opacity: 0;
                    transition: opacity 0.18s ease;
                }
                .main:hover .title-wrap,
                .main.pinned .title-wrap { opacity: 1; }

                .title-text {
                    font-size: 13px;
                    font-weight: 700;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
                .sub-text {
                    font-size: 10px;
                    color: rgba(255,255,255,0.58);
                }

                #main-ai-indicator {
                    width: 8px;
                    height: 8px;
                    border-radius: 50%;
                    background: var(--ui-accent);
                    box-shadow: 0 0 8px var(--ui-accent);
                    opacity: 0;
                    transition: opacity 0.18s ease;
                    flex-shrink: 0;
                }
                .main:hover #main-ai-indicator,
                .main.pinned #main-ai-indicator {
                    opacity: 1;
                }

                .hdr-actions {
                    display: flex;
                    align-items: center;
                    gap: 4px;
                    opacity: 0;
                    transition: opacity 0.18s ease;
                }
                .main:hover .hdr-actions,
                .main.pinned .hdr-actions { opacity: 1; }

                .icon-btn {
                    width: 26px;
                    height: 26px;
                    border-radius: 8px;
                    border: 1px solid rgba(255,255,255,0.1);
                    background: rgba(255,255,255,0.06);
                    color: #e2e8f0;
                    cursor: pointer;
                    font-size: 12px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .icon-btn:hover { background: rgba(255,255,255,0.14); }
                .icon-btn.active {
                    background: var(--ui-accent);
                    color: #0b0f1d;
                    border-color: var(--ui-accent);
                }

                .body {
                    flex: 1;
                    display: flex;
                    flex-direction: column;
                    min-height: 0;
                    opacity: 0;
                    pointer-events: none;
                    transition: opacity 0.18s ease;
                }
                .main:hover .body,
                .main.pinned .body {
                    opacity: 1;
                    pointer-events: auto;
                }

                .tabs {
                    display: grid;
                    grid-template-columns: repeat(4, 1fr);
                    gap: 4px;
                    padding: 8px 10px;
                    border-bottom: 1px solid rgba(255,255,255,0.07);
                }
                .tab-btn {
                    padding: 6px 4px;
                    border-radius: 9px;
                    border: none;
                    background: transparent;
                    color: rgba(255,255,255,0.65);
                    font-size: 11px;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.15s ease;
                }
                .tab-btn.active {
                    background: color-mix(in srgb, var(--ui-accent) 22%, transparent);
                    color: var(--ui-accent);
                }

                .tab-panel {
                    display: none;
                    flex: 1;
                    overflow-y: auto;
                    padding: 10px 12px;
                    gap: 10px;
                    flex-direction: column;
                }
                .tab-panel.active { display: flex; }

                .tab-panel::-webkit-scrollbar { width: 5px; }
                .tab-panel::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.16); border-radius: 99px; }

                .card {
                    background: rgba(255,255,255,0.04);
                    border: 1px solid rgba(255,255,255,0.08);
                    border-radius: 12px;
                    padding: 10px;
                    display: flex;
                    flex-direction: column;
                    gap: 8px;
                }

                .switch-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    font-size: 12.5px;
                }
                .switch-desc {
                    font-size: 10.5px;
                    color: rgba(255,255,255,0.52);
                }

                .switch {
                    position: relative;
                    width: 38px;
                    height: 21px;
                    flex-shrink: 0;
                }
                .switch input { opacity: 0; width: 0; height: 0; }
                .slider {
                    position: absolute;
                    inset: 0;
                    border-radius: 99px;
                    background: rgba(255,255,255,0.16);
                    cursor: pointer;
                    transition: 0.2s;
                }
                .slider::before {
                    content: "";
                    position: absolute;
                    width: 15px;
                    height: 15px;
                    left: 3px;
                    top: 3px;
                    border-radius: 50%;
                    background: #fff;
                    transition: 0.2s;
                }
                .switch input:checked + .slider {
                    background: var(--ui-accent);
                }
                .switch input:checked + .slider::before {
                    transform: translateX(17px);
                }

                .primary-btn {
                    width: 100%;
                    padding: 8px 12px;
                    border-radius: 10px;
                    border: none;
                    background: var(--ui-accent);
                    color: #0b0f1d;
                    font-weight: 700;
                    font-size: 12px;
                    cursor: pointer;
                }
                .primary-btn:hover { filter: brightness(1.08); }

                .mini-btn {
                    padding: 4px 8px;
                    border-radius: 7px;
                    border: 1px solid rgba(255,255,255,0.14);
                    background: rgba(255,255,255,0.08);
                    color: #e2e8f0;
                    font-size: 11px;
                    cursor: pointer;
                }
                .mini-btn:hover { background: rgba(255,255,255,0.16); }
                .mini-btn.danger { color: #fca5a5; border-color: rgba(239,68,68,0.35); }

                .qk-input, .qk-select {
                    width: 100%;
                    padding: 7px 9px;
                    border-radius: 9px;
                    border: 1px solid rgba(255,255,255,0.14);
                    background: rgba(0,0,0,0.28);
                    color: #f8fafc;
                    font-size: 12px;
                    outline: none;
                }
                .qk-input:focus, .qk-select:focus {
                    border-color: var(--ui-accent);
                }

                .answer-item {
                    background: rgba(255,255,255,0.04);
                    border: 1px solid rgba(255,255,255,0.08);
                    border-radius: 11px;
                    padding: 8px 10px;
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                }
                .q-title {
                    font-size: 12px;
                    font-weight: 600;
                    line-height: 1.35;
                }
                .pills-wrap {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 5px;
                }
                .ans-pill {
                    border: 1px solid color-mix(in srgb, var(--ans-color) 55%, transparent);
                    background: color-mix(in srgb, var(--ans-color) 16%, transparent);
                    color: #f0fdf4;
                    border-radius: 8px;
                    padding: 4px 8px;
                    font-size: 11.5px;
                    cursor: pointer;
                    text-align: left;
                }
                .ans-pill .text { opacity: 1; }
                .no-ans { font-size: 11px; color: rgba(255,255,255,0.5); }

                .api-profile-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    padding: 7px 9px;
                    border-radius: 10px;
                    background: rgba(255,255,255,0.04);
                    border: 1px solid rgba(255,255,255,0.08);
                }
                .api-profile-row.active {
                    border-color: var(--ui-accent);
                    background: color-mix(in srgb, var(--ui-accent) 12%, transparent);
                }
                .api-meta {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    cursor: pointer;
                    flex: 1;
                    min-width: 0;
                }
                .api-dot {
                    width: 8px;
                    height: 8px;
                    border-radius: 50%;
                    background: #94a3b8;
                    flex-shrink: 0;
                }
                .api-dot.ok { background: #22c55e; }
                .api-dot.err { background: #ef4444; }
                .api-name { font-size: 12px; font-weight: 600; }
                .api-badge {
                    font-size: 9px;
                    padding: 1px 5px;
                    border-radius: 5px;
                    background: rgba(255,255,255,0.12);
                }
                .api-key-mask { font-size: 10.5px; color: rgba(255,255,255,0.52); }
                .api-actions { display: flex; gap: 4px; }

                .color-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    font-size: 12px;
                }
                .swatches {
                    display: flex;
                    align-items: center;
                    gap: 5px;
                }
                .swatch {
                    width: 18px;
                    height: 18px;
                    border-radius: 50%;
                    border: 1px solid rgba(255,255,255,0.35);
                    cursor: pointer;
                    padding: 0;
                }
                input[type="color"] {
                    width: 24px;
                    height: 22px;
                    border: none;
                    background: none;
                    cursor: pointer;
                    padding: 0;
                }

                .qk-empty {
                    text-align: center;
                    font-size: 11.5px;
                    color: rgba(255,255,255,0.52);
                    padding: 14px 8px;
                }

                #qk-toast-container {
                    position: fixed;
                    bottom: 18px;
                    right: 18px;
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                    pointer-events: none;
                    z-index: 2147483647;
                }
                .qk-toast {
                    background: rgba(15, 23, 42, 0.94);
                    color: #f8fafc;
                    border: 1px solid rgba(255,255,255,0.14);
                    border-left: 3px solid var(--ui-accent);
                    padding: 8px 12px;
                    border-radius: 10px;
                    font-size: 12px;
                    opacity: 0;
                    transform: translateY(8px);
                    transition: all 0.22s ease;
                    box-shadow: 0 8px 20px rgba(0,0,0,0.4);
                }
                .qk-toast.qk-toast-error { border-left-color: #ef4444; }
                .qk-toast.show { opacity: 1; transform: translateY(0); }
            </style>

            <div class="main">
                <div class="header" id="qk-drag-handle">
                    <div class="logo-box" id="qk-main-logo"></div>
                    <div class="title-wrap">
                        <div class="title-text">Wayground & Quizizz Helper</div>
                        <div class="sub-text">Project Edit by quangkhoi • v${VERSION}</div>
                    </div>
                    <span id="main-ai-indicator" title="AI Status"></span>
                    <div class="hdr-actions">
                        <button type="button" class="icon-btn" id="btn-pin" title="Ghim menu">📌</button>
                        <button type="button" class="icon-btn" id="btn-hide" title="Ẩn menu">×</button>
                    </div>
                </div>

                <div class="body">
                    <div class="tabs">
                        <button type="button" class="tab-btn active" data-tab="main">Chính</button>
                        <button type="button" class="tab-btn" data-tab="answers">Đáp án</button>
                        <button type="button" class="tab-btn" data-tab="ai">AI</button>
                        <button type="button" class="tab-btn" data-tab="settings">Cài đặt</button>
                    </div>

                    <div class="tab-panel active" data-panel="main">
                        <div class="card">
                            <div class="switch-row">
                                <div>
                                    <div>Show Đáp Án</div>
                                    <div class="switch-desc">Tô viền & hiện dấu ✓ đáp án đúng</div>
                                </div>
                                <label class="switch"><input type="checkbox" id="toggle-ans"><span class="slider"></span></label>
                            </div>
                            <div class="switch-row">
                                <div>
                                    <div>AI Answer</div>
                                    <div class="switch-desc">Tự hỏi AI khi phòng thi ẩn đáp án</div>
                                </div>
                                <label class="switch"><input type="checkbox" id="toggle-ai"><span class="slider"></span></label>
                            </div>
                            <div class="switch-row">
                                <div>
                                    <div>Anti-Cheat</div>
                                    <div class="switch-desc">Giữ trạng thái focus / visible</div>
                                </div>
                                <label class="switch"><input type="checkbox" id="toggle-anticheat"><span class="slider"></span></label>
                            </div>
                        </div>

                        <button type="button" class="primary-btn" id="btn-solve-now">Quét & Hiện Đáp Án Ngay</button>

                        <div class="card" style="font-size:11px;color:rgba(255,255,255,0.68);line-height:1.45;">
                            <div>• PC: Nhấn nhả <b>Ctrl</b> (1 phím) để Ẩn/Hiện UI.</div>
                            <div>• Mobile: Chạm <b>3 ngón tay</b> đồng thời để Ẩn/Hiện UI.</div>
                            <div>• Đã bắt được: <b id="captured-count">0 câu</b></div>
                        </div>
                    </div>

                    <div class="tab-panel" data-panel="answers">
                        <input type="text" class="qk-input" id="answers-search" placeholder="Tìm câu hỏi hoặc đáp án...">
                        <div id="answers-list" style="display:flex;flex-direction:column;gap:8px;"></div>
                    </div>

                    <div class="tab-panel" data-panel="ai">
                        <div class="card">
                            <div style="display:flex;gap:6px;">
                                <input type="text" class="qk-input" id="new-api-name" placeholder="Tên gợi nhớ">
                                <select class="qk-select" id="new-api-provider" style="width:110px;">
                                    <option value="gemini">Gemini</option>
                                    <option value="openai">OpenAI</option>
                                </select>
                            </div>
                            <input type="password" class="qk-input" id="new-api-key" placeholder="Dán API Key...">
                            <button type="button" class="primary-btn" id="btn-add-api">+ Lưu API Key</button>
                            <div class="switch-row">
                                <span style="font-size:11.5px;">Tự động Fallback key khác khi lỗi</span>
                                <label class="switch"><input type="checkbox" id="toggle-fallback"><span class="slider"></span></label>
                            </div>
                        </div>
                        <div id="api-profiles-list" style="display:flex;flex-direction:column;gap:6px;"></div>
                    </div>

                    <div class="tab-panel" data-panel="settings">
                        <div class="card">
                            <div class="switch-row">
                                <div>
                                    <div>Notifications</div>
                                    <div class="switch-desc">Bật/tắt thông báo góc màn hình</div>
                                </div>
                                <label class="switch"><input type="checkbox" id="toggle-notif"><span class="slider"></span></label>
                            </div>
                        </div>

                        <div class="card">
                            <div style="display:flex;align-items:center;gap:8px;">
                                <div class="logo-box" id="qk-settings-logo-preview" style="width:36px;height:36px;min-width:36px;"></div>
                                <div style="flex:1;">
                                    <div style="font-size:12px;font-weight:600;">Logo Menu (URL ảnh)</div>
                                    <div class="switch-desc">Tự lưu khi nhập xong</div>
                                </div>
                                <button type="button" class="mini-btn" id="btn-reset-logo">Mặc định</button>
                            </div>
                            <input type="text" class="qk-input" id="input-logo-url" placeholder="https://...">
                        </div>

                        <div class="card">
                            <div class="color-row">
                                <span>Màu điểm nhấn UI</span>
                                <div class="swatches">
                                    <button type="button" class="swatch" data-swatch-accent="#39be44" style="background:#39be44"></button>
                                    <button type="button" class="swatch" data-swatch-accent="#38bdf8" style="background:#38bdf8"></button>
                                    <button type="button" class="swatch" data-swatch-accent="#a855f7" style="background:#a855f7"></button>
                                    <button type="button" class="swatch" data-swatch-accent="#f43f5e" style="background:#f43f5e"></button>
                                    <input type="color" id="picker-ui-accent">
                                </div>
                            </div>
                            <div class="color-row">
                                <span>Màu nền UI</span>
                                <div class="swatches">
                                    <button type="button" class="swatch" data-swatch-bg="#131723" style="background:#131723"></button>
                                    <button type="button" class="swatch" data-swatch-bg="#0f172a" style="background:#0f172a"></button>
                                    <button type="button" class="swatch" data-swatch-bg="#1e1b2e" style="background:#1e1b2e"></button>
                                    <button type="button" class="swatch" data-swatch-bg="#18181b" style="background:#18181b"></button>
                                    <input type="color" id="picker-ui-bg">
                                </div>
                            </div>
                            <div class="color-row">
                                <span>Màu viền & tick ✓ đáp án</span>
                                <div class="swatches">
                                    <button type="button" class="swatch" data-swatch-ans="#39be44" style="background:#39be44"></button>
                                    <button type="button" class="swatch" data-swatch-ans="#22d3ee" style="background:#22d3ee"></button>
                                    <button type="button" class="swatch" data-swatch-ans="#facc15" style="background:#facc15"></button>
                                    <button type="button" class="swatch" data-swatch-ans="#fb7185" style="background:#fb7185"></button>
                                    <input type="color" id="picker-ans-color">
                                </div>
                            </div>
                            <button type="button" class="mini-btn" id="btn-reset-theme">Khôi phục màu mặc định</button>
                        </div>
                    </div>
                </div>
            </div>
            <div id="qk-toast-container"></div>
        `;

        const mainEl = shadow.querySelector('.main');
        const savedPos = GM_getValue('uiPos', null);
        if (savedPos && savedPos.left && savedPos.top) {
            mainEl.style.right = 'auto';
            mainEl.style.left = savedPos.left;
            mainEl.style.top = savedPos.top;
        }

        applyUiThemeColors(uiAccentColor, uiBgColor);
        applyAnswerColorTheme(answerColor);
        updateLogoEverywhere(logoUrl);
        setupDragBehavior(mainEl, shadow.querySelector('#qk-drag-handle'));
        setupToggleControls();
        renderApiProfiles();
        renderAnswersMenu();
        setupDomObserver();
        startQuizSolver();
    }

    // ================= BOOTSTRAP =================
    loadInitialApiProfiles();
    installAntiCheat();
    installNetworkInterceptors();
    setupGlobalShowHideShortcuts();
    ensurePageStyles();

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', toLoad, { once: true });
    } else {
        toLoad();
    }

    logInfo(`Initialized v${VERSION}`);
})();
