// ==UserScript==
// @name         Wayground & Quizizz Helper - Project Edit by quangkhoi
// @namespace    https://github.com/quangkhoi
// @version      1.2.3
// @description  Wayground & Quizizz Helper - Project Edit by quangkhoi (5 Free AI Providers, Smart Vision, KaTeX, Ghost Bar, Auto-Click, Verified Post-Wrong Auto-Fix)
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

    const DEFAULT_LOGO_URL = 'https://cdn11.dienmaycholon.vn/filewebdmclnew/public/userupload/files/Image%20FP_2024/hinh-anime-2.jpg';
    const IS_MAC = /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');

    const PROVIDER_CONFIG = {
        groq: {
            label: 'Groq (Free)',
            defaultModel: 'openai/gpt-oss-120b',
            models: [
                'openai/gpt-oss-120b',
                'openai/gpt-oss-20b',
                'llama-3.3-70b-versatile',
                'meta-llama/llama-4-scout-17b-16e-instruct',
                'qwen/qwen3-32b',
                'llama-3.1-8b-instant'
            ],
            endpoint: 'https://api.groq.com/openai/v1/chat/completions',
            modelsEndpoint: 'https://api.groq.com/openai/v1/models',
            keyGuideUrl: 'https://console.groq.com/keys',
            supportsVision: (m) => /llama-4|vision|vl/i.test(m || '')
        },
        cerebras: {
            label: 'Cerebras (Free)',
            defaultModel: 'llama-3.3-70b',
            models: [
                'llama-3.3-70b',
                'llama3.1-8b',
                'qwen-3-32b',
                'gpt-oss-120b'
            ],
            endpoint: 'https://api.cerebras.ai/v1/chat/completions',
            modelsEndpoint: 'https://api.cerebras.ai/v1/models',
            keyGuideUrl: 'https://cloud.cerebras.ai/',
            supportsVision: () => false
        },
        openrouter: {
            label: 'OpenRouter (Free)',
            defaultModel: 'openrouter/free',
            models: [
                'openrouter/free',
                'meta-llama/llama-3.3-70b-instruct:free',
                'google/gemini-2.0-flash-exp:free',
                'qwen/qwen2.5-vl-32b-instruct:free',
                'openai/gpt-oss-120b:free'
            ],
            endpoint: 'https://openrouter.ai/api/v1/chat/completions',
            modelsEndpoint: 'https://openrouter.ai/api/v1/models',
            keyGuideUrl: 'https://openrouter.ai/settings/keys',
            supportsVision: (m) => /vl|vision|gemini|gpt-4o|claude|flash/i.test(m || '')
        },
        mistral: {
            label: 'Mistral (Free)',
            defaultModel: 'mistral-small-latest',
            models: [
                'mistral-small-latest',
                'pixtral-12b-2409',
                'open-mistral-nemo'
            ],
            endpoint: 'https://api.mistral.ai/v1/chat/completions',
            modelsEndpoint: 'https://api.mistral.ai/v1/models',
            keyGuideUrl: 'https://console.mistral.ai/api-keys',
            supportsVision: (m) => /pixtral/i.test(m || '')
        },
        gemini: {
            label: 'Gemini (Free)',
            defaultModel: 'gemini-2.5-flash-lite',
            models: [
                'gemini-2.5-flash-lite',
                'gemini-2.0-flash',
                'gemini-flash-lite-latest',
                'gemini-2.5-flash'
            ],
            endpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
            modelsEndpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
            keyGuideUrl: 'https://aistudio.google.com/apikey',
            supportsVision: () => true
        },
        openai: {
            label: 'OpenAI (Paid)',
            defaultModel: 'gpt-4o-mini',
            models: [
                'gpt-4o-mini',
                'gpt-4.1-mini',
                'gpt-4o'
            ],
            endpoint: 'https://api.openai.com/v1/chat/completions',
            modelsEndpoint: 'https://api.openai.com/v1/models',
            keyGuideUrl: 'https://platform.openai.com/api-keys',
            supportsVision: () => true
        }
    };

    const gmGet = (key, fallback) => {
        try {
            const val = GM_getValue(key, fallback);
            return val === undefined ? fallback : val;
        } catch (_) {
            return fallback;
        }
    };

    const gmSet = (key, val) => {
        try {
            GM_setValue(key, val);
        } catch (_) {}
    };

    const defaultProfiles = () => ([
        {
            id: 'prof_1',
            name: '',
            provider: gmGet('apiProvider', 'groq') || 'groq',
            model: PROVIDER_CONFIG[gmGet('apiProvider', 'groq') || 'groq']?.defaultModel || 'openai/gpt-oss-120b',
            keys: gmGet('apiKey', '') || ''
        }
    ]);

    const loadProfiles = () => {
        const raw = gmGet('apiProfiles', null);
        if (Array.isArray(raw) && raw.length > 0) {
            return raw.map((p, idx) => ({
                id: p.id || ('prof_' + (idx + 1)),
                name: typeof p.name === 'string' ? p.name : '',
                provider: PROVIDER_CONFIG[p.provider] ? p.provider : 'groq',
                model: p.model || PROVIDER_CONFIG[p.provider]?.defaultModel || 'openai/gpt-oss-120b',
                keys: typeof p.keys === 'string' ? p.keys : ''
            }));
        }
        return defaultProfiles();
    };

    const state = {
        ansEnabled: gmGet('ansEnabled', true),
        aiEnabled: gmGet('aiEnabled', true),
        visionEnabled: gmGet('visionEnabled', true),
        notificationsEnabled: gmGet('notificationsEnabled', true),
        antiCheatEnabled: gmGet('antiCheatEnabled', true),
        autoFallbackApi: gmGet('autoFallbackApi', true),
        ghostModeEnabled: gmGet('ghostModeEnabled', false),
        autoClickEnabled: gmGet('autoClickEnabled', false),
        autoSubmitEnabled: gmGet('autoSubmitEnabled', false),
        autoClickMinMs: Number(gmGet('autoClickMinMs', 1500)) || 1500,
        autoClickMaxMs: Number(gmGet('autoClickMaxMs', 3200)) || 3200,
        logoUrl: gmGet('logoUrl', DEFAULT_LOGO_URL) || DEFAULT_LOGO_URL,
        answerColor: gmGet('answerColor', '#22c55e') || '#22c55e',
        uiAccentColor: gmGet('uiAccentColor', '#6366f1') || '#6366f1',
        uiBgColor: gmGet('uiBgColor', '#0f172a') || '#0f172a',
        apiProfiles: loadProfiles(),
        activeApiId: gmGet('activeApiId', 'prof_1') || 'prof_1',
        aiGlobalCache: gmGet('aiGlobalCache', {}) || {},
        uiPos: gmGet('uiPos', { x: 18, y: 80 }),
        pinned: false,
        hidden: false,
        expanded: false,
        activeTab: 'main'
    };

    if (!state.apiProfiles.some(p => p.id === state.activeApiId)) {
        state.activeApiId = state.apiProfiles[0].id;
    }

    const questionsMap = new Map();
    const questionsByText = new Map();
    const aiCacheSession = new Map();
    const wrongAnswersMap = new Map(); // qKey -> Set(normalized wrong text)
    const rateLimitCooldowns = new Map(); // key -> expireTimestamp
    const imageBase64Cache = new Map();

    let inFlightQuestionKey = null;
    let lastSolvedQuestionKey = null;
    let lastClickedInfo = { qKey: null, text: '' };
    let autoClickTimer = null;
    let lastAutoClickedKey = null;
    let domObserver = null;
    let solverInterval = null;

    let shadow = null;
    let hostEl = null;
    let panelEl = null;
    let ghostBarEl = null;

    // ==================== ANTI-CHEAT SPOOFING ====================
    function installAntiCheat() {
        const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
        try {
            const origDocHasFocus = Document.prototype.hasFocus;
            Object.defineProperty(Document.prototype, 'hidden', {
                configurable: true,
                get: function () {
                    return state.antiCheatEnabled ? false : false;
                }
            });
            Object.defineProperty(Document.prototype, 'visibilityState', {
                configurable: true,
                get: function () {
                    return state.antiCheatEnabled ? 'visible' : 'visible';
                }
            });
            Document.prototype.hasFocus = function () {
                if (state.antiCheatEnabled) return true;
                return origDocHasFocus.apply(this, arguments);
            };
        } catch (_) {}

        try {
            const blockedEvents = new Set(['visibilitychange', 'webkitvisibilitychange', 'blur', 'focusout', 'mouseleave']);
            const origDocAdd = EventTarget.prototype.addEventListener;
            EventTarget.prototype.addEventListener = function (type, listener, options) {
                if (state.antiCheatEnabled && blockedEvents.has(String(type).toLowerCase())) {
                    if (this === window || this === document || this === pageWin) {
                        return;
                    }
                }
                return origDocAdd.call(this, type, listener, options);
            };
        } catch (_) {}

        const stopIfSpoofed = (e) => {
            if (state.antiCheatEnabled) {
                e.stopImmediatePropagation();
            }
        };
        window.addEventListener('blur', stopIfSpoofed, true);
        window.addEventListener('focusout', stopIfSpoofed, true);
        document.addEventListener('visibilitychange', stopIfSpoofed, true);
    }

    installAntiCheat();

    // ==================== TEXT, MATH & COLOR HELPERS ====================
    function cleanHtmlText(str) {
        if (!str) return '';
        const div = document.createElement('div');
        div.innerHTML = String(str);
        return extractTextWithMath(div);
    }

    function extractTextWithMath(root) {
        if (!root) return '';
        if (typeof root === 'string') return root.replace(/\s+/g, ' ').trim();
        const clone = root.cloneNode(true);

        // Remove our own injected badges so we never pollute question/option text
        clone.querySelectorAll('.qk-badge, [data-qk-badge]').forEach(el => el.remove());

        // Replace KaTeX rendered HTML with original LaTeX annotation
        clone.querySelectorAll('.katex').forEach(katexEl => {
            const ann = katexEl.querySelector('annotation[encoding="application/x-tex"]');
            if (ann && ann.textContent) {
                const span = document.createElement('span');
                span.textContent = ' $' + ann.textContent.trim() + '$ ';
                katexEl.replaceWith(span);
            }
        });

        return (clone.innerText || clone.textContent || '').replace(/\s+/g, ' ').trim();
    }

    function normalizeText(str) {
        return String(str || '')
            .toLowerCase()
            .replace(/[\u200B-\u200D\uFEFF]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function stripOptionPrefix(str) {
        return normalizeText(str).replace(/^(?:[a-d]|\d+)[\.\)\:\-]\s+/i, '').trim();
    }

    function textsMatch(a, b) {
        const na = normalizeText(a);
        const nb = normalizeText(b);
        if (!na || !nb) return false;
        if (na === nb) return true;
        const sa = stripOptionPrefix(na);
        const sb = stripOptionPrefix(nb);
        if (sa && sb && sa === sb) return true;
        return false;
    }

    function isElementVisible(el) {
        if (!el || !el.isConnected) return false;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
            return false;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width <= 1 || rect.height <= 1) return false;
        if (rect.bottom < -50 || rect.top > window.innerHeight + 200) return false;
        return true;
    }

    function parseRgb(rgbStr) {
        if (!rgbStr) return null;
        const m = String(rgbStr).match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
        if (!m) return null;
        const alpha = m[4] !== undefined ? parseFloat(m[4]) : 1;
        return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: alpha };
    }

    function isGreenishRgb(rgbStr) {
        const c = parseRgb(rgbStr);
        if (!c || c.a <= 0.12) return false;
        return c.g >= 120 && (c.g - c.r) >= 28 && (c.g - c.b) >= 20;
    }

    function isReddishRgb(rgbStr) {
        const c = parseRgb(rgbStr);
        if (!c || c.a <= 0.12) return false;
        return c.r >= 150 && (c.r - c.g) >= 35 && (c.r - c.b) >= 35;
    }

    function hexToRgb(hex) {
        const h = String(hex || '').replace('#', '').trim();
        if (h.length === 3) {
            return {
                r: parseInt(h[0] + h[0], 16),
                g: parseInt(h[1] + h[1], 16),
                b: parseInt(h[2] + h[2], 16)
            };
        }
        if (h.length === 6) {
            return {
                r: parseInt(h.slice(0, 2), 16),
                g: parseInt(h.slice(2, 4), 16),
                b: parseInt(h.slice(4, 6), 16)
            };
        }
        return { r: 15, g: 23, b: 42 };
    }

    function shiftHex(hex, amount) {
        const { r, g, b } = hexToRgb(hex);
        const clamp = (v) => Math.max(0, Math.min(255, v));
        const toHex = (v) => clamp(v).toString(16).padStart(2, '0');
        return '#' + toHex(r + amount) + toHex(g + amount) + toHex(b + amount);
    }

    function isReasoningModel(model) {
        return /gpt-oss|qwen3|qwen-3|deepseek-r1|\bo1\b|\bo3\b|\bo4\b|reasoning|thinking/i.test(model || '');
    }

    function supportsReasoningEffort(provider, model) {
        if (!['groq', 'openai', 'openrouter'].includes(provider)) return false;
        return /gpt-oss|\bo1\b|\bo3\b|\bo4\b/i.test(model || '');
    }

    function stripReasoningTags(text) {
        return String(text || '')
            .replace(/<think>[\s\S]*?<\/think>/gi, '')
            .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, '')
            .trim();
    }

    // ==================== PAGE INJECTED STYLES ====================
    function injectPageStyles() {
        const target = document.head || document.documentElement;
        if (!target) return;
        let styleEl = document.getElementById('qk-page-styles');
        if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = 'qk-page-styles';
            target.appendChild(styleEl);
        }
        document.documentElement.style.setProperty('--ans-color', state.answerColor);
        styleEl.textContent = `
            :root {
                --ans-color: ${state.answerColor};
            }
            .qk-correct-ans {
                outline: 3px solid var(--ans-color) !important;
                outline-offset: 2px !important;
                box-shadow: 0 0 16px color-mix(in srgb, var(--ans-color) 48%, transparent) !important;
                position: relative !important;
            }
            .qk-wrong-ans {
                opacity: 0.72 !important;
            }
            .qk-badge {
                position: absolute !important;
                top: 6px !important;
                right: 6px !important;
                z-index: 9999 !important;
                background: var(--ans-color) !important;
                color: #ffffff !important;
                font-family: Inter, system-ui, -apple-system, sans-serif !important;
                font-size: 11px !important;
                font-weight: 700 !important;
                line-height: 1 !important;
                padding: 4px 8px !important;
                border-radius: 999px !important;
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35) !important;
                pointer-events: none !important;
                user-select: none !important;
                letter-spacing: 0.2px !important;
            }
            .answer-item .text {
                opacity: 1 !important;
            }
        `;
    }

    // ==================== NETWORK INTERCEPTION (OPEN-ONLY + SAFE URL FILTER) ====================
    function shouldInspectGameUrl(url) {
        if (!url) return false;
        const u = String(url).toLowerCase();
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
            u.includes('api.groq.com') ||
            u.includes('api.cerebras.ai') ||
            u.includes('openrouter.ai') ||
            u.includes('api.mistral.ai') ||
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
            u.includes('/attempt') ||
            u.includes('/submit')
        );
    }

    function parseGameQuestionNode(rawQ) {
        if (!rawQ || typeof rawQ !== 'object') return null;
        const qId = rawQ._id || rawQ.id || rawQ.questionId;
        const struct = rawQ.structure || rawQ;
        const query = struct.query || rawQ.query || {};
        const qText = cleanHtmlText(query.text || rawQ.text || rawQ.question || '');
        let qImage = '';
        if (Array.isArray(query.media)) {
            const imgMedia = query.media.find(m => m && (m.type === 'image' || m.url));
            if (imgMedia) qImage = imgMedia.url || '';
        } else if (rawQ.image) {
            qImage = rawQ.image;
        }

        const rawOpts = Array.isArray(struct.options) ? struct.options : (Array.isArray(rawQ.options) ? rawQ.options : []);
        const qType = String(rawQ.type || struct.kind || 'MCQ').toUpperCase();

        // Extract answer indices / values if provided by payload
        let rawAns = struct.answer;
        if (rawAns === undefined && rawQ.answer !== undefined) rawAns = rawQ.answer;
        if (rawAns === undefined && rawQ.correctAnswer !== undefined) rawAns = rawQ.correctAnswer;

        const ansIndices = new Set();
        const ansTexts = [];

        if (Array.isArray(rawAns)) {
            rawAns.forEach(a => {
                if (typeof a === 'number') ansIndices.add(a);
                else if (typeof a === 'string' && a.trim()) ansTexts.push(cleanHtmlText(a));
                else if (a && typeof a === 'object') {
                    if (typeof a.index === 'number') ansIndices.add(a.index);
                    if (a.text) ansTexts.push(cleanHtmlText(a.text));
                }
            });
        } else if (typeof rawAns === 'number') {
            ansIndices.add(rawAns);
        } else if (typeof rawAns === 'string' && rawAns.trim()) {
            ansTexts.push(cleanHtmlText(rawAns));
        }

        const options = rawOpts.map((opt, idx) => {
            const text = cleanHtmlText(opt.text || opt.label || '');
            let img = '';
            if (Array.isArray(opt.media)) {
                const m = opt.media.find(x => x && x.url);
                if (m) img = m.url;
            }
            const isCorrect = ansIndices.has(idx) || ansTexts.some(t => textsMatch(t, text));
            return { index: idx, text, image: img, isCorrect };
        });

        const correctTexts = [];
        options.forEach(o => {
            if (o.isCorrect && o.text) correctTexts.push(o.text);
        });
        ansTexts.forEach(t => {
            if (t && !correctTexts.some(ct => textsMatch(ct, t))) correctTexts.push(t);
        });

        // For BLANK / FIB questions, options often hold accepted answer strings
        if (qType.includes('BLANK') && correctTexts.length === 0 && options.length > 0) {
            options.forEach((o, i) => {
                if (o.text && (ansIndices.size === 0 || ansIndices.has(i))) {
                    o.isCorrect = true;
                    correctTexts.push(o.text);
                }
            });
        }

        if (!qId && !qText) return null;

        return {
            id: qId ? String(qId) : ('txt_' + normalizeText(qText).slice(0, 64)),
            type: qType,
            text: qText,
            image: qImage,
            options,
            correctTexts,
            correctIndices: Array.from(ansIndices),
            source: correctTexts.length > 0 ? 'game' : 'none',
            aiAnswer: null,
            verifiedAnswer: correctTexts.length > 0 ? { texts: [...correctTexts], indices: Array.from(ansIndices) } : null
        };
    }

    function upsertQuestionData(parsed) {
        if (!parsed) return;
        const existing = questionsMap.get(parsed.id);
        if (existing) {
            // Never overwrite a verified answer with empty data
            if (parsed.correctTexts.length > 0) {
                existing.options = parsed.options;
                existing.correctTexts = parsed.correctTexts;
                existing.correctIndices = parsed.correctIndices;
                existing.verifiedAnswer = { texts: [...parsed.correctTexts], indices: [...parsed.correctIndices] };
                existing.source = existing.source === 'verified' ? 'verified' : 'game';
            } else if (!existing.options.length && parsed.options.length) {
                existing.options = parsed.options;
            }
            if (!existing.text && parsed.text) existing.text = parsed.text;
            if (!existing.image && parsed.image) existing.image = parsed.image;
        } else {
            questionsMap.set(parsed.id, parsed);
        }
        if (parsed.text) {
            questionsByText.set(normalizeText(parsed.text), questionsMap.get(parsed.id));
        }
    }

    function extractFeedbackFromNetworkPayload(obj) {
        if (!obj || typeof obj !== 'object') return;
        const qId = obj.questionId || obj._id || obj.id || obj.question?._id || obj.question?.id;
        const qText = cleanHtmlText(obj.question?.structure?.query?.text || obj.question?.text || obj.query?.text || '');
        const hasFeedbackFields =
            obj.isCorrect !== undefined ||
            obj.correct !== undefined ||
            obj.correctAnswer !== undefined ||
            obj.correctOptions !== undefined ||
            obj.rightAnswer !== undefined;

        if (!hasFeedbackFields) return;

        let qRecord = (qId && questionsMap.get(String(qId))) || (qText && questionsByText.get(normalizeText(qText))) || null;

        // Gather revealed correct texts/indices
        const revealedTexts = [];
        const revealedIndices = [];
        const candidateAns = obj.correctAnswer ?? obj.correctOptions ?? obj.rightAnswer ?? obj.answer ?? obj.question?.structure?.answer;

        if (Array.isArray(candidateAns)) {
            candidateAns.forEach(item => {
                if (typeof item === 'number') revealedIndices.push(item);
                else if (typeof item === 'string') revealedTexts.push(cleanHtmlText(item));
                else if (item && typeof item === 'object') {
                    if (typeof item.index === 'number') revealedIndices.push(item.index);
                    if (item.text) revealedTexts.push(cleanHtmlText(item.text));
                }
            });
        } else if (typeof candidateAns === 'number') {
            revealedIndices.push(candidateAns);
        } else if (typeof candidateAns === 'string') {
            revealedTexts.push(cleanHtmlText(candidateAns));
        }

        if (qRecord && revealedIndices.length > 0 && revealedTexts.length === 0) {
            revealedIndices.forEach(idx => {
                if (qRecord.options[idx]?.text) revealedTexts.push(qRecord.options[idx].text);
            });
        }

        if (qRecord && (obj.isCorrect === false || obj.correct === false)) {
            const qKey = getQuestionCacheKey(qRecord);
            if (lastClickedInfo.qKey === qKey && lastClickedInfo.text) {
                markOptionAsWrong(qKey, lastClickedInfo.text);
            }
        }

        if (revealedTexts.length > 0 || revealedIndices.length > 0) {
            const key = qRecord ? getQuestionCacheKey(qRecord) : (qText ? normalizeText(qText) : null);
            if (key) {
                updateQuestionWithVerifiedAnswer(key, {
                    qRecord,
                    texts: revealedTexts,
                    indices: revealedIndices,
                    explanation: 'Đã tự động cập nhật đáp án chuẩn từ phản hồi của game (đã bỏ tích đáp án sai).'
                });
            }
        }
    }

    function processGamePayload(data) {
        if (!data || typeof data !== 'object') return;
        const visited = new Set();

        function walk(node, depth) {
            if (!node || typeof node !== 'object' || depth > 9 || visited.has(node)) return;
            visited.add(node);

            if (Array.isArray(node)) {
                for (let i = 0; i < node.length; i++) walk(node[i], depth + 1);
                return;
            }

            if (node.structure && (node.structure.query || node.structure.options)) {
                upsertQuestionData(parseGameQuestionNode(node));
            } else if (node.questions && typeof node.questions === 'object') {
                if (Array.isArray(node.questions)) {
                    node.questions.forEach(q => upsertQuestionData(parseGameQuestionNode(q)));
                } else {
                    Object.values(node.questions).forEach(q => upsertQuestionData(parseGameQuestionNode(q)));
                }
            }

            extractFeedbackFromNetworkPayload(node);

            const keys = Object.keys(node);
            for (let i = 0; i < keys.length; i++) {
                const k = keys[i];
                if (typeof node[k] === 'object' && node[k] !== null) {
                    walk(node[k], depth + 1);
                }
            }
        }

        walk(data, 0);
        renderAnswersMenu();
        if (state.ansEnabled) {
            highlightCorrectAnswers();
        }
    }

    function installNetworkHooks() {
        const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

        // XHR: open-only hook so Socket.IO / notif polling send stack traces stay untouched
        const OrigOpen = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function (method, url) {
            try {
                if (shouldInspectGameUrl(url)) {
                    this.addEventListener('load', function () {
                        try {
                            if (this.responseType === '' || this.responseType === 'text') {
                                if (this.responseText && this.responseText[0] === '{' || (this.responseText && this.responseText[0] === '[')) {
                                    processGamePayload(JSON.parse(this.responseText));
                                }
                            } else if (this.responseType === 'json' && this.response) {
                                processGamePayload(this.response);
                            }
                        } catch (_) {}
                    });
                }
            } catch (_) {}
            return OrigOpen.apply(this, arguments);
        };

        // Fetch wrapper
        const origFetch = pageWin.fetch ? pageWin.fetch.bind(pageWin) : window.fetch.bind(window);
        const wrappedFetch = async function (input, init) {
            const url = typeof input === 'string' ? input : (input && input.url) || '';
            const res = await origFetch(input, init);
            try {
                if (shouldInspectGameUrl(url) && res && res.clone) {
                    res.clone().json().then(processGamePayload).catch(() => {});
                }
            } catch (_) {}
            return res;
        };

        try {
            window.fetch = wrappedFetch;
            if (pageWin && pageWin !== window) pageWin.fetch = wrappedFetch;
        } catch (_) {}
    }

    installNetworkHooks();

    // ==================== DOM QUESTION & OPTION EXTRACTION ====================
    function getVisibleQuestionElement() {
        const selectors = [
            '[data-testid="question-container-text"]',
            '[data-cy="question-text"]',
            '.question-text-color',
            '.question-text',
            '[class*="questionText"]',
            '[class*="question-text"]'
        ];
        for (const sel of selectors) {
            const all = document.querySelectorAll(sel);
            for (const el of all) {
                if (isElementVisible(el)) return el;
            }
        }
        return null;
    }

    function getVisibleQuestionImage() {
        const selectors = [
            '[data-testid="question-image"] img',
            '[data-cy="question-image"] img',
            '.question-image img',
            '[class*="questionContainer"] img',
            '[class*="question-container"] img'
        ];
        for (const sel of selectors) {
            const imgs = document.querySelectorAll(sel);
            for (const img of imgs) {
                if (isElementVisible(img) && img.src) return img.src;
            }
        }
        return '';
    }

    function getVisibleOptionElements() {
        const selectors = [
            '[data-cy*="option"]',
            '[data-testid*="option"]',
            '.option-container',
            'button.option',
            '.option',
            '[class*="optionCard"]',
            '[class*="option-card"]'
        ];
        const found = [];
        const seen = new Set();

        for (const sel of selectors) {
            const els = document.querySelectorAll(sel);
            for (const el of els) {
                if (!isElementVisible(el)) continue;
                // Avoid duplicate nested parent/child matches
                const alreadyCovered = found.some(existing => existing.contains(el) || el.contains(existing));
                if (!alreadyCovered && !seen.has(el)) {
                    const txt = extractTextWithMath(el);
                    const hasImg = !!el.querySelector('img');
                    if (txt || hasImg) {
                        seen.add(el);
                        found.push(el);
                    }
                }
            }
            if (found.length >= 2) break;
        }
        return found;
    }

    function getCurrentQuestionId() {
        const urlIdMatch = location.pathname.match(/([a-f0-9]{24})/i);
        const qEl = getVisibleQuestionElement();
        const domQText = qEl ? extractTextWithMath(qEl) : '';
        if (domQText) {
            const byText = questionsByText.get(normalizeText(domQText));
            if (byText && byText.id) return byText.id;
        }

        // Check DOM attributes that might carry question ID
        const hostWithId = document.querySelector('[data-question-id], [data-ques-id]');
        if (hostWithId && isElementVisible(hostWithId)) {
            const attrId = hostWithId.getAttribute('data-question-id') || hostWithId.getAttribute('data-ques-id');
            if (attrId) return attrId;
        }

        if (domQText) return 'dom_' + normalizeText(domQText).slice(0, 80);
        if (urlIdMatch) return urlIdMatch[1];
        return null;
    }

    function getQuestionCacheKey(qObj) {
        if (!qObj) return null;
        if (qObj.text) return 'txt_' + normalizeText(qObj.text);
        return qObj.id || null;
    }

    function buildLiveQuestionSnapshot() {
        const qId = getCurrentQuestionId();
        const qEl = getVisibleQuestionElement();
        const qText = qEl ? extractTextWithMath(qEl) : '';
        const qImage = getVisibleQuestionImage();
        const optEls = getVisibleOptionElements();

        let stored = (qId && questionsMap.get(qId)) || (qText && questionsByText.get(normalizeText(qText))) || null;

        const domOptions = optEls.map((el, idx) => {
            const img = el.querySelector('img');
            return {
                index: idx,
                text: extractTextWithMath(el),
                image: img ? img.src : '',
                el
            };
        });

        const blankInputs = Array.from(document.querySelectorAll('input[type="text"], textarea, [contenteditable="true"]'))
            .filter(el => isElementVisible(el) && !el.closest('#qk-helper-host'));

        let qType = stored?.type || 'MCQ';
        if (blankInputs.length > 0 && domOptions.length === 0) qType = 'BLANK';

        return {
            id: stored?.id || qId || ('live_' + normalizeText(qText).slice(0, 64)),
            key: stored ? getQuestionCacheKey(stored) : (qText ? 'txt_' + normalizeText(qText) : qId),
            type: qType,
            text: qText || stored?.text || '',
            image: qImage || stored?.image || '',
            stored,
            domOptions,
            blankInputs
        };
    }

    // ==================== MARKING, CLEARING & VERIFIED SELF-CORRECTION ====================
    function clearAllAnswerMarks() {
        document.querySelectorAll('.qk-badge, [data-qk-badge]').forEach(b => b.remove());
        document.querySelectorAll('.qk-correct-ans, [data-qk-marked]').forEach(el => {
            el.classList.remove('qk-correct-ans');
            el.removeAttribute('data-qk-marked');
        });
    }

    function markOptionAsWrong(qKey, wrongText) {
        if (!qKey || !wrongText) return;
        const normWrong = normalizeText(wrongText);
        if (!normWrong) return;

        if (!wrongAnswersMap.has(qKey)) {
            wrongAnswersMap.set(qKey, new Set());
        }
        wrongAnswersMap.get(qKey).add(normWrong);

        // Immediately strip checkmark/highlight from any matching visible DOM option
        const optEls = getVisibleOptionElements();
        optEls.forEach(el => {
            const txt = extractTextWithMath(el);
            if (textsMatch(txt, wrongText)) {
                el.classList.remove('qk-correct-ans');
                el.removeAttribute('data-qk-marked');
                el.classList.add('qk-wrong-ans');
                el.querySelectorAll('.qk-badge, [data-qk-badge]').forEach(b => b.remove());
            }
        });

        // Update stored record so wrong option is explicitly false
        const snap = buildLiveQuestionSnapshot();
        const record = snap.stored || (snap.text ? questionsByText.get(normalizeText(snap.text)) : null);
        if (record) {
            record.options.forEach(o => {
                if (textsMatch(o.text, wrongText)) o.isCorrect = false;
            });
            if (record.aiAnswer && Array.isArray(record.aiAnswer.texts)) {
                record.aiAnswer.texts = record.aiAnswer.texts.filter(t => !textsMatch(t, wrongText));
                if (record.aiAnswer.texts.length === 0) record.aiAnswer = null;
            }
        }

        // Remove stale wrong answer from session & global caches
        const cachedSess = aiCacheSession.get(qKey);
        if (cachedSess && cachedSess.source !== 'verified') {
            if (cachedSess.texts?.some(t => textsMatch(t, wrongText))) {
                aiCacheSession.delete(qKey);
            }
        }
        const cachedGlobal = state.aiGlobalCache[qKey];
        if (cachedGlobal && cachedGlobal.source !== 'verified') {
            if (cachedGlobal.texts?.some(t => textsMatch(t, wrongText))) {
                delete state.aiGlobalCache[qKey];
                gmSet('aiGlobalCache', state.aiGlobalCache);
            }
        }
    }

    function isOptionMarkedWrong(qKey, optionText) {
        const set = wrongAnswersMap.get(qKey);
        if (!set || !optionText) return false;
        for (const w of set) {
            if (textsMatch(w, optionText)) return true;
        }
        return false;
    }

    function saveGlobalCacheEntry(qKey, entry) {
        if (!qKey || !entry) return;
        const cache = state.aiGlobalCache || {};
        cache[qKey] = entry;
        const keys = Object.keys(cache);
        if (keys.length > 200) {
            keys.sort((a, b) => (cache[a].updatedAt || 0) - (cache[b].updatedAt || 0));
            const toDelete = keys.length - 200;
            for (let i = 0; i < toDelete; i++) delete cache[keys[i]];
        }
        state.aiGlobalCache = cache;
        gmSet('aiGlobalCache', cache);
    }

    function updateQuestionWithVerifiedAnswer(qKey, payload) {
        if (!qKey || !payload) return;
        const texts = (payload.texts || []).filter(Boolean);
        const indices = (payload.indices || []).filter(i => typeof i === 'number');
        if (texts.length === 0 && indices.length === 0) return;

        const record = payload.qRecord || questionsByText.get(qKey.replace(/^txt_/, '')) || questionsMap.get(qKey);
        if (record) {
            record.source = 'verified';
            record.correctTexts = [...texts];
            record.correctIndices = [...indices];
            record.verifiedAnswer = { texts: [...texts], indices: [...indices] };
            record.aiAnswer = null; // drop old AI guess completely
            record.options.forEach((opt, idx) => {
                opt.isCorrect = indices.includes(idx) || texts.some(t => textsMatch(t, opt.text));
            });
        }

        // Remove the verified answer from wrongAnswersMap if somehow present
        const wrongSet = wrongAnswersMap.get(qKey);
        if (wrongSet) {
            for (const w of Array.from(wrongSet)) {
                if (texts.some(t => textsMatch(t, w))) wrongSet.delete(w);
            }
        }

        const verifiedObj = {
            texts,
            indices,
            explanation: payload.explanation || 'Đã xác minh đáp án đúng từ phản hồi của game.',
            source: 'verified',
            updatedAt: Date.now()
        };

        aiCacheSession.set(qKey, verifiedObj);
        saveGlobalCacheEntry(qKey, verifiedObj);

        clearAllAnswerMarks();
        if (state.ansEnabled) {
            highlightCorrectAnswers();
        }
        updateExplainBox(verifiedObj.explanation, 'verified');
        updateGhostBar(texts.join(' | '), 'verified');
        renderAnswersMenu();
    }

    function detectPostAnswerFeedbackFromDom() {
        const snap = buildLiveQuestionSnapshot();
        if (!snap.key || snap.domOptions.length === 0) return false;

        const wrongFound = [];
        const rightFound = [];

        snap.domOptions.forEach((opt) => {
            const el = opt.el;
            const cls = (el.className || '').toLowerCase();
            const dataCorrect = el.getAttribute('data-correct');
            const ariaInvalid = el.getAttribute('aria-invalid');

            // Inspect native class/attribute signals + computed backgroundColor (which our script never sets!)
            const targets = [el, ...Array.from(el.querySelectorAll('div, span, button')).slice(0, 6)];
            let nativeWrong =
                cls.includes('incorrect') ||
                cls.includes('wrong') ||
                ariaInvalid === 'true' ||
                dataCorrect === 'false';
            let nativeRight =
                (cls.includes('correct') && !cls.includes('incorrect') && !cls.includes('qk-correct-ans')) ||
                dataCorrect === 'true';

            for (const node of targets) {
                if (node.classList?.contains('qk-badge')) continue;
                const nCls = (typeof node.className === 'string' ? node.className : '').toLowerCase();
                if (nCls.includes('incorrect') || nCls.includes('wrong')) nativeWrong = true;
                if (nCls.includes('is-correct') || nCls.includes('right-answer') || (nCls.includes('correct') && !nCls.includes('incorrect') && !nCls.includes('qk-correct-ans'))) {
                    nativeRight = true;
                }
                const cs = window.getComputedStyle(node);
                if (isReddishRgb(cs.backgroundColor)) nativeWrong = true;
                if (isGreenishRgb(cs.backgroundColor)) nativeRight = true;
                if (!node.classList?.contains('qk-correct-ans')) {
                    if (isReddishRgb(cs.borderTopColor)) nativeWrong = true;
                    if (isGreenishRgb(cs.borderTopColor)) nativeRight = true;
                }
            }

            if (nativeWrong && !nativeRight) wrongFound.push(opt);
            if (nativeRight && !nativeWrong) rightFound.push(opt);
        });

        let changed = false;

        if (wrongFound.length > 0) {
            wrongFound.forEach(w => {
                if (!isOptionMarkedWrong(snap.key, w.text)) {
                    markOptionAsWrong(snap.key, w.text);
                    changed = true;
                } else {
                    // Ensure checkmark is always stripped even if already recorded
                    w.el.classList.remove('qk-correct-ans');
                    w.el.removeAttribute('data-qk-marked');
                    w.el.querySelectorAll('.qk-badge, [data-qk-badge]').forEach(b => b.remove());
                }
            });
        }

        if (rightFound.length > 0) {
            const rightTexts = rightFound.map(r => r.text).filter(Boolean);
            const rightIndices = rightFound.map(r => r.index);
            const existingVerified = aiCacheSession.get(snap.key);
            const alreadySame =
                existingVerified &&
                existingVerified.source === 'verified' &&
                rightTexts.length === (existingVerified.texts || []).length &&
                rightTexts.every(rt => existingVerified.texts.some(et => textsMatch(rt, et)));

            if (!alreadySame && (rightTexts.length > 0 || rightIndices.length > 0)) {
                updateQuestionWithVerifiedAnswer(snap.key, {
                    qRecord: snap.stored,
                    texts: rightTexts,
                    indices: rightIndices,
                    explanation: 'Đã phát hiện đáp án sai và tự động chuyển tích ✓ Đúng sang đáp án chuẩn của game.'
                });
                changed = true;
            }
        } else if (wrongFound.length > 0) {
            // Check 0-token deduction if only 1 non-wrong option remains
            const remaining = snap.domOptions.filter(o => !isOptionMarkedWrong(snap.key, o.text));
            if (remaining.length === 1 && snap.domOptions.length >= 2) {
                updateQuestionWithVerifiedAnswer(snap.key, {
                    qRecord: snap.stored,
                    texts: [remaining[0].text],
                    indices: [remaining[0].index],
                    explanation: 'Đã loại bỏ đáp án sai (0 token) và chuyển tích ✓ Đúng sang đáp án duy nhất còn lại.'
                });
                changed = true;
            } else if (changed) {
                updateExplainBox('Đáp án trước đó bị sai — đã gỡ tích ✓ Đúng khỏi đáp án cũ. Bấm Alt+A nếu muốn AI giải lại.', 'warn');
                renderAnswersMenu();
            }
        }

        return wrongFound.length > 0 || rightFound.length > 0;
    }

    function resolveBestAnswerForSnapshot(snap) {
        if (!snap || !snap.key) return null;

        // Priority 1: Verified answer in session/global cache or record
        const sess = aiCacheSession.get(snap.key);
        if (sess && sess.source === 'verified') return sess;

        const glob = state.aiGlobalCache[snap.key];
        if (glob && glob.source === 'verified') {
            aiCacheSession.set(snap.key, glob);
            return glob;
        }

        if (snap.stored?.verifiedAnswer && snap.stored.verifiedAnswer.texts?.length > 0) {
            return { ...snap.stored.verifiedAnswer, source: 'verified' };
        }

        // Priority 2: Game payload answer (filtered against wrongAnswersMap)
        if (snap.stored && snap.stored.correctTexts?.length > 0) {
            const validTexts = snap.stored.correctTexts.filter(t => !isOptionMarkedWrong(snap.key, t));
            if (validTexts.length > 0) {
                return {
                    texts: validTexts,
                    indices: snap.stored.correctIndices || [],
                    source: snap.stored.source === 'verified' ? 'verified' : 'game'
                };
            }
        }

        // Priority 3: Cached AI answer (filtered against wrongAnswersMap)
        if (sess && sess.texts?.length > 0) {
            const valid = sess.texts.filter(t => !isOptionMarkedWrong(snap.key, t));
            if (valid.length > 0) return { ...sess, texts: valid };
        }
        if (glob && glob.texts?.length > 0) {
            const valid = glob.texts.filter(t => !isOptionMarkedWrong(snap.key, t));
            if (valid.length > 0) {
                aiCacheSession.set(snap.key, { ...glob, texts: valid });
                return { ...glob, texts: valid };
            }
        }
        if (snap.stored?.aiAnswer?.texts?.length > 0) {
            const valid = snap.stored.aiAnswer.texts.filter(t => !isOptionMarkedWrong(snap.key, t));
            if (valid.length > 0) return { ...snap.stored.aiAnswer, texts: valid };
        }

        return null;
    }

    function applyMarkToOption(el, labelText) {
        if (!el) return;
        el.classList.remove('qk-wrong-ans');
        el.classList.add('qk-correct-ans');
        el.setAttribute('data-qk-marked', '1');
        if (!el.querySelector('.qk-badge')) {
            const badge = document.createElement('span');
            badge.className = 'qk-badge';
            badge.setAttribute('data-qk-badge', '1');
            badge.textContent = labelText || '✓ Đúng';
            el.appendChild(badge);
        }
    }

    function highlightCorrectAnswers() {
        clearAllAnswerMarks();
        if (!state.ansEnabled) {
            updateGhostBar('', 'hidden');
            return false;
        }

        const snap = buildLiveQuestionSnapshot();
        const best = resolveBestAnswerForSnapshot(snap);
        if (!best || (!best.texts?.length && !best.indices?.length)) {
            updateGhostBar('Chưa có đáp án...', 'idle');
            return false;
        }

        let matchedCount = 0;

        if (snap.domOptions.length > 0) {
            snap.domOptions.forEach(opt => {
                if (best.source !== 'verified' && isOptionMarkedWrong(snap.key, opt.text)) {
                    opt.el.classList.add('qk-wrong-ans');
                    return;
                }
                const matchByText = (best.texts || []).some(t => textsMatch(opt.text, t));
                const matchByIdx = matchByText ? false : (best.texts?.length === 0 && (best.indices || []).includes(opt.index));
                if (matchByText || matchByIdx) {
                    applyMarkToOption(opt.el, '✓ Đúng');
                    matchedCount++;
                }
            });
        }

        // Fill BLANK preview / Ghost bar
        const displayAnswer = (best.texts || []).join(' | ');
        updateGhostBar(displayAnswer || 'Đã có đáp án', best.source || 'game');

        if (best.explanation) {
            updateExplainBox(best.explanation, best.source || 'ai');
        }

        // Trigger Auto-Click if enabled and safe
        if (state.autoClickEnabled && matchedCount > 0 && lastAutoClickedKey !== snap.key) {
            scheduleAutoClick(snap, best);
        }

        return matchedCount > 0 || snap.type === 'BLANK';
    }

    function highlightCorrectAnswersAI(answerTexts, explanation, qKeyOverride) {
        const snap = buildLiveQuestionSnapshot();
        const qKey = qKeyOverride || snap.key;
        const cleanTexts = (answerTexts || []).map(t => String(t).trim()).filter(Boolean);
        if (!qKey || cleanTexts.length === 0) return;

        const entry = {
            texts: cleanTexts,
            indices: [],
            explanation: explanation || '',
            source: 'ai',
            updatedAt: Date.now()
        };

        aiCacheSession.set(qKey, entry);
        saveGlobalCacheEntry(qKey, entry);

        if (snap.stored) {
            snap.stored.aiAnswer = entry;
            if (snap.stored.source === 'none') snap.stored.source = 'ai';
        }

        if (state.ansEnabled) {
            highlightCorrectAnswers();
        }
        renderAnswersMenu();
    }

    function toggleAnswersEn(enabled) {
        state.ansEnabled = typeof enabled === 'boolean' ? enabled : !state.ansEnabled;
        gmSet('ansEnabled', state.ansEnabled);
        toggleAllInjectedAnswers(state.ansEnabled);
    }

    function toggleAllInjectedAnswers(show) {
        if (!show) {
            clearAllAnswerMarks();
            updateGhostBar('', 'hidden');
        } else {
            highlightCorrectAnswers();
        }
        const chk = shadow?.getElementById('chk-ans');
        if (chk) chk.checked = !!show;
    }

    // ==================== AUTO-CLICK & AUTO-SUBMIT ====================
    function scheduleAutoClick(snap, best) {
        if (autoClickTimer) clearTimeout(autoClickTimer);
        const min = Math.max(400, Number(state.autoClickMinMs) || 1500);
        const max = Math.max(min, Number(state.autoClickMaxMs) || 3200);
        const delay = Math.floor(min + Math.random() * (max - min));

        autoClickTimer = setTimeout(() => {
            if (!state.autoClickEnabled || !state.ansEnabled) return;
            const liveSnap = buildLiveQuestionSnapshot();
            if (liveSnap.key !== snap.key) return;

            const targets = liveSnap.domOptions.filter(opt =>
                !isOptionMarkedWrong(liveSnap.key, opt.text) &&
                (best.texts || []).some(t => textsMatch(opt.text, t))
            );

            if (targets.length === 0) return;
            lastAutoClickedKey = liveSnap.key;
            targets.forEach((t, idx) => {
                setTimeout(() => {
                    lastClickedInfo = { qKey: liveSnap.key, text: t.text };
                    t.el.click();
                }, idx * 240);
            });

            if (state.autoSubmitEnabled) {
                setTimeout(() => {
                    const submitBtn = Array.from(document.querySelectorAll('button')).find(b =>
                        isElementVisible(b) &&
                        !b.closest('#qk-helper-host') &&
                        /submit|nộp|kiểm tra|xác nhận|tiếp/i.test(b.innerText || '')
                    );
                    if (submitBtn && !submitBtn.disabled) submitBtn.click();
                }, targets.length * 260 + 450);
            }
        }, delay);
    }

    // ==================== AI MULTI-PROVIDER ENGINE ====================
    function getActiveProfile() {
        return state.apiProfiles.find(p => p.id === state.activeApiId) || state.apiProfiles[0];
    }

    function parseKeysList(rawKeys) {
        return String(rawKeys || '')
            .split(/[\n,;]+/)
            .map(k => k.trim())
            .filter(Boolean);
    }

    function isKeyOnCooldown(key) {
        const exp = rateLimitCooldowns.get(key);
        if (!exp) return false;
        if (Date.now() > exp) {
            rateLimitCooldowns.delete(key);
            return false;
        }
        return true;
    }

    function fetchImageAsBase64(url) {
        return new Promise((resolve) => {
            if (!url) return resolve(null);
            if (imageBase64Cache.has(url)) return resolve(imageBase64Cache.get(url));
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
                            const dataUrl = reader.result;
                            if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image')) {
                                const parts = dataUrl.split(',');
                                const mimeMatch = parts[0].match(/data:(.*?);base64/);
                                const result = {
                                    dataUrl,
                                    mimeType: mimeMatch ? mimeMatch[1] : 'image/jpeg',
                                    base64: parts[1]
                                };
                                imageBase64Cache.set(url, result);
                                resolve(result);
                            } else {
                                resolve(null);
                            }
                        };
                        reader.onerror = () => resolve(null);
                        reader.readAsDataURL(blob);
                    } catch (_) {
                        resolve(null);
                    }
                },
                onerror: () => resolve(null),
                ontimeout: () => resolve(null)
            });
        });
    }

    function gmRequestJson({ method, url, headers, body, timeout = 18000 }) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: method || 'POST',
                url,
                headers: headers || {},
                data: body ? JSON.stringify(body) : undefined,
                timeout,
                onload: (res) => {
                    let parsed = null;
                    try {
                        parsed = res.responseText ? JSON.parse(res.responseText) : null;
                    } catch (_) {}
                    resolve({ status: res.status, data: parsed, raw: res.responseText });
                },
                onerror: (err) => reject(new Error('Lỗi kết nối mạng')),
                ontimeout: () => reject(new Error('Quá thời gian chờ phản hồi API'))
            });
        });
    }

    async function callSingleProviderKey({ provider, model, apiKey, prompt, imageData, isExplain }) {
        const cfg = PROVIDER_CONFIG[provider];
        if (!cfg) throw new Error('Provider không hợp lệ');

        if (provider === 'gemini') {
            const url = `${cfg.endpoint}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
            const parts = [{ text: prompt }];
            if (imageData && state.visionEnabled) {
                parts.push({
                    inline_data: {
                        mime_type: imageData.mimeType,
                        data: imageData.base64
                    }
                });
            }
            const res = await gmRequestJson({
                method: 'POST',
                url,
                headers: { 'Content-Type': 'application/json' },
                body: {
                    contents: [{ parts }],
                    generationConfig: {
                        temperature: 0.2,
                        maxOutputTokens: isExplain ? 400 : 120
                    }
                }
            });
            if (res.status === 429) throw Object.assign(new Error('429 Rate Limit'), { status: 429 });
            if (res.status < 200 || res.status >= 300) {
                throw Object.assign(new Error(res.data?.error?.message || `HTTP ${res.status}`), { status: res.status });
            }
            const text = res.data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('\n') || '';
            return stripReasoningTags(text);
        }

        // OpenAI-compatible providers (Groq, Cerebras, OpenRouter, Mistral, OpenAI)
        const headers = {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
        };
        if (provider === 'openrouter') {
            headers['HTTP-Referer'] = 'https://wayground.com';
            headers['X-Title'] = 'Wayground Helper by quangkhoi';
        }

        let userContent = prompt;
        if (imageData && state.visionEnabled && cfg.supportsVision(model)) {
            userContent = [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: imageData.dataUrl } }
            ];
        }

        const payload = {
            model,
            messages: [
                {
                    role: 'system',
                    content: 'Bạn là trợ lý giải câu hỏi trắc nghiệm chính xác tuyệt đối. Luôn trả lời ngắn gọn đúng định dạng yêu cầu.'
                },
                { role: 'user', content: userContent }
            ]
        };

        if (isReasoningModel(model)) {
            payload.temperature = 1;
            payload.max_completion_tokens = isExplain ? 900 : 512;
            if (supportsReasoningEffort(provider, model)) {
                payload.reasoning_effort = 'low';
            }
        } else {
            payload.temperature = 0.2;
            payload.max_tokens = isExplain ? 240 : 75;
        }

        const res = await gmRequestJson({
            method: 'POST',
            url: cfg.endpoint,
            headers,
            body: payload
        });

        if (res.status === 429) throw Object.assign(new Error('429 Rate Limit'), { status: 429 });
        if (res.status < 200 || res.status >= 300) {
            throw Object.assign(new Error(res.data?.error?.message || `HTTP ${res.status}`), { status: res.status });
        }

        const msg = res.data?.choices?.[0]?.message;
        const rawText = msg?.content || msg?.reasoning_content || '';
        return stripReasoningTags(rawText);
    }

    async function invokeAiWithFallback({ prompt, imageData, isExplain }) {
        const active = getActiveProfile();
        const order = [active];
        if (state.autoFallbackApi) {
            state.apiProfiles.forEach(p => {
                if (p.id !== active.id) order.push(p);
            });
        }

        let lastErr = null;
        for (const prof of order) {
            const keys = parseKeysList(prof.keys);
            for (const key of keys) {
                if (isKeyOnCooldown(key)) continue;
                try {
                    const text = await callSingleProviderKey({
                        provider: prof.provider,
                        model: prof.model || PROVIDER_CONFIG[prof.provider].defaultModel,
                        apiKey: key,
                        prompt,
                        imageData,
                        isExplain
                    });
                    if (text) return { text, profile: prof };
                } catch (err) {
                    lastErr = err;
                    if (err && err.status === 429) {
                        rateLimitCooldowns.set(key, Date.now() + 60000);
                    }
                }
            }
        }
        throw lastErr || new Error('Chưa có API Key hợp lệ hoặc tất cả key đang cooldown 429.');
    }

    function buildAiPrompt(snap, isExplain) {
        const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
        const wrongSet = wrongAnswersMap.get(snap.key);
        const wrongList = wrongSet ? Array.from(wrongSet) : [];

        let prompt = `Loại câu hỏi: ${snap.type}\nCâu hỏi: ${snap.text || '(Xem hình ảnh đính kèm)'}\n`;
        if (snap.domOptions.length > 0) {
            prompt += 'Các đáp án:\n';
            snap.domOptions.forEach((o, i) => {
                const prefix = letters[i] || String(i + 1);
                const wrongNote = isOptionMarkedWrong(snap.key, o.text) ? ' [ĐÃ BỊ BÁO SAI - LOẠI BỎ]' : '';
                prompt += `${prefix}. ${o.text || '(Hình ảnh)'}${wrongNote}\n`;
            });
        }
        if (wrongList.length > 0) {
            prompt += `\nLưu ý: Tuyệt đối KHÔNG chọn lại các đáp án đã sai sau: ${wrongList.join('; ')}\n`;
        }

        if (isExplain) {
            prompt += '\nHãy giải thích ngắn gọn (2-4 câu) bằng tiếng Việt tại sao đáp án đúng là chính xác.';
        } else if (snap.type === 'BLANK') {
            prompt += '\nChỉ trả lời đúng chuỗi điền vào chỗ trống, không giải thích dài dòng.';
        } else if (snap.type === 'MSQ') {
            prompt += '\nNếu có nhiều đáp án đúng, trả lời các chữ cái cách nhau bởi dấu phẩy (VD: A, C). Chỉ trả lời chữ cái.';
        } else {
            prompt += '\nChỉ trả lời đúng 1 chữ cái đại diện đáp án đúng (VD: A hoặc B hoặc C hoặc D). Không thêm chữ thừa.';
        }
        return prompt;
    }

    function parseAiAnswerLetters(rawText, domOptions, qType) {
        if (!rawText) return [];
        const cleaned = stripReasoningTags(rawText).trim();

        if (qType === 'BLANK' || domOptions.length === 0) {
            return [cleaned.replace(/^đáp án\s*[:\-]\s*/i, '').trim()];
        }

        const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
        const matched = [];

        // Match exact option text first if AI returned full text
        domOptions.forEach(o => {
            if (o.text && normalizeText(cleaned) === normalizeText(o.text)) {
                matched.push(o.text);
            }
        });
        if (matched.length > 0) return matched;

        // Parse letters A-F
        const tokenMatches = cleaned.toUpperCase().match(/\b([A-F])\b/g);
        if (tokenMatches) {
            tokenMatches.forEach(ch => {
                const idx = letters.indexOf(ch);
                if (idx >= 0 && domOptions[idx] && !matched.includes(domOptions[idx].text)) {
                    matched.push(domOptions[idx].text);
                }
            });
        }
        if (matched.length > 0) return matched;

        // Fallback partial containment
        domOptions.forEach(o => {
            if (o.text && normalizeText(cleaned).includes(normalizeText(o.text))) {
                matched.push(o.text);
            }
        });
        return matched;
    }

    async function solveCurrentQuestionWithAi(force = false) {
        if (!state.aiEnabled && !force) return;
        const snap = buildLiveQuestionSnapshot();
        if (!snap.key || (!snap.text && !snap.image)) return;

        // Clear stale explain box on question change
        if (lastSolvedQuestionKey !== snap.key) {
            lastSolvedQuestionKey = snap.key;
            updateExplainBox('', 'idle');
        }

        // Strict single-call token-saving guard
        if (!force) {
            const existing = resolveBestAnswerForSnapshot(snap);
            if (existing && (existing.texts?.length > 0 || existing.indices?.length > 0)) {
                if (state.ansEnabled) highlightCorrectAnswers();
                return;
            }
            // Also never call AI while game is showing post-answer feedback screen
            if (detectPostAnswerFeedbackFromDom()) {
                return;
            }
            if (inFlightQuestionKey === snap.key) return;
        }

        const active = getActiveProfile();
        const keys = parseKeysList(active?.keys);
        if (keys.length === 0 && !state.autoFallbackApi) {
            setAiIndicatorColor('warn', 'Chưa nhập API Key');
            return;
        }

        inFlightQuestionKey = snap.key;
        setAiIndicatorColor('working', 'AI đang giải...');

        try {
            let imageData = null;
            if (snap.image && state.visionEnabled) {
                imageData = await fetchImageAsBase64(snap.image);
            }
            const prompt = buildAiPrompt(snap, false);
            const { text, profile } = await invokeAiWithFallback({ prompt, imageData, isExplain: false });
            const chosenTexts = parseAiAnswerLetters(text, snap.domOptions, snap.type);

            if (chosenTexts.length > 0) {
                highlightCorrectAnswersAI(chosenTexts, `AI (${PROVIDER_CONFIG[profile.provider].label}): ${chosenTexts.join(', ')}`, snap.key);
                setAiIndicatorColor('ok', `Đã giải (${PROVIDER_CONFIG[profile.provider].label})`);
                showToast(`AI chọn: ${chosenTexts.join(', ')}`);
            } else {
                setAiIndicatorColor('warn', 'AI trả lời không khớp đáp án');
            }
        } catch (err) {
            setAiIndicatorColor('error', err?.message || 'Lỗi AI');
        } finally {
            if (inFlightQuestionKey === snap.key) {
                inFlightQuestionKey = null;
            }
        }
    }

    async function explainCurrentQuestionWithAi() {
        const snap = buildLiveQuestionSnapshot();
        if (!snap.key || (!snap.text && !snap.image)) {
            updateExplainBox('Chưa thấy câu hỏi đang hiển thị.', 'warn');
            return;
        }
        setAiIndicatorColor('working', 'Đang tạo giải thích...');
        updateExplainBox('Đang nhờ AI giải thích...', 'working');

        try {
            let imageData = null;
            if (snap.image && state.visionEnabled) {
                imageData = await fetchImageAsBase64(snap.image);
            }
            const prompt = buildAiPrompt(snap, true);
            const { text } = await invokeAiWithFallback({ prompt, imageData, isExplain: true });
            updateExplainBox(text || 'Không có nội dung giải thích.', 'ai');
            setAiIndicatorColor('ok', 'Đã giải thích xong');
        } catch (err) {
            updateExplainBox('Lỗi giải thích: ' + (err?.message || 'Unknown'), 'error');
            setAiIndicatorColor('error', err?.message || 'Lỗi AI');
        }
    }

    // ==================== TEST API & LIVE MODEL FETCH ====================
    async function testApi() {
        const prof = getActiveProfile();
        const keys = parseKeysList(prof?.keys);
        if (!prof || keys.length === 0) {
            setAiIndicatorColor('warn', 'Vui lòng nhập API Key trước khi Test.');
            return false;
        }
        setAiIndicatorColor('working', `Đang kiểm tra ${PROVIDER_CONFIG[prof.provider].label}...`);
        try {
            const resText = await callSingleProviderKey({
                provider: prof.provider,
                model: prof.model || PROVIDER_CONFIG[prof.provider].defaultModel,
                apiKey: keys[0],
                prompt: 'Reply ONLY with: OK',
                imageData: null,
                isExplain: false
            });
            if (resText) {
                setAiIndicatorColor('ok', `Kết nối thành công! Model: ${prof.model}`);
                showToast('Test API thành công!');
                return true;
            }
            setAiIndicatorColor('warn', 'API phản hồi rỗng.');
            return false;
        } catch (err) {
            setAiIndicatorColor('error', `Test thất bại: ${err?.message || 'Lỗi không xác định'}`);
            return false;
        }
    }

    async function fetchLiveModelsForActiveProfile() {
        const prof = getActiveProfile();
        const cfg = PROVIDER_CONFIG[prof.provider];
        const keys = parseKeysList(prof.keys);
        if (!cfg || !cfg.modelsEndpoint) return;
        if (prof.provider !== 'openrouter' && keys.length === 0) {
            setAiIndicatorColor('warn', 'Cần nhập API Key để tải danh sách model.');
            return;
        }

        setAiIndicatorColor('working', 'Đang tải danh sách model...');
        try {
            let url = cfg.modelsEndpoint;
            const headers = {};
            if (prof.provider === 'gemini') {
                url += `?key=${encodeURIComponent(keys[0])}`;
            } else if (keys[0]) {
                headers['Authorization'] = `Bearer ${keys[0]}`;
            }
            const res = await gmRequestJson({ method: 'GET', url, headers });
            if (res.status < 200 || res.status >= 300) {
                throw new Error(res.data?.error?.message || `HTTP ${res.status}`);
            }

            let list = [];
            if (prof.provider === 'gemini' && Array.isArray(res.data?.models)) {
                list = res.data.models
                    .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
                    .map(m => String(m.name || '').replace(/^models\//, ''));
            } else if (Array.isArray(res.data?.data)) {
                list = res.data.data.map(m => m.id).filter(Boolean);
                if (prof.provider === 'openrouter') {
                    const freeFirst = list.filter(id => id.includes(':free') || id === 'openrouter/free');
                    if (freeFirst.length > 0) list = freeFirst;
                }
            }

            if (list.length > 0) {
                cfg.models = Array.from(new Set([...list, ...cfg.models])).slice(0, 60);
                populateModelSelect(prof.provider, prof.model);
                setAiIndicatorColor('ok', `Đã tải ${list.length} model từ ${cfg.label}`);
            } else {
                setAiIndicatorColor('warn', 'Không tìm thấy model khả dụng.');
            }
        } catch (err) {
            setAiIndicatorColor('error', `Lỗi tải model: ${err?.message || ''}`);
        }
    }

    // ==================== STATUS INDICATOR & THEME HELPERS ====================
    function setAiIndicatorColor(status, message) {
        const dot = shadow?.getElementById('main-ai-indicator');
        const banner = shadow?.getElementById('api-status-banner');
        const classMap = {
            idle: 'ai-dot-idle',
            working: 'ai-dot-working',
            ok: 'ai-dot-ok',
            warn: 'ai-dot-warn',
            error: 'ai-dot-error'
        };
        if (dot) {
            dot.classList.remove('ai-dot-idle', 'ai-dot-working', 'ai-dot-ok', 'ai-dot-warn', 'ai-dot-error');
            dot.classList.add(classMap[status] || 'ai-dot-idle');
            if (message) dot.title = message;
        }
        if (banner && message) {
            banner.textContent = message;
            banner.className = 'status-banner status-' + (status || 'idle');
        }
    }

    function verifyBackgroundColor() {
        if (!panelEl) return;
        const bgTop = state.uiBgColor || '#0f172a';
        const bgBottom = shiftHex(bgTop, -14);
        panelEl.style.setProperty('--ui-accent', state.uiAccentColor);
        panelEl.style.setProperty('--ui-bg-top', bgTop);
        panelEl.style.setProperty('--ui-bg-bottom', bgBottom);
        panelEl.style.setProperty('--ans-color', state.answerColor);
        document.documentElement.style.setProperty('--ans-color', state.answerColor);
    }

    function showToast(msg) {
        if (!state.notificationsEnabled || !shadow) return;
        const toast = shadow.getElementById('qk-toast');
        if (!toast) return;
        toast.textContent = msg;
        toast.classList.add('show');
        clearTimeout(toast._t);
        toast._t = setTimeout(() => toast.classList.remove('show'), 2200);
    }

    function updateExplainBox(text, mode) {
        const box = shadow?.getElementById('explain-box');
        if (!box) return;
        if (!text) {
            box.textContent = 'Chưa có giải thích. Chọn câu hỏi hoặc bấm "Giải thích AI".';
            box.dataset.mode = 'idle';
            return;
        }
        box.textContent = text;
        box.dataset.mode = mode || 'ai';
    }

    function updateGhostBar(text, source) {
        if (!ghostBarEl) return;
        if (!state.ghostModeEnabled || source === 'hidden') {
            ghostBarEl.style.display = 'none';
            return;
        }
        ghostBarEl.style.display = 'flex';
        const ansEl = ghostBarEl.querySelector('#ghost-ans-text');
        const tagEl = ghostBarEl.querySelector('#ghost-source-tag');
        if (ansEl) ansEl.textContent = text || '...';
        if (tagEl) {
            tagEl.textContent = source === 'verified' ? '✓ Xác minh' : (source === 'game' ? 'Game' : 'AI');
        }
    }

    // ==================== SOLVER & DOM OBSERVER ====================
    function startQuizSolver() {
        if (solverInterval) clearInterval(solverInterval);
        solverInterval = setInterval(() => {
            const snap = buildLiveQuestionSnapshot();
            if (!snap.key) return;

            if (lastSolvedQuestionKey !== snap.key) {
                lastSolvedQuestionKey = snap.key;
                updateExplainBox('', 'idle');
                clearAllAnswerMarks();
            }

            // Detect wrong/right feedback first so wrong checkmarks vanish immediately
            const onFeedback = detectPostAnswerFeedbackFromDom();

            if (state.ansEnabled) {
                highlightCorrectAnswers();
            }

            if (!onFeedback && state.aiEnabled) {
                const best = resolveBestAnswerForSnapshot(snap);
                if (!best) {
                    solveCurrentQuestionWithAi(false);
                }
            }
        }, 700);
    }

    function setupDomObserver() {
        if (domObserver) domObserver.disconnect();
        const target = document.body || document.documentElement;
        if (!target) return;

        let debounce = null;
        domObserver = new MutationObserver((mutations) => {
            // Ignore mutations originating solely from our own badges/shadow host
            const relevant = mutations.some(m => {
                const t = m.target;
                if (!t) return false;
                if (t.id === 'qk-helper-host') return false;
                if (t.classList && (t.classList.contains('qk-badge') || t.classList.contains('qk-correct-ans'))) {
                    return m.type === 'attributes' ? false : false;
                }
                return true;
            });
            if (!relevant) return;

            clearTimeout(debounce);
            debounce = setTimeout(() => {
                detectPostAnswerFeedbackFromDom();
                if (state.ansEnabled) highlightCorrectAnswers();
            }, 180);
        });

        domObserver.observe(target, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['class', 'style', 'data-correct', 'aria-invalid']
        });

        // Track manual user option clicks to know which answer was picked if marked wrong
        document.addEventListener('click', (e) => {
            if (e.target && e.target.closest && e.target.closest('#qk-helper-host')) return;
            const opts = getVisibleOptionElements();
            for (const opt of opts) {
                if (opt === e.target || opt.contains(e.target)) {
                    const snap = buildLiveQuestionSnapshot();
                    if (snap.key) {
                        lastClickedInfo = { qKey: snap.key, text: extractTextWithMath(opt) };
                    }
                    break;
                }
            }
        }, true);
    }

    // ==================== EXPORT & BACKUP ====================
    function exportQuestions(format) {
        const list = Array.from(questionsMap.values());
        if (list.length === 0) {
            showToast('Chưa có câu hỏi nào được ghi nhận.');
            return;
        }
        let content = '';
        let mime = 'text/plain;charset=utf-8';
        let ext = 'txt';

        if (format === 'json') {
            content = JSON.stringify(list, null, 2);
            mime = 'application/json;charset=utf-8';
            ext = 'json';
        } else if (format === 'csv') {
            const esc = (s) => '"' + String(s || '').replace(/"/g, '""') + '"';
            const rows = ['Question,Answers,Source'];
            list.forEach(q => {
                const best = (q.verifiedAnswer?.texts?.length ? q.verifiedAnswer.texts : (q.correctTexts?.length ? q.correctTexts : q.aiAnswer?.texts)) || [];
                rows.push([esc(q.text), esc(best.join(' | ')), esc(q.source)].join(','));
            });
            content = rows.join('\n');
            mime = 'text/csv;charset=utf-8';
            ext = 'csv';
        } else {
            content = list.map((q, i) => {
                const best = (q.verifiedAnswer?.texts?.length ? q.verifiedAnswer.texts : (q.correctTexts?.length ? q.correctTexts : q.aiAnswer?.texts)) || [];
                return `${i + 1}. ${q.text}\n   => Đáp án (${q.source}): ${best.join(' | ') || 'Chưa có'}\n`;
            }).join('\n');
        }

        const blob = new Blob([content], { type: mime });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `wayground_quangkhoi_${Date.now()}.${ext}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    }

    function exportConfigBackup() {
        const backup = {
            version: '1.2.3',
            settings: {
                ansEnabled: state.ansEnabled,
                aiEnabled: state.aiEnabled,
                visionEnabled: state.visionEnabled,
                notificationsEnabled: state.notificationsEnabled,
                antiCheatEnabled: state.antiCheatEnabled,
                autoFallbackApi: state.autoFallbackApi,
                ghostModeEnabled: state.ghostModeEnabled,
                autoClickEnabled: state.autoClickEnabled,
                autoSubmitEnabled: state.autoSubmitEnabled,
                autoClickMinMs: state.autoClickMinMs,
                autoClickMaxMs: state.autoClickMaxMs,
                logoUrl: state.logoUrl,
                answerColor: state.answerColor,
                uiAccentColor: state.uiAccentColor,
                uiBgColor: state.uiBgColor,
                apiProfiles: state.apiProfiles,
                activeApiId: state.activeApiId
            }
        };
        const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `quangkhoi_helper_config_${Date.now()}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    }

    function importConfigBackup(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            try {
                const parsed = JSON.parse(String(reader.result || '{}'));
                const s = parsed.settings || parsed;
                Object.keys(s).forEach(k => {
                    if (k in state) {
                        state[k] = s[k];
                        gmSet(k, s[k]);
                    }
                });
                syncAllUiControls();
                verifyBackgroundColor();
                injectPageStyles();
                showToast('Đã khôi phục cấu hình!');
            } catch (_) {
                showToast('File cấu hình JSON không hợp lệ.');
            }
        };
        reader.readAsText(file);
    }

    // ==================== ANSWERS TAB RENDERING ====================
    function renderAnswersMenu() {
        const listEl = shadow?.getElementById('answers-list');
        const countEl = shadow?.getElementById('q-count-badge');
        if (!listEl) return;

        const searchVal = normalizeText(shadow.getElementById('search-ans')?.value || '');
        const items = Array.from(questionsMap.values());
        if (countEl) countEl.textContent = String(items.length);

        const filtered = items.filter(q => {
            if (!searchVal) return true;
            return normalizeText(q.text).includes(searchVal) ||
                q.options.some(o => normalizeText(o.text).includes(searchVal));
        });

        listEl.innerHTML = '';
        if (filtered.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'empty-msg';
            empty.textContent = items.length === 0
                ? 'Chưa bắt được câu hỏi nào từ game.'
                : 'Không tìm thấy câu hỏi khớp từ khóa.';
            listEl.appendChild(empty);
            return;
        }

        filtered.forEach((q, idx) => {
            const qKey = getQuestionCacheKey(q);
            const card = document.createElement('div');
            card.className = 'ans-card';

            const head = document.createElement('div');
            head.className = 'ans-card-head';

            const qTitle = document.createElement('div');
            qTitle.className = 'ans-q-text';
            qTitle.textContent = `${idx + 1}. ${q.text || '(Câu hỏi hình ảnh)'}`;

            const badge = document.createElement('span');
            badge.className = 'src-pill src-' + (q.source || 'none');
            badge.textContent = q.source === 'verified' ? '✓ Xác minh' : (q.source === 'game' ? 'Game' : (q.source === 'ai' ? 'AI' : 'Chưa giải'));

            head.appendChild(qTitle);
            head.appendChild(badge);
            card.appendChild(head);

            // Show valid answers only (never wrong answers!)
            let bestTexts = [];
            if (q.source === 'verified' && q.verifiedAnswer?.texts?.length) {
                bestTexts = q.verifiedAnswer.texts;
            } else if (q.correctTexts?.length) {
                bestTexts = q.correctTexts.filter(t => !isOptionMarkedWrong(qKey, t));
            } else {
                const c = aiCacheSession.get(qKey) || state.aiGlobalCache[qKey] || q.aiAnswer;
                if (c?.texts?.length) {
                    bestTexts = c.texts.filter(t => c.source === 'verified' || !isOptionMarkedWrong(qKey, t));
                }
            }

            const pillsWrap = document.createElement('div');
            pillsWrap.className = 'ans-pills';

            if (bestTexts.length > 0) {
                bestTexts.forEach(ansText => {
                    const pill = document.createElement('button');
                    pill.type = 'button';
                    pill.className = 'ans-pill';
                    pill.title = 'Bấm để copy đáp án';
                    pill.textContent = '✓ ' + ansText;
                    pill.addEventListener('click', () => {
                        navigator.clipboard?.writeText(ansText).catch(() => {});
                        showToast('Đã copy: ' + ansText.slice(0, 32));
                    });
                    pillsWrap.appendChild(pill);
                });
            } else {
                const none = document.createElement('span');
                none.className = 'muted-small';
                none.textContent = 'Chưa có đáp án đúng.';
                pillsWrap.appendChild(none);
            }
            card.appendChild(pillsWrap);

            // Show removed wrong answers subtly if any
            const wrongSet = wrongAnswersMap.get(qKey);
            if (wrongSet && wrongSet.size > 0) {
                const wInfo = document.createElement('div');
                wInfo.className = 'wrong-note';
                wInfo.textContent = 'Đã loại bỏ đáp án sai: ' + Array.from(wrongSet).join(' | ');
                card.appendChild(wInfo);
            }

            listEl.appendChild(card);
        });
    }

    // ==================== SHADOW DOM UI CONSTRUCTION ====================
    function populateModelSelect(provider, selectedModel) {
        const sel = shadow?.getElementById('api-model-select');
        const customIn = shadow?.getElementById('api-model-custom');
        if (!sel) return;
        const cfg = PROVIDER_CONFIG[provider] || PROVIDER_CONFIG.groq;
        sel.innerHTML = '';
        const list = cfg.models.includes(selectedModel) || !selectedModel
            ? cfg.models
            : [selectedModel, ...cfg.models];
        list.forEach(m => {
            const opt = document.createElement('option');
            opt.value = m;
            opt.textContent = m;
            sel.appendChild(opt);
        });
        sel.value = selectedModel || cfg.defaultModel;
        if (customIn) customIn.value = selectedModel || cfg.defaultModel;
    }

    function renderProfileSelect() {
        const sel = shadow?.getElementById('api-profile-select');
        if (!sel) return;
        sel.innerHTML = '';
        state.apiProfiles.forEach(p => {
            const opt = document.createElement('option');
            opt.value = p.id;
            const labelName = p.name && p.name.trim() ? p.name.trim() : '(Chưa đặt tên)';
            const provLabel = PROVIDER_CONFIG[p.provider]?.label || p.provider;
            opt.textContent = `${labelName} — ${provLabel}`;
            sel.appendChild(opt);
        });
        sel.value = state.activeApiId;

        const active = getActiveProfile();
        if (active) {
            const nameIn = shadow.getElementById('api-name');
            const provSel = shadow.getElementById('api-provider');
            const keysIn = shadow.getElementById('api-keys');
            const guideLink = shadow.getElementById('api-key-guide');

            // Keep name input empty if user hasn't named it yet
            if (nameIn) nameIn.value = active.name || '';
            if (provSel) provSel.value = active.provider;
            if (keysIn) keysIn.value = active.keys || '';
            populateModelSelect(active.provider, active.model);
            if (guideLink) {
                const cfg = PROVIDER_CONFIG[active.provider];
                guideLink.href = cfg?.keyGuideUrl || '#';
                guideLink.textContent = `Lấy Key ${cfg?.label || ''} miễn phí ↗`;
            }
        }
    }

    function syncAllUiControls() {
        if (!shadow) return;
        const setChk = (id, v) => {
            const el = shadow.getElementById(id);
            if (el) el.checked = !!v;
        };
        setChk('chk-ans', state.ansEnabled);
        setChk('chk-ai', state.aiEnabled);
        setChk('chk-vision', state.visionEnabled);
        setChk('chk-notif', state.notificationsEnabled);
        setChk('chk-anticheat', state.antiCheatEnabled);
        setChk('chk-fallback', state.autoFallbackApi);
        setChk('chk-ghost', state.ghostModeEnabled);
        setChk('chk-autoclick', state.autoClickEnabled);
        setChk('chk-autosubmit', state.autoSubmitEnabled);

        const setVal = (id, v) => {
            const el = shadow.getElementById(id);
            if (el) el.value = v;
        };
        setVal('in-min-ms', state.autoClickMinMs);
        setVal('in-max-ms', state.autoClickMaxMs);
        setVal('in-logo-url', state.logoUrl);
        setVal('in-ans-color', state.answerColor);
        setVal('in-ui-accent', state.uiAccentColor);
        setVal('in-ui-bg', state.uiBgColor);

        updateLogoDisplay(state.logoUrl);
        renderProfileSelect();
        renderAnswersMenu();
        updateGhostBar('', state.ghostModeEnabled ? 'idle' : 'hidden');
    }

    function updateLogoDisplay(url) {
        const img = shadow?.getElementById('logo-img');
        const fallback = shadow?.getElementById('logo-fallback');
        if (!img || !fallback) return;
        const cleanUrl = String(url || '').trim();
        if (!cleanUrl) {
            img.style.display = 'none';
            fallback.style.display = 'flex';
            return;
        }
        img.onload = () => {
            img.style.display = 'block';
            fallback.style.display = 'none';
        };
        img.onerror = () => {
            img.style.display = 'none';
            fallback.style.display = 'flex';
        };
        img.src = cleanUrl;
    }

    function clampPositionToViewport() {
        if (!panelEl) return;
        const rect = panelEl.getBoundingClientRect();
        const w = rect.width || (state.expanded ? 352 : 48);
        const h = rect.height || (state.expanded ? 420 : 48);
        const maxX = Math.max(8, window.innerWidth - w - 8);
        const maxY = Math.max(8, window.innerHeight - h - 8);
        state.uiPos.x = Math.max(8, Math.min(maxX, state.uiPos.x));
        state.uiPos.y = Math.max(8, Math.min(maxY, state.uiPos.y));
        panelEl.style.left = state.uiPos.x + 'px';
        panelEl.style.top = state.uiPos.y + 'px';
    }

    function setExpanded(flag) {
        state.expanded = !!flag;
        if (!panelEl) return;
        if (state.expanded) {
            panelEl.classList.add('expanded');
        } else {
            panelEl.classList.remove('expanded');
        }
        requestAnimationFrame(clampPositionToViewport);
    }

    function toggleHideUi() {
        state.hidden = !state.hidden;
        if (panelEl) {
            panelEl.style.display = state.hidden ? 'none' : 'flex';
        }
        if (!state.hidden) clampPositionToViewport();
    }

    function setupToggleControls() {
        if (!shadow || !panelEl) return;

        // Tab switching
        shadow.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const tab = btn.dataset.tab;
                state.activeTab = tab;
                shadow.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
                shadow.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p.dataset.pane === tab));
                if (tab === 'answers') renderAnswersMenu();
            });
        });

        // Pin & Hide
        const pinBtn = shadow.getElementById('btn-pin');
        pinBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            state.pinned = !state.pinned;
            pinBtn.classList.toggle('active', state.pinned);
            if (state.pinned) setExpanded(true);
        });

        shadow.getElementById('btn-hide').addEventListener('click', (e) => {
            e.stopPropagation();
            toggleHideUi();
            showToast(IS_MAC ? 'Đã ẩn UI. Nhấn phím Option để mở lại.' : 'Đã ẩn UI. Nhấn phím Ctrl để mở lại.');
        });

        // Hover expand / collapse when unpinned
        panelEl.addEventListener('mouseenter', () => {
            if (!state.pinned) setExpanded(true);
        });
        panelEl.addEventListener('mouseleave', () => {
            if (!state.pinned) setExpanded(false);
        });

        // Dragging on logo & header
        const dragHandles = [shadow.getElementById('logo-wrap'), shadow.getElementById('panel-header')];
        dragHandles.forEach(handle => {
            if (!handle) return;
            let dragging = false;
            let moved = false;
            let startX = 0, startY = 0, origX = 0, origY = 0;

            const onMove = (ev) => {
                if (!dragging) return;
                const pt = ev.touches ? ev.touches[0] : ev;
                const dx = pt.clientX - startX;
                const dy = pt.clientY - startY;
                if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
                state.uiPos.x = origX + dx;
                state.uiPos.y = origY + dy;
                clampPositionToViewport();
            };

            const onUp = () => {
                if (!dragging) return;
                dragging = false;
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
                window.removeEventListener('touchmove', onMove);
                window.removeEventListener('touchend', onUp);
                if (moved) {
                    gmSet('uiPos', state.uiPos);
                } else if (handle.id === 'logo-wrap' && !state.expanded) {
                    setExpanded(true);
                }
            };

            const onDown = (ev) => {
                if (ev.target && ev.target.closest && ev.target.closest('button, input, select')) return;
                const pt = ev.touches ? ev.touches[0] : ev;
                dragging = true;
                moved = false;
                startX = pt.clientX;
                startY = pt.clientY;
                origX = state.uiPos.x;
                origY = state.uiPos.y;
                window.addEventListener('mousemove', onMove);
                window.addEventListener('mouseup', onUp);
                window.addEventListener('touchmove', onMove, { passive: true });
                window.addEventListener('touchend', onUp);
            };

            handle.addEventListener('mousedown', onDown);
            handle.addEventListener('touchstart', onDown, { passive: true });
        });

        // Checkbox bindings
        const bindChk = (id, key, cb) => {
            const el = shadow.getElementById(id);
            if (!el) return;
            el.addEventListener('change', () => {
                state[key] = el.checked;
                gmSet(key, el.checked);
                if (cb) cb(el.checked);
            });
        };

        bindChk('chk-ans', 'ansEnabled', (v) => toggleAllInjectedAnswers(v));
        bindChk('chk-ai', 'aiEnabled', (v) => { if (v) solveCurrentQuestionWithAi(false); });
        bindChk('chk-vision', 'visionEnabled');
        bindChk('chk-notif', 'notificationsEnabled');
        bindChk('chk-anticheat', 'antiCheatEnabled');
        bindChk('chk-fallback', 'autoFallbackApi');
        bindChk('chk-ghost', 'ghostModeEnabled', () => highlightCorrectAnswers());
        bindChk('chk-autoclick', 'autoClickEnabled', (v) => { if (v) highlightCorrectAnswers(); });
        bindChk('chk-autosubmit', 'autoSubmitEnabled');

        // Action buttons in Main tab
        shadow.getElementById('btn-solve-now').addEventListener('click', () => solveCurrentQuestionWithAi(true));
        shadow.getElementById('btn-explain-now').addEventListener('click', () => explainCurrentQuestionWithAi());

        // Search in Answers tab
        shadow.getElementById('search-ans').addEventListener('input', renderAnswersMenu);

        // Export buttons
        shadow.getElementById('btn-exp-json').addEventListener('click', () => exportQuestions('json'));
        shadow.getElementById('btn-exp-txt').addEventListener('click', () => exportQuestions('txt'));
        shadow.getElementById('btn-exp-csv').addEventListener('click', () => exportQuestions('csv'));

        // AI Profiles tab
        shadow.getElementById('api-profile-select').addEventListener('change', (e) => {
            state.activeApiId = e.target.value;
            gmSet('activeApiId', state.activeApiId);
            renderProfileSelect();
        });

        shadow.getElementById('api-provider').addEventListener('change', (e) => {
            const prov = e.target.value;
            const cfg = PROVIDER_CONFIG[prov];
            populateModelSelect(prov, cfg.defaultModel);
            const guide = shadow.getElementById('api-key-guide');
            if (guide) {
                guide.href = cfg.keyGuideUrl;
                guide.textContent = `Lấy Key ${cfg.label} miễn phí ↗`;
            }
        });

        shadow.getElementById('api-model-select').addEventListener('change', (e) => {
            const customIn = shadow.getElementById('api-model-custom');
            if (customIn) customIn.value = e.target.value;
        });

        const saveCurrentProfileFromInputs = () => {
            const active = getActiveProfile();
            if (!active) return;
            active.name = (shadow.getElementById('api-name').value || '').trim();
            active.provider = shadow.getElementById('api-provider').value;
            const customModel = (shadow.getElementById('api-model-custom').value || '').trim();
            active.model = customModel || shadow.getElementById('api-model-select').value || PROVIDER_CONFIG[active.provider].defaultModel;
            active.keys = (shadow.getElementById('api-keys').value || '').trim();

            gmSet('apiProfiles', state.apiProfiles);
            gmSet('activeApiId', state.activeApiId);
            gmSet('apiProvider', active.provider);
            gmSet('apiKey', active.keys);
            renderProfileSelect();
        };

        shadow.getElementById('btn-save-profile').addEventListener('click', () => {
            saveCurrentProfileFromInputs();
            showToast('Đã lưu cấu hình AI!');
        });

        shadow.getElementById('btn-add-profile').addEventListener('click', () => {
            const newId = 'prof_' + Date.now();
            state.apiProfiles.push({
                id: newId,
                name: '',
                provider: 'groq',
                model: PROVIDER_CONFIG.groq.defaultModel,
                keys: ''
            });
            state.activeApiId = newId;
            gmSet('apiProfiles', state.apiProfiles);
            gmSet('activeApiId', newId);
            renderProfileSelect();
            shadow.getElementById('api-name')?.focus();
            showToast('Đã thêm AI mới — hãy tự đặt tên!');
        });

        shadow.getElementById('btn-del-profile').addEventListener('click', () => {
            if (state.apiProfiles.length <= 1) {
                showToast('Phải giữ lại ít nhất 1 cấu hình AI.');
                return;
            }
            state.apiProfiles = state.apiProfiles.filter(p => p.id !== state.activeApiId);
            state.activeApiId = state.apiProfiles[0].id;
            gmSet('apiProfiles', state.apiProfiles);
            gmSet('activeApiId', state.activeApiId);
            renderProfileSelect();
            showToast('Đã xóa cấu hình AI.');
        });

        shadow.getElementById('btn-fetch-models').addEventListener('click', () => {
            saveCurrentProfileFromInputs();
            fetchLiveModelsForActiveProfile();
        });

        shadow.getElementById('btn-test-api').addEventListener('click', () => {
            saveCurrentProfileFromInputs();
            testApi();
        });

        // Settings tab inputs
        shadow.getElementById('in-min-ms').addEventListener('change', (e) => {
            state.autoClickMinMs = Math.max(400, Number(e.target.value) || 1500);
            gmSet('autoClickMinMs', state.autoClickMinMs);
        });
        shadow.getElementById('in-max-ms').addEventListener('change', (e) => {
            state.autoClickMaxMs = Math.max(state.autoClickMinMs, Number(e.target.value) || 3200);
            gmSet('autoClickMaxMs', state.autoClickMaxMs);
        });

        shadow.getElementById('in-logo-url').addEventListener('input', (e) => {
            state.logoUrl = e.target.value.trim();
            gmSet('logoUrl', state.logoUrl);
            updateLogoDisplay(state.logoUrl);
        });

        shadow.getElementById('btn-reset-logo').addEventListener('click', () => {
            state.logoUrl = DEFAULT_LOGO_URL;
            gmSet('logoUrl', state.logoUrl);
            shadow.getElementById('in-logo-url').value = DEFAULT_LOGO_URL;
            updateLogoDisplay(DEFAULT_LOGO_URL);
        });

        shadow.getElementById('in-ans-color').addEventListener('input', (e) => {
            state.answerColor = e.target.value;
            gmSet('answerColor', state.answerColor);
            verifyBackgroundColor();
            injectPageStyles();
        });

        shadow.getElementById('in-ui-accent').addEventListener('input', (e) => {
            state.uiAccentColor = e.target.value;
            gmSet('uiAccentColor', state.uiAccentColor);
            verifyBackgroundColor();
        });

        shadow.getElementById('in-ui-bg').addEventListener('input', (e) => {
            state.uiBgColor = e.target.value;
            gmSet('uiBgColor', state.uiBgColor);
            verifyBackgroundColor();
        });

        shadow.getElementById('btn-backup-export').addEventListener('click', exportConfigBackup);
        shadow.getElementById('btn-backup-import').addEventListener('click', () => shadow.getElementById('in-backup-file').click());
        shadow.getElementById('in-backup-file').addEventListener('change', (e) => {
            importConfigBackup(e.target.files[0]);
            e.target.value = '';
        });

        // Keyboard shortcuts: Option (Mac) / Control (Win/Linux) press-and-release, 1-4 options, Alt+A re-solve
        let modOnlyDown = false;
        const toggleKey = IS_MAC ? 'Alt' : 'Control';

        window.addEventListener('keydown', (e) => {
            if (e.key === toggleKey && !e.shiftKey && !e.metaKey && (IS_MAC ? !e.ctrlKey : !e.altKey)) {
                modOnlyDown = true;
            } else {
                modOnlyDown = false;
            }

            if (e.altKey && (e.key === 'a' || e.key === 'A')) {
                e.preventDefault();
                solveCurrentQuestionWithAi(true);
                return;
            }

            const activeTag = document.activeElement?.tagName?.toLowerCase();
            if (activeTag === 'input' || activeTag === 'textarea' || document.activeElement?.isContentEditable) return;
            if (['1', '2', '3', '4'].includes(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) {
                const idx = Number(e.key) - 1;
                const opts = getVisibleOptionElements();
                if (opts[idx]) {
                    const snap = buildLiveQuestionSnapshot();
                    if (snap.key) lastClickedInfo = { qKey: snap.key, text: extractTextWithMath(opts[idx]) };
                    opts[idx].click();
                }
            }
        }, true);

        window.addEventListener('keyup', (e) => {
            if (e.key === toggleKey && modOnlyDown) {
                modOnlyDown = false;
                toggleHideUi();
            }
        }, true);

        // Mobile 3-finger simultaneous tap <= 500ms / <= 25px
        let touch3Start = null;
        window.addEventListener('touchstart', (e) => {
            if (e.touches && e.touches.length === 3) {
                touch3Start = {
                    time: Date.now(),
                    pts: Array.from(e.touches).map(t => ({ x: t.clientX, y: t.clientY }))
                };
            } else {
                touch3Start = null;
            }
        }, { passive: true });

        window.addEventListener('touchend', (e) => {
            if (!touch3Start) return;
            if (Date.now() - touch3Start.time <= 500 && e.changedTouches.length >= 1) {
                const movedTooFar = Array.from(e.changedTouches).some((ct, i) => {
                    const p = touch3Start.pts[i] || touch3Start.pts[0];
                    return Math.hypot(ct.clientX - p.x, ct.clientY - p.y) > 25;
                });
                if (!movedTooFar) toggleHideUi();
            }
            touch3Start = null;
        }, { passive: true });

        window.addEventListener('resize', clampPositionToViewport);
    }

    function createUi() {
        if (document.getElementById('qk-helper-host')) return;
        const mountTarget = document.body || document.documentElement;
        if (!mountTarget) return;

        hostEl = document.createElement('div');
        hostEl.id = 'qk-helper-host';
        hostEl.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
        shadow = hostEl.attachShadow({ mode: 'closed' });

        shadow.innerHTML = `
            <style>
                * { box-sizing: border-box; font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif; }
                .panel {
                    --ui-accent: ${state.uiAccentColor};
                    --ui-bg-top: ${state.uiBgColor};
                    --ui-bg-bottom: ${shiftHex(state.uiBgColor, -14)};
                    --ans-color: ${state.answerColor};
                    position: fixed;
                    left: ${state.uiPos.x}px;
                    top: ${state.uiPos.y}px;
                    width: 48px;
                    height: 48px;
                    border-radius: 14px;
                    border: 2px solid var(--ui-accent);
                    background: linear-gradient(155deg, var(--ui-bg-top), var(--ui-bg-bottom));
                    color: #f8fafc;
                    box-shadow: 0 10px 30px rgba(0,0,0,0.45);
                    backdrop-filter: blur(14px);
                    display: flex;
                    flex-direction: column;
                    overflow: hidden;
                    pointer-events: auto;
                    transition: width 0.2s ease, border-radius 0.2s ease;
                    user-select: none;
                }
                .panel.expanded {
                    width: min(352px, calc(100vw - 24px));
                    height: auto;
                    max-height: calc(100vh - 24px);
                    border-radius: 16px;
                }
                .panel-header {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    padding: 0;
                    min-height: 44px;
                    cursor: grab;
                }
                .panel.expanded .panel-header {
                    padding: 8px 10px;
                    border-bottom: 1px solid rgba(255,255,255,0.1);
                }
                .logo-wrap {
                    width: 44px;
                    height: 44px;
                    flex-shrink: 0;
                    border-radius: 12px;
                    overflow: hidden;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    background: rgba(255,255,255,0.08);
                    cursor: pointer;
                }
                .panel.expanded .logo-wrap {
                    width: 34px;
                    height: 34px;
                    border-radius: 10px;
                }
                #logo-img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                    display: block;
                }
                #logo-fallback {
                    width: 100%;
                    height: 100%;
                    display: none;
                    align-items: center;
                    justify-content: center;
                    font-weight: 800;
                    font-size: 14px;
                    color: #fff;
                    background: var(--ui-accent);
                }
                .brand-text, .head-controls, .tabs, .tab-body {
                    display: none;
                }
                .panel.expanded .brand-text {
                    display: flex;
                    flex-direction: column;
                    flex: 1;
                    min-width: 0;
                }
                .brand-title { font-size: 13px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .brand-sub { font-size: 10px; color: #94a3b8; }
                .panel.expanded .head-controls {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                }
                #main-ai-indicator {
                    width: 10px;
                    height: 10px;
                    border-radius: 50%;
                    display: inline-block;
                    transition: background-color 0.2s;
                }
                .ai-dot-idle { background-color: #94a3b8 !important; box-shadow: 0 0 6px #94a3b8 !important; }
                .ai-dot-working { background-color: #f59e0b !important; box-shadow: 0 0 8px #f59e0b !important; }
                .ai-dot-ok { background-color: #22c55e !important; box-shadow: 0 0 8px #22c55e !important; }
                .ai-dot-warn { background-color: #fb923c !important; box-shadow: 0 0 8px #fb923c !important; }
                .ai-dot-error { background-color: #ef4444 !important; box-shadow: 0 0 8px #ef4444 !important; }

                .icon-btn {
                    background: rgba(255,255,255,0.08);
                    border: 1px solid rgba(255,255,255,0.12);
                    color: #e2e8f0;
                    border-radius: 8px;
                    width: 26px;
                    height: 26px;
                    cursor: pointer;
                    font-size: 12px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .icon-btn.active, .icon-btn:hover { background: var(--ui-accent); color: #fff; }

                .panel.expanded .tabs {
                    display: grid;
                    grid-template-columns: repeat(4, 1fr);
                    gap: 4px;
                    padding: 6px 8px;
                    background: rgba(0,0,0,0.2);
                }
                .tab-btn {
                    background: transparent;
                    border: none;
                    color: #94a3b8;
                    font-size: 11px;
                    font-weight: 600;
                    padding: 6px 4px;
                    border-radius: 8px;
                    cursor: pointer;
                }
                .tab-btn.active {
                    background: var(--ui-accent);
                    color: #fff;
                }
                .panel.expanded .tab-body {
                    display: block;
                    padding: 10px;
                    overflow-y: auto;
                    max-height: 390px;
                }
                .tab-pane { display: none; flex-direction: column; gap: 8px; }
                .tab-pane.active { display: flex; }

                .row-toggle {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    font-size: 12px;
                    padding: 6px 8px;
                    border-radius: 10px;
                    background: rgba(255,255,255,0.05);
                }
                .btn-row { display: flex; gap: 6px; flex-wrap: wrap; }
                .btn {
                    flex: 1;
                    background: var(--ui-accent);
                    color: #fff;
                    border: none;
                    border-radius: 9px;
                    padding: 7px 10px;
                    font-size: 12px;
                    font-weight: 600;
                    cursor: pointer;
                }
                .btn-sec {
                    background: rgba(255,255,255,0.1);
                    color: #e2e8f0;
                    border: 1px solid rgba(255,255,255,0.15);
                }
                .btn-danger { background: #dc2626; }
                .btn-sm { padding: 5px 8px; font-size: 11px; flex: 0 0 auto; }

                .explain-box {
                    font-size: 11.5px;
                    line-height: 1.45;
                    background: rgba(0,0,0,0.28);
                    border: 1px solid rgba(255,255,255,0.1);
                    border-radius: 10px;
                    padding: 8px;
                    color: #e2e8f0;
                    max-height: 110px;
                    overflow-y: auto;
                    user-select: text;
                }
                input[type="text"], input[type="number"], select, textarea {
                    width: 100%;
                    background: rgba(15,23,42,0.75);
                    border: 1px solid rgba(255,255,255,0.16);
                    color: #f8fafc;
                    border-radius: 8px;
                    padding: 6px 8px;
                    font-size: 12px;
                    outline: none;
                }
                label.field-lbl { font-size: 11px; color: #94a3b8; display: block; margin-bottom: 3px; }
                .field-group { display: flex; flex-direction: column; gap: 3px; }
                .color-row { display: flex; align-items: center; justify-content: space-between; font-size: 12px; background: rgba(255,255,255,0.05); padding: 5px 8px; border-radius: 8px; }
                input[type="color"] { width: 34px; height: 24px; border: none; background: transparent; cursor: pointer; }

                .ans-card {
                    background: rgba(255,255,255,0.05);
                    border: 1px solid rgba(255,255,255,0.08);
                    border-radius: 10px;
                    padding: 8px;
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                }
                .ans-card-head { display: flex; justify-content: space-between; gap: 6px; align-items: flex-start; }
                .ans-q-text { font-size: 11.5px; font-weight: 600; color: #f1f5f9; user-select: text; }
                .src-pill { font-size: 10px; padding: 2px 6px; border-radius: 999px; white-space: nowrap; font-weight: 700; }
                .src-verified { background: #16a34a; color: #fff; }
                .src-game { background: #2563eb; color: #fff; }
                .src-ai { background: #7c3aed; color: #fff; }
                .src-none { background: #475569; color: #e2e8f0; }

                .ans-pills { display: flex; flex-wrap: wrap; gap: 5px; }
                .ans-pill {
                    background: rgba(34,197,94,0.18);
                    border: 1px solid rgba(34,197,94,0.45);
                    color: #bbf7d0;
                    border-radius: 8px;
                    padding: 4px 8px;
                    font-size: 11px;
                    cursor: pointer;
                    text-align: left;
                }
                .wrong-note { font-size: 10px; color: #fca5a5; opacity: 0.85; }
                .empty-msg, .muted-small { font-size: 11px; color: #94a3b8; text-align: center; padding: 8px; }

                .status-banner {
                    font-size: 11px;
                    padding: 6px 8px;
                    border-radius: 8px;
                    background: rgba(255,255,255,0.06);
                    border-left: 3px solid #94a3b8;
                }
                .status-ok { border-left-color: #22c55e; color: #86efac; }
                .status-working { border-left-color: #f59e0b; color: #fde68a; }
                .status-warn { border-left-color: #fb923c; color: #fed7aa; }
                .status-error { border-left-color: #ef4444; color: #fecaca; }

                .guide-link { font-size: 11px; color: #93c5fd; text-decoration: none; }
                .guide-link:hover { text-decoration: underline; }

                #qk-toast {
                    position: fixed;
                    bottom: 20px;
                    left: 50%;
                    transform: translateX(-50%) translateY(20px);
                    background: rgba(15,23,42,0.94);
                    color: #fff;
                    padding: 7px 14px;
                    border-radius: 999px;
                    font-size: 12px;
                    border: 1px solid var(--ui-accent);
                    opacity: 0;
                    pointer-events: none;
                    transition: all 0.2s ease;
                }
                #qk-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

                #qk-ghost-bar {
                    position: fixed;
                    bottom: 12px;
                    right: 12px;
                    max-width: 340px;
                    background: rgba(15,23,42,0.88);
                    border: 1px solid rgba(255,255,255,0.16);
                    color: #f8fafc;
                    border-radius: 10px;
                    padding: 6px 10px;
                    font-size: 12px;
                    display: none;
                    align-items: center;
                    gap: 8px;
                    pointer-events: auto;
                    backdrop-filter: blur(8px);
                }
                #ghost-source-tag { font-size: 10px; padding: 2px 6px; border-radius: 6px; background: var(--ui-accent); font-weight: 700; }
                .credits { font-size: 10px; color: #64748b; text-align: center; padding-top: 4px; }
            </style>

            <div class="panel" id="qk-panel">
                <div class="panel-header" id="panel-header">
                    <div class="logo-wrap" id="logo-wrap" title="Wayground Helper - Project Edit by quangkhoi">
                        <img id="logo-img" alt="QK" />
                        <div id="logo-fallback">QK</div>
                    </div>
                    <div class="brand-text">
                        <div class="brand-title">Wayground Helper</div>
                        <div class="brand-sub">Project Edit by quangkhoi • v1.2.3</div>
                    </div>
                    <div class="head-controls">
                        <span id="main-ai-indicator" class="ai-dot-idle" title="Trạng thái AI"></span>
                        <button class="icon-btn" id="btn-pin" title="Ghim bảng">📌</button>
                        <button class="icon-btn" id="btn-hide" title="Ẩn nhanh (${IS_MAC ? 'Option' : 'Ctrl'})">✕</button>
                    </div>
                </div>

                <div class="tabs">
                    <button class="tab-btn active" data-tab="main">Chính</button>
                    <button class="tab-btn" data-tab="answers">Đáp án <span id="q-count-badge">0</span></button>
                    <button class="tab-btn" data-tab="ai">AI (5 Free)</button>
                    <button class="tab-btn" data-tab="settings">Cài đặt</button>
                </div>

                <div class="tab-body">
                    <div class="tab-pane active" data-pane="main">
                        <div class="row-toggle"><span>Hiện đáp án trên đề</span><input type="checkbox" id="chk-ans" /></div>
                        <div class="row-toggle"><span>AI tự động giải (1 lần/câu)</span><input type="checkbox" id="chk-ai" /></div>
                        <div class="row-toggle"><span>Smart Vision (Đọc ảnh)</span><input type="checkbox" id="chk-vision" /></div>
                        <div class="row-toggle"><span>Ghost Mini Bar</span><input type="checkbox" id="chk-ghost" /></div>
                        <div class="row-toggle"><span>Auto-Click đáp án</span><input type="checkbox" id="chk-autoclick" /></div>
                        <div class="row-toggle"><span>Auto-Submit sau click</span><input type="checkbox" id="chk-autosubmit" /></div>
                        <div class="btn-row">
                            <button class="btn" id="btn-solve-now">⚡ Giải AI (Alt+A)</button>
                            <button class="btn btn-sec" id="btn-explain-now">💡 Giải thích AI</button>
                        </div>
                        <div class="explain-box" id="explain-box">Chưa có giải thích.</div>
                    </div>

                    <div class="tab-pane" data-pane="answers">
                        <input type="text" id="search-ans" placeholder="Tìm nhanh câu hỏi hoặc đáp án..." />
                        <div class="btn-row">
                            <button class="btn btn-sec btn-sm" id="btn-exp-json">Xuất .JSON</button>
                            <button class="btn btn-sec btn-sm" id="btn-exp-txt">Xuất .TXT</button>
                            <button class="btn btn-sec btn-sm" id="btn-exp-csv">Xuất .CSV</button>
                        </div>
                        <div id="answers-list"></div>
                    </div>

                    <div class="tab-pane" data-pane="ai">
                        <div class="field-group">
                            <label class="field-lbl">Chọn Profile AI</label>
                            <div class="btn-row">
                                <select id="api-profile-select" style="flex:1"></select>
                                <button class="btn btn-sm" id="btn-add-profile">+ Thêm</button>
                                <button class="btn btn-danger btn-sm" id="btn-del-profile">Xóa</button>
                            </div>
                        </div>
                        <div class="field-group">
                            <label class="field-lbl">Tên AI (Tự đặt)</label>
                            <input type="text" id="api-name" value="" placeholder="Tự đặt tên AI (để trống nếu muốn)..." />
                        </div>
                        <div class="field-group">
                            <label class="field-lbl">Nhà cung cấp AI</label>
                            <select id="api-provider">
                                <option value="groq">Groq (Free - Nhanh nhất)</option>
                                <option value="cerebras">Cerebras (Free - Siêu nhanh)</option>
                                <option value="openrouter">OpenRouter (Free Models)</option>
                                <option value="mistral">Mistral (Free Tier)</option>
                                <option value="gemini">Google Gemini (Free)</option>
                                <option value="openai">OpenAI (Paid)</option>
                            </select>
                            <a class="guide-link" id="api-key-guide" href="#" target="_blank" rel="noopener">Lấy Key miễn phí ↗</a>
                        </div>
                        <div class="field-group">
                            <label class="field-lbl">Model AI</label>
                            <div class="btn-row">
                                <select id="api-model-select" style="flex:1"></select>
                                <button class="btn btn-sec btn-sm" id="btn-fetch-models">🔄 Model</button>
                            </div>
                            <input type="text" id="api-model-custom" placeholder="Hoặc nhập tên model tùy chỉnh..." />
                        </div>
                        <div class="field-group">
                            <label class="field-lbl">API Key (nhiều key cách nhau bởi dấu phẩy hoặc xuống dòng)</label>
                            <textarea id="api-keys" rows="2" placeholder="Dán API Key vào đây..."></textarea>
                        </div>
                        <div class="row-toggle"><span>Tự chuyển Provider/Key khi lỗi 429</span><input type="checkbox" id="chk-fallback" /></div>
                        <div class="btn-row">
                            <button class="btn" id="btn-save-profile">💾 Lưu</button>
                            <button class="btn btn-sec" id="btn-test-api">🔌 Test API</button>
                        </div>
                        <div class="status-banner" id="api-status-banner">Sẵn sàng kiểm tra kết nối API.</div>
                    </div>

                    <div class="tab-pane" data-pane="settings">
                        <div class="row-toggle"><span>Anti-Cheat (Giả lập Focus/Tab)</span><input type="checkbox" id="chk-anticheat" /></div>
                        <div class="row-toggle"><span>Thông báo (Toast)</span><input type="checkbox" id="chk-notif" /></div>
                        <div class="btn-row">
                            <div class="field-group" style="flex:1">
                                <label class="field-lbl">Auto-Click Min (ms)</label>
                                <input type="number" id="in-min-ms" min="400" step="100" />
                            </div>
                            <div class="field-group" style="flex:1">
                                <label class="field-lbl">Auto-Click Max (ms)</label>
                                <input type="number" id="in-max-ms" min="500" step="100" />
                            </div>
                        </div>
                        <div class="field-group">
                            <label class="field-lbl">URL Logo Menu</label>
                            <div class="btn-row">
                                <input type="text" id="in-logo-url" style="flex:1" placeholder="Dán URL ảnh logo..." />
                                <button class="btn btn-sec btn-sm" id="btn-reset-logo">Mặc định</button>
                            </div>
                        </div>
                        <div class="color-row"><span>Màu viền & tích đáp án</span><input type="color" id="in-ans-color" /></div>
                        <div class="color-row"><span>Màu nhấn giao diện (Accent)</span><input type="color" id="in-ui-accent" /></div>
                        <div class="color-row"><span>Màu nền giao diện</span><input type="color" id="in-ui-bg" /></div>
                        <div class="btn-row">
                            <button class="btn btn-sec btn-sm" id="btn-backup-export">⬇ Backup JSON</button>
                            <button class="btn btn-sec btn-sm" id="btn-backup-import">⬆ Khôi phục JSON</button>
                            <input type="file" id="in-backup-file" accept=".json" style="display:none" />
                        </div>
                        <div class="credits">Phím tắt: ${IS_MAC ? 'Option' : 'Ctrl'} (Ẩn/Hiện) • 1-4 (Chọn) • Alt+A (Giải AI)<br/>Project Edit by quangkhoi</div>
                    </div>
                </div>
            </div>

            <div id="qk-ghost-bar">
                <span id="ghost-source-tag">AI</span>
                <span id="ghost-ans-text">...</span>
            </div>
            <div id="qk-toast"></div>
        `;

        mountTarget.appendChild(hostEl);
        panelEl = shadow.getElementById('qk-panel');
        ghostBarEl = shadow.getElementById('qk-ghost-bar');

        syncAllUiControls();
        verifyBackgroundColor();
        setupToggleControls();
        clampPositionToViewport();
    }

    // ==================== BOOTSTRAP ====================
    function init() {
        injectPageStyles();
        createUi();
        setupDomObserver();
        startQuizSolver();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
