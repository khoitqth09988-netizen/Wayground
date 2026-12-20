// ==UserScript==
// @name         Wayground & Quizizz Helper - Project Edit by quangkhoi
// @namespace    Project Edit by quangkhoi
// @version      1.1.0
// @description  Wayground & Quizizz Helper - Multi-AI Free (Gemini/Groq/OpenRouter/Cerebras/Mistral), Vision+KaTeX, Token Saver, Auto-Click, Ghost Bar, Mac Option support (Project Edit by quangkhoi)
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

    const TAG = '[Project Edit by quangkhoi]';
    const VERSION = '1.1.0';
    const targetWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');

    const DEFAULT_LOGO_URL = 'https://cdn11.dienmaycholon.vn/filewebdmclnew/public/userupload/files/Image%20FP_2024/hinh-anime-2.jpg';
    const DEFAULT_ANSWER_COLOR = '#39be44';
    const DEFAULT_UI_ACCENT_COLOR = '#39be44';
    const DEFAULT_UI_BG_COLOR = '#131723';

    const PROVIDER_CONFIG = {
        gemini: {
            label: 'Gemini',
            defaultModel: 'gemini-2.5-flash-lite',
            models: ['gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-flash-lite-latest', 'gemini-2.5-flash'],
            supportsVision: true
        },
        groq: {
            label: 'Groq',
            defaultModel: 'llama-3.3-70b-versatile',
            models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'meta-llama/llama-4-scout-17b-16e-instruct'],
            supportsVision: (m) => String(m || '').includes('llama-4') || String(m || '').includes('vision')
        },
        openrouter: {
            label: 'OpenRouter',
            defaultModel: 'openrouter/free',
            models: ['openrouter/free', 'meta-llama/llama-3.3-70b-instruct:free', 'google/gemini-2.0-flash-exp:free', 'qwen/qwen2.5-vl-32b-instruct:free'],
            supportsVision: (m) => String(m || '').includes('vl') || String(m || '').includes('gemini') || String(m || '').includes('vision')
        },
        cerebras: {
            label: 'Cerebras',
            defaultModel: 'llama-3.3-70b',
            models: ['llama-3.3-70b', 'llama3.1-8b', 'qwen-3-32b'],
            supportsVision: false
        },
        mistral: {
            label: 'Mistral',
            defaultModel: 'mistral-small-latest',
            models: ['mistral-small-latest', 'pixtral-12b-2409', 'open-mistral-nemo'],
            supportsVision: (m) => String(m || '').includes('pixtral')
        },
        openai: {
            label: 'OpenAI',
            defaultModel: 'gpt-4o-mini',
            models: ['gpt-4o-mini', 'gpt-4.1-mini'],
            supportsVision: true
        }
    };

    // ================= STATE & STORAGE =================
    let ansEnabled = GM_getValue('ansEnabled', true);
    let aiEnabled = GM_getValue('aiEnabled', false);
    let visionEnabled = GM_getValue('visionEnabled', true);
    let notificationsEnabled = GM_getValue('notificationsEnabled', true);
    let antiCheatEnabled = GM_getValue('antiCheatEnabled', true);
    let autoFallbackApi = GM_getValue('autoFallbackApi', true);
    let ghostModeEnabled = GM_getValue('ghostModeEnabled', false);

    let autoClickEnabled = GM_getValue('autoClickEnabled', false);
    let autoSubmitEnabled = GM_getValue('autoSubmitEnabled', false);
    let autoClickMinMs = Number(GM_getValue('autoClickMinMs', 1500)) || 1500;
    let autoClickMaxMs = Number(GM_getValue('autoClickMaxMs', 3200)) || 3200;

    let logoUrl = GM_getValue('logoUrl', DEFAULT_LOGO_URL) || DEFAULT_LOGO_URL;
    let answerColor = GM_getValue('answerColor', DEFAULT_ANSWER_COLOR) || DEFAULT_ANSWER_COLOR;
    let uiAccentColor = GM_getValue('uiAccentColor', DEFAULT_UI_ACCENT_COLOR) || DEFAULT_UI_ACCENT_COLOR;
    let uiBgColor = GM_getValue('uiBgColor', DEFAULT_UI_BG_COLOR) || DEFAULT_UI_BG_COLOR;

    let apiProfiles = [];
    let activeApiId = GM_getValue('activeApiId', '');

    const questionsMap = new Map();
    const aiCache = new Map();
    const aiExplainCache = new Map();
    const imageBase64Cache = new Map();
    const aiInFlight = new Set();
    const profileCooldowns = new Map(); // id -> timestamp

    let uiHost = null;
    let shadow = null;
    let uiMounted = false;
    let isPinned = false;
    let isExpandedTouch = false;
    let isUiHidden = false;
    let currentTab = 'main';
    let lastSolvedKey = '';
    let lastAutoClickedKey = '';
    let autoClickTimer = null;
    let observerTimer = null;
    let currentGhostAnswerText = '';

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

    // ================= SESSION & GLOBAL CACHE PERSISTENCE =================
    function getSessionStorageKey() {
        const match = location.pathname.match(/\/(?:game|join\/game|quiz)\/([^/?#]+)/i);
        const slug = match ? match[1].slice(0, 28) : 'default';
        return `qk_session_v11_${location.host}_${slug}`;
    }

    function loadPersistedCaches() {
        try {
            const globalAi = GM_getValue('aiGlobalCache', null);
            if (Array.isArray(globalAi)) {
                globalAi.forEach(([k, v]) => {
                    if (k && v) aiCache.set(k, v);
                });
            }
            const sessRaw = sessionStorage.getItem(getSessionStorageKey());
            if (sessRaw) {
                const parsed = JSON.parse(sessRaw);
                if (Array.isArray(parsed.questions)) {
                    parsed.questions.forEach(q => {
                        if (q && q.id) questionsMap.set(q.id, q);
                    });
                }
                if (Array.isArray(parsed.aiCache)) {
                    parsed.aiCache.forEach(([k, v]) => {
                        if (k && v) aiCache.set(k, v);
                    });
                }
            }
        } catch (_) {}
    }

    function saveSessionState() {
        try {
            const payload = {
                questions: Array.from(questionsMap.values()).slice(0, 250),
                aiCache: Array.from(aiCache.entries()).slice(-150)
            };
            sessionStorage.setItem(getSessionStorageKey(), JSON.stringify(payload));
        } catch (_) {}
    }

    function saveGlobalAiCache() {
        try {
            const trimmed = Array.from(aiCache.entries()).slice(-200);
            GM_setValue('aiGlobalCache', trimmed);
        } catch (_) {}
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
                if (antiCheatEnabled && blockedEvents.has(type)) return;
                return origDocAdd(type, listener, options);
            };

            const origWinAdd = targetWindow.addEventListener.bind(targetWindow);
            targetWindow.addEventListener = function (type, listener, options) {
                if (antiCheatEnabled && (type === 'blur' || type === 'pagehide' || type === 'visibilitychange')) return;
                return origWinAdd(type, listener, options);
            };
        } catch (err) {
            logWarn('Anti-Cheat init partial:', err);
        }
    }

    // ================= TEXT, KATEX & HTML CLEANING =================
    function stripHtml(input) {
        if (!input || typeof input !== 'string') return '';
        let s = input;
        // Preserve KaTeX LaTeX formula & drop visual duplicate (.katex-html)
        s = s.replace(/<span[^>]*class="[^"]*katex-html[^"]*"[^>]*>[\s\S]*?<\/span>/gi, ' ');
        s = s.replace(/<annotation[^>]*encoding="application\/x-tex"[^>]*>([\s\S]*?)<\/annotation>/gi, ' $1 ');
        return s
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

    function extractCleanDomText(el) {
        if (!el) return '';
        try {
            if (el.querySelector && el.querySelector('.katex, annotation[encoding="application/x-tex"]')) {
                const clone = el.cloneNode(true);
                clone.querySelectorAll('.katex').forEach(kNode => {
                    const tex = kNode.querySelector('annotation[encoding="application/x-tex"]');
                    if (tex && tex.textContent) {
                        kNode.replaceWith(document.createTextNode(` ${tex.textContent.trim()} `));
                    } else {
                        kNode.querySelectorAll('.katex-html').forEach(h => h.remove());
                    }
                });
                return (clone.innerText || clone.textContent || '').replace(/\s+/g, ' ').trim();
            }
        } catch (_) {}
        return stripHtml(el.innerText || el.textContent || '');
    }

    function normalizeText(str) {
        return stripHtml(String(str || ''))
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim();
    }

    // ================= API PROFILES & 5 FREE AI PROVIDERS =================
    function isProfileVisionCapable(profile) {
        if (!profile) return false;
        const cfg = PROVIDER_CONFIG[profile.provider];
        if (!cfg) return false;
        if (typeof cfg.supportsVision === 'function') {
            return cfg.supportsVision(profile.model || cfg.defaultModel);
        }
        return Boolean(cfg.supportsVision);
    }

    function loadInitialApiProfiles() {
        const saved = GM_getValue('apiProfiles', null);
        if (Array.isArray(saved) && saved.length > 0) {
            apiProfiles = saved
                .filter(p => p && typeof p.key === 'string' && p.key.trim())
                .map(p => {
                    const prov = PROVIDER_CONFIG[p.provider] ? p.provider : 'gemini';
                    return {
                        id: p.id || ('api_' + Date.now() + Math.random()),
                        name: p.name || `${PROVIDER_CONFIG[prov].label} Key`,
                        provider: prov,
                        model: p.model || PROVIDER_CONFIG[prov].defaultModel,
                        key: p.key.trim(),
                        status: p.status || 'untested'
                    };
                });
        } else {
            apiProfiles = [];
            const legacyKey = GM_getValue('apiKey', '');
            const legacyProvider = GM_getValue('apiProvider', 'gemini');
            if (legacyKey && typeof legacyKey === 'string' && legacyKey.trim()) {
                const prov = PROVIDER_CONFIG[legacyProvider] ? legacyProvider : 'gemini';
                const profile = {
                    id: 'api_' + Date.now(),
                    name: `${PROVIDER_CONFIG[prov].label} #1`,
                    provider: prov,
                    model: PROVIDER_CONFIG[prov].defaultModel,
                    key: legacyKey.trim(),
                    status: 'untested'
                };
                apiProfiles.push(profile);
                activeApiId = profile.id;
                saveApiProfiles();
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
                timeout: options.timeout || 22000,
                onload(res) {
                    let parsed = null;
                    try {
                        parsed = JSON.parse(res.responseText || '{}');
                    } catch (_) {}
                    if (res.status >= 200 && res.status < 300) {
                        resolve({ status: res.status, data: parsed, raw: res.responseText });
                    } else {
                        const errMsg = (parsed && parsed.error && (parsed.error.message || parsed.error))
                            ? (parsed.error.message || JSON.stringify(parsed.error))
                            : (parsed && parsed.message ? parsed.message : `HTTP ${res.status}`);
                        const err = new Error(String(errMsg));
                        err.status = res.status;
                        reject(err);
                    }
                },
                onerror() {
                    reject(new Error('Network error'));
                },
                ontimeout() {
                    reject(new Error('Timeout'));
                }
            });
        });
    }

    async function fetchImageAsBase64(url) {
        if (!url || url.startsWith('data:')) {
            if (url && url.startsWith('data:image/')) {
                const m = url.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
                if (m) return { mimeType: m[1], base64: m[2], dataUrl: url };
            }
            return null;
        }
        if (imageBase64Cache.has(url)) return imageBase64Cache.get(url);

        return new Promise((resolve) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url,
                responseType: 'blob',
                timeout: 6000,
                onload(res) {
                    try {
                        if (res.status < 200 || res.status >= 300 || !res.response) {
                            resolve(null);
                            return;
                        }
                        const blob = res.response;
                        if (blob.size > 2.5 * 1024 * 1024) {
                            resolve(null);
                            return;
                        }
                        const reader = new FileReader();
                        reader.onloadend = () => {
                            const dataUrl = String(reader.result || '');
                            const m = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
                            if (m) {
                                const obj = { mimeType: m[1], base64: m[2], dataUrl };
                                if (imageBase64Cache.size > 40) imageBase64Cache.clear();
                                imageBase64Cache.set(url, obj);
                                resolve(obj);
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

    async function callSingleApiProfile(profile, promptText, images = [], isExplain = false) {
        if (!profile || !profile.key) throw new Error('Thiếu API Key');

        const cfg = PROVIDER_CONFIG[profile.provider] || PROVIDER_CONFIG.gemini;
        const model = (profile.model && profile.model.trim()) ? profile.model.trim() : cfg.defaultModel;
        const useVision = images.length > 0 && isProfileVisionCapable({ provider: profile.provider, model });
        const sysPrompt = isExplain
            ? 'Trả lời ngắn gọn 1-2 câu bằng tiếng Việt: nêu đáp án đúng và lý do.'
            : 'Reply ONLY JSON: {"i":[1-based option indices]} or {"a":["exact short answer"]}. No prose.';
        const maxTokens = isExplain ? 200 : 75;

        if (profile.provider === 'gemini') {
            const parts = [{ text: `${sysPrompt}\n${promptText}` }];
            if (useVision) {
                images.slice(0, 5).forEach(img => {
                    parts.push({ inline_data: { mime_type: img.mimeType, data: img.base64 } });
                });
            }
            const res = await gmRequestJson({
                method: 'POST',
                url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(profile.key)}`,
                data: {
                    contents: [{ parts }],
                    generationConfig: { temperature: 0.1, maxOutputTokens: maxTokens }
                }
            });
            const outParts = res.data?.candidates?.[0]?.content?.parts || [];
            return outParts.map(p => p.text || '').join('\n').trim();
        }

        // OpenAI-compatible endpoints (Groq, OpenRouter, Cerebras, Mistral, OpenAI)
        const endpointMap = {
            groq: 'https://api.groq.com/openai/v1/chat/completions',
            openrouter: 'https://openrouter.ai/api/v1/chat/completions',
            cerebras: 'https://api.cerebras.ai/v1/chat/completions',
            mistral: 'https://api.mistral.ai/v1/chat/completions',
            openai: 'https://api.openai.com/v1/chat/completions'
        };
        const headers = {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${profile.key}`
        };
        if (profile.provider === 'openrouter') {
            headers['HTTP-Referer'] = 'https://wayground.com';
            headers['X-Title'] = 'Wayground & Quizizz Helper';
        }

        let userContent = promptText;
        if (useVision) {
            userContent = [{ type: 'text', text: promptText }];
            images.slice(0, 5).forEach(img => {
                userContent.push({ type: 'image_url', image_url: { url: img.dataUrl } });
            });
        }

        const res = await gmRequestJson({
            method: 'POST',
            url: endpointMap[profile.provider],
            headers,
            data: {
                model,
                temperature: 0.1,
                max_tokens: maxTokens,
                messages: [
                    { role: 'system', content: sysPrompt },
                    { role: 'user', content: userContent }
                ]
            }
        });
        return (res.data?.choices?.[0]?.message?.content || '').trim();
    }

    async function callAiWithMultiFallback(promptText, images = [], isExplain = false, forceVisionFirst = false) {
        if (!apiProfiles.length) {
            throw new Error('Chưa có API Key nào được lưu');
        }

        const now = Date.now();
        const active = apiProfiles.find(p => p.id === activeApiId) || apiProfiles[0];
        let candidates = autoFallbackApi
            ? [active, ...apiProfiles.filter(p => p.id !== active.id)]
            : [active];

        if (forceVisionFirst && images.length > 0 && autoFallbackApi) {
            const visionOnes = candidates.filter(isProfileVisionCapable);
            const textOnes = candidates.filter(p => !isProfileVisionCapable(p));
            candidates = [...visionOnes, ...textOnes];
        }

        // Put non-cooldown keys first
        const ready = candidates.filter(p => (profileCooldowns.get(p.id) || 0) <= now);
        const cooling = candidates.filter(p => (profileCooldowns.get(p.id) || 0) > now);
        const queue = ready.length ? [...ready, ...cooling] : candidates;

        let lastError = null;
        for (const profile of queue) {
            try {
                const reply = await callSingleApiProfile(profile, promptText, images, isExplain);
                profile.status = 'ok';
                profileCooldowns.delete(profile.id);
                if (profile.id !== activeApiId) {
                    activeApiId = profile.id;
                    showToast(`Fallback sang ${profile.name} thành công`, 'info');
                }
                saveApiProfiles();
                renderApiProfiles();
                return { reply, profile };
            } catch (err) {
                lastError = err;
                if (err.status === 429) {
                    profile.status = 'cooldown';
                    profileCooldowns.set(profile.id, Date.now() + 60000);
                } else {
                    profile.status = 'error';
                }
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
            const reply = await callSingleApiProfile(profile, 'Q:2+2?\nO:1)3|2)4', [], false);
            profile.status = 'ok';
            profileCooldowns.delete(profile.id);
            saveApiProfiles();
            renderApiProfiles();
            setAiIndicatorColor(uiAccentColor);
            showToast(`Test ${profile.name} OK: ${reply.slice(0, 35)}`, 'success');
            return true;
        } catch (err) {
            profile.status = err.status === 429 ? 'cooldown' : 'error';
            saveApiProfiles();
            renderApiProfiles();
            setAiIndicatorColor('#ef4444');
            showToast(`Test ${profile.name} lỗi: ${err.message}`, 'error');
            return false;
        }
    }

    // ================= NETWORK INTERCEPTORS (SOCKET.IO SAFE) =================
    function shouldInspectGameUrl(rawUrl) {
        if (!rawUrl || typeof rawUrl !== 'string') return false;
        const u = rawUrl.toLowerCase();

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
            u.includes('/attempt')
        );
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

        let correctTexts = options.filter(o => o.isCorrect).map(o => o.text || (o.media[0] ? '[Ảnh]' : `Option ${o.index + 1}`));
        let matchPairs = [];
        let reorderSequence = [];

        // MATCH question type
        if (type.includes('MATCH')) {
            const rawMatches = Array.isArray(struct.matches) ? struct.matches : [];
            if (rawMatches.length && options.length) {
                if (Array.isArray(ansField)) {
                    ansField.forEach((mIdx, leftIdx) => {
                        const leftText = options[leftIdx]?.text || `#${leftIdx + 1}`;
                        const rightObj = rawMatches[mIdx] || options[mIdx];
                        const rightText = stripHtml(rightObj?.text || rightObj?.value || '') || `#${mIdx + 1}`;
                        matchPairs.push({ left: leftText, right: rightText });
                    });
                } else {
                    options.forEach((opt, i) => {
                        const r = rawMatches[i];
                        if (r) {
                            matchPairs.push({ left: opt.text || `#${i + 1}`, right: stripHtml(r.text || r.value || '') });
                        }
                    });
                }
            }
            if (matchPairs.length) {
                correctTexts = matchPairs.map(p => `${p.left} → ${p.right}`);
            }
        }

        // REORDER question type
        if (type.includes('REORDER') || type.includes('ORDER')) {
            if (Array.isArray(ansField) && ansField.length && options.length) {
                ansField.forEach((optIdx, orderPos) => {
                    const target = options[optIdx];
                    if (target) {
                        reorderSequence.push({ order: orderPos + 1, text: target.text || `Item ${optIdx + 1}`, index: optIdx });
                    }
                });
            }
            if (reorderSequence.length) {
                correctTexts = reorderSequence.map(r => `${r.order}. ${r.text}`);
            }
        }

        // BLANK / FILL / OPEN / DROPDOWN
        const isTextType = type.includes('BLANK') || type.includes('FILL') || type.includes('OPEN') || type.includes('DROPDOWN');
        if (isTextType) {
            const blankAnswers = [];
            if (typeof ansField === 'string' && ansField.trim()) {
                blankAnswers.push(stripHtml(ansField));
            } else if (Array.isArray(ansField)) {
                ansField.forEach(a => {
                    if (typeof a === 'string' && a.trim()) blankAnswers.push(stripHtml(a));
                    else if (typeof a === 'number' && options[a]) blankAnswers.push(options[a].text);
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

        const hasAnswer = correctTexts.length > 0 || options.some(o => o.isCorrect) || matchPairs.length > 0 || reorderSequence.length > 0;
        if (!qText && !qMedia.length && !options.length) return null;

        return {
            id,
            type,
            question: qText || (qMedia.length ? '[Câu hỏi hình ảnh]' : ''),
            media: qMedia,
            options,
            correctTexts,
            matchPairs,
            reorderSequence,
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
                if (val && typeof val === 'object') walk(val, depth + 1);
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
            saveSessionState();
            if (uiMounted) {
                renderAnswersMenu();
                startQuizSolver();
            }
        }
    }

    function installNetworkInterceptors() {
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

        if (typeof targetWindow.fetch === 'function' && !targetWindow.fetch.__qkHooked) {
            const origFetch = targetWindow.fetch;
            const hookedFetch = function (input) {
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
                const txt = extractCleanDomText(el);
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
            '[role="option"]',
            '[data-testid*="reorder-item"]',
            '[class*="reorder-option"]'
        ];

        const raw = [];
        for (const sel of selectors) {
            document.querySelectorAll(sel).forEach(el => {
                if (el.closest('#qk-helper-host') || el.hasAttribute('data-qk-injected')) return;
                const rect = el.getBoundingClientRect();
                if (rect.width > 20 && rect.height > 20) raw.push(el);
            });
            if (raw.length >= 2) break;
        }

        return raw.filter(el => !raw.some(other => other !== el && el.contains(other)));
    }

    function getOptionInfo(el, idx) {
        const text = extractCleanDomText(el);
        const imgs = Array.from(el.querySelectorAll('img'))
            .map(img => img.src || '')
            .filter(Boolean);
        return { el, idx, text, norm: normalizeText(text), imgs };
    }

    function findMatchingQuestion() {
        if (!questionsMap.size) return null;

        const idAttrEl = document.querySelector('[data-quesid], [data-question-id], [data-testid*="question-"]');
        if (idAttrEl) {
            const attrId = idAttrEl.getAttribute('data-quesid') || idAttrEl.getAttribute('data-question-id');
            if (attrId && questionsMap.has(attrId)) return questionsMap.get(attrId);
        }

        const domQ = normalizeText(getDomQuestionText());
        const domOpts = getDomOptionButtons().map(getOptionInfo);

        if (domQ && domQ.length >= 3) {
            for (const qData of questionsMap.values()) {
                const qNorm = normalizeText(qData.question);
                if (!qNorm) continue;
                if (qNorm === domQ || (qNorm.length >= 8 && (domQ.includes(qNorm) || qNorm.includes(domQ)))) {
                    return qData;
                }
            }
        }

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
                min-width: 24px !important;
                height: 24px !important;
                padding: 0 6px !important;
                border-radius: 99px !important;
                background: var(--qk-ans-color) !important;
                color: #ffffff !important;
                font-weight: 800 !important;
                font-size: 13px !important;
                line-height: 24px !important;
                text-align: center !important;
                z-index: 9999 !important;
                pointer-events: none !important;
                box-shadow: 0 2px 8px rgba(0,0,0,0.35) !important;
            }
            .qk-blank-hint {
                display: inline-flex !important;
                flex-wrap: wrap !important;
                align-items: center !important;
                gap: 6px !important;
                margin: 8px 0 !important;
                padding: 7px 12px !important;
                border-radius: 10px !important;
                background: rgba(19, 23, 35, 0.94) !important;
                border: 2px solid var(--qk-ans-color) !important;
                color: #ffffff !important;
                font-size: 13.5px !important;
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
        if (shadow) shadow.host.style.setProperty('--ans-color', answerColor);
    }

    function updateGhostBar(text) {
        currentGhostAnswerText = text || '';
        if (!shadow) return;
        const bar = shadow.querySelector('#qk-ghost-bar');
        const txtEl = shadow.querySelector('#qk-ghost-text');
        if (!bar || !txtEl) return;

        if (ghostModeEnabled && ansEnabled && currentGhostAnswerText) {
            txtEl.textContent = currentGhostAnswerText;
            bar.classList.add('show');
        } else {
            bar.classList.remove('show');
        }
    }

    function clearInjectedAnswers() {
        document.querySelectorAll('.qk-correct-ans').forEach(el => {
            el.classList.remove('qk-correct-ans', 'qk-ans-hidden');
        });
        document.querySelectorAll('[data-qk-injected="true"]').forEach(el => el.remove());
        updateGhostBar('');
    }

    function markOptionCorrect(el, badgeText = '✓') {
        if (!el) return;
        ensurePageStyles();
        el.classList.add('qk-correct-ans');
        if (!ansEnabled) el.classList.add('qk-ans-hidden');

        if (!el.querySelector('.qk-ans-badge')) {
            const badge = document.createElement('span');
            badge.className = 'qk-ans-badge';
            badge.setAttribute('data-qk-injected', 'true');
            badge.textContent = badgeText;
            el.appendChild(badge);
        }
    }

    function injectBlankAnswerHint(answerTexts) {
        if (!answerTexts || !answerTexts.length) return;
        ensurePageStyles();

        const targetInput = document.querySelector('input[type="text"], textarea, [data-testid*="fill-in-the-blank"], [contenteditable="true"], select');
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
        updateGhostBar(show ? currentGhostAnswerText : '');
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

    // ================= AUTO-CLICK WITH RANDOM HUMAN DELAY =================
    function scheduleAutoClick(elementsToClick, currentKey) {
        if (!autoClickEnabled || !elementsToClick.length) return;
        if (lastAutoClickedKey === currentKey) return;

        clearTimeout(autoClickTimer);
        const min = Math.max(300, Math.min(autoClickMinMs, autoClickMaxMs));
        const max = Math.max(min, autoClickMaxMs);
        const delay = Math.floor(min + Math.random() * (max - min));

        autoClickTimer = setTimeout(() => {
            if (!autoClickEnabled || lastAutoClickedKey === currentKey) return;
            const liveQ = `${normalizeText(getDomQuestionText())}::${getDomOptionButtons().length}`;
            if (liveQ !== currentKey) return;

            lastAutoClickedKey = currentKey;
            elementsToClick.forEach((el, idx) => {
                setTimeout(() => {
                    if (el && document.contains(el)) el.click();
                }, idx * 220);
            });

            if (autoSubmitEnabled) {
                setTimeout(() => {
                    const submitBtn = document.querySelector('[data-testid*="submit"], button[class*="submit"], [data-testid="next-button"]');
                    if (submitBtn && !submitBtn.disabled) submitBtn.click();
                }, elementsToClick.length * 220 + 350);
            }
        }, delay);
    }

    // ================= SOLVERS =================
    function highlightCorrectAnswers(qIdOrObj, currentKey = '') {
        const qData = typeof qIdOrObj === 'string' ? questionsMap.get(qIdOrObj) : qIdOrObj;
        if (!qData || !qData.hasAnswer) return false;

        clearInjectedAnswers();
        updateGhostBar(qData.correctTexts.join(' | '));

        if (qData.matchPairs && qData.matchPairs.length) {
            injectBlankAnswerHint(qData.correctTexts);
            return true;
        }

        const domOpts = getDomOptionButtons().map(getOptionInfo);

        if (qData.reorderSequence && qData.reorderSequence.length) {
            let stamped = false;
            qData.reorderSequence.forEach(item => {
                const norm = normalizeText(item.text);
                const found = domOpts.find(d => d.norm === norm || (norm.length >= 3 && d.norm.includes(norm)));
                if (found) {
                    markOptionCorrect(found.el, `#${item.order}`);
                    stamped = true;
                }
            });
            if (!stamped) injectBlankAnswerHint(qData.correctTexts);
            return true;
        }

        const isTextType = qData.type.includes('BLANK') || qData.type.includes('FILL') || qData.type.includes('OPEN') || qData.type.includes('DROPDOWN');
        if (isTextType || !qData.options.length || !domOpts.length) {
            injectBlankAnswerHint(qData.correctTexts);
            return qData.correctTexts.length > 0;
        }

        const correctOpts = qData.options.filter(o => o.isCorrect);
        const clickedEls = [];

        for (const cOpt of correctOpts) {
            const cNorm = normalizeText(cOpt.text);
            let matchedEl = null;

            if (cNorm) {
                const found = domOpts.find(d => d.norm === cNorm || (cNorm.length >= 4 && (d.norm.includes(cNorm) || cNorm.includes(d.norm))));
                if (found) matchedEl = found.el;
            }
            if (!matchedEl && cOpt.media.length) {
                const foundImg = domOpts.find(d => d.imgs.some(di => cOpt.media.some(cm => di.includes(cm) || cm.includes(di))));
                if (foundImg) matchedEl = foundImg.el;
            }
            if (!matchedEl && domOpts[cOpt.index] && !cNorm && !cOpt.media.length) {
                matchedEl = domOpts[cOpt.index].el;
            }

            if (matchedEl) {
                markOptionCorrect(matchedEl);
                clickedEls.push(matchedEl);
            }
        }

        if (!clickedEls.length && qData.correctTexts.length) {
            injectBlankAnswerHint(qData.correctTexts);
            return true;
        }

        if (clickedEls.length && currentKey) {
            scheduleAutoClick(clickedEls, currentKey);
        }

        return clickedEls.length > 0;
    }

    function parseAiReply(replyText) {
        const result = { answers: [], indices: [] };
        if (!replyText) return result;

        const jsonMatch = replyText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            try {
                const obj = JSON.parse(jsonMatch[0]);
                const rawAns = obj.a || obj.answers;
                const rawIdx = obj.i || obj.indices;
                if (Array.isArray(rawAns)) result.answers = rawAns.map(a => String(a).trim()).filter(Boolean);
                if (Array.isArray(rawIdx)) result.indices = rawIdx.map(n => parseInt(n, 10)).filter(n => !Number.isNaN(n));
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

    function buildCompactPrompt(domQ, domOpts, hasImages) {
        let prompt = `Q:${(domQ || (hasImages ? '[See image]' : '')).slice(0, 500)}`;
        if (domOpts.length) {
            const optsLine = domOpts.map((o, i) => {
                const label = o.text ? o.text.slice(0, 120) : (o.imgs.length ? `[Img#${i + 1}]` : `[Opt#${i + 1}]`);
                return `${i + 1})${label}`;
            }).join('|');
            prompt += `\nO:${optsLine}`;
        } else {
            prompt += '\nType:FillBlank';
        }
        return prompt;
    }

    async function highlightCorrectAnswersAI(forceRefresh = false) {
        if (!aiEnabled && !forceRefresh) return false;
        const domQ = getDomQuestionText();
        const domOpts = getDomOptionButtons().map(getOptionInfo);
        const qImgs = getDomQuestionImages();
        const optImgs = domOpts.flatMap(o => o.imgs);
        const allImgUrls = [...new Set([...qImgs, ...optImgs])];

        if (!domQ && !allImgUrls.length && !domOpts.length) return false;

        const cacheKey = `${normalizeText(domQ)}::${domOpts.map(o => o.norm || o.imgs[0] || '').join('|')}`;
        const currentKey = `${normalizeText(domQ)}::${domOpts.length}`;

        if (!forceRefresh && aiCache.has(cacheKey)) {
            applyAiMatchToDom(aiCache.get(cacheKey), domOpts, currentKey);
            setAiIndicatorColor(uiAccentColor);
            return true;
        }

        if (aiInFlight.has(cacheKey)) return false;
        aiInFlight.add(cacheKey);
        setAiIndicatorColor('#f59e0b');

        try {
            // Smart Vision: chỉ fetch ảnh Base64 khi bật Vision, có ảnh thật và cần nhìn ảnh
            let imagesPayload = [];
            const active = apiProfiles.find(p => p.id === activeApiId) || apiProfiles[0];
            const anyVisionKey = apiProfiles.some(isProfileVisionCapable);
            const needVision = visionEnabled && allImgUrls.length > 0 && (
                (active && isProfileVisionCapable(active)) || (autoFallbackApi && anyVisionKey)
            );

            if (needVision) {
                const fetched = await Promise.all(allImgUrls.slice(0, 5).map(fetchImageAsBase64));
                imagesPayload = fetched.filter(Boolean);
            }

            const prompt = buildCompactPrompt(domQ, domOpts, imagesPayload.length > 0);
            const isImageOnly = !domQ && imagesPayload.length > 0;
            const { reply } = await callAiWithMultiFallback(prompt, imagesPayload, false, isImageOnly);
            const parsed = parseAiReply(reply);

            aiCache.set(cacheKey, parsed);
            saveGlobalAiCache();
            saveSessionState();

            applyAiMatchToDom(parsed, domOpts, currentKey);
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

    async function explainCurrentQuestionAI() {
        const domQ = getDomQuestionText();
        const domOpts = getDomOptionButtons().map(getOptionInfo);
        if (!domQ && !domOpts.length) {
            showToast('Chưa thấy câu hỏi trên màn hình', 'error');
            return;
        }

        const cacheKey = `exp::${normalizeText(domQ)}::${domOpts.map(o => o.norm).join('|')}`;
        if (aiExplainCache.has(cacheKey)) {
            showToast(aiExplainCache.get(cacheKey), 'info');
            return;
        }

        setAiIndicatorColor('#f59e0b');
        try {
            const prompt = buildCompactPrompt(domQ, domOpts, false);
            const { reply } = await callAiWithMultiFallback(prompt, [], true, false);
            aiExplainCache.set(cacheKey, reply);
            setAiIndicatorColor(uiAccentColor);
            const box = shadow && shadow.querySelector('#ai-explain-box');
            if (box) {
                box.textContent = reply;
                box.style.display = 'block';
            }
            showToast(reply.slice(0, 120), 'info');
        } catch (err) {
            setAiIndicatorColor('#ef4444');
            showToast(`Giải thích lỗi: ${err.message}`, 'error');
        }
    }

    function applyAiMatchToDom(parsed, domOpts, currentKey = '') {
        clearInjectedAnswers();
        const ghostTexts = [];

        if (!domOpts.length) {
            if (parsed.answers.length) {
                injectBlankAnswerHint(parsed.answers);
                updateGhostBar(parsed.answers.join(' | '));
            }
            return;
        }

        const clickedEls = [];
        for (const ans of parsed.answers) {
            const normAns = normalizeText(ans);
            if (!normAns) continue;
            const found = domOpts.find(o => o.norm === normAns || (normAns.length >= 3 && (o.norm.includes(normAns) || normAns.includes(o.norm))));
            if (found && !clickedEls.includes(found.el)) {
                markOptionCorrect(found.el);
                clickedEls.push(found.el);
                ghostTexts.push(found.text || ans);
            }
        }

        if (!clickedEls.length && parsed.indices.length) {
            for (const idx1 of parsed.indices) {
                const target = domOpts[idx1 - 1];
                if (target && !clickedEls.includes(target.el)) {
                    markOptionCorrect(target.el);
                    clickedEls.push(target.el);
                    ghostTexts.push(target.text || `Đáp án #${idx1}`);
                }
            }
        }

        if (!clickedEls.length && parsed.answers.length) {
            injectBlankAnswerHint(parsed.answers);
            updateGhostBar(parsed.answers.join(' | '));
        } else {
            updateGhostBar(ghostTexts.join(' | '));
            if (clickedEls.length && currentKey) {
                scheduleAutoClick(clickedEls, currentKey);
            }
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
                const ok = highlightCorrectAnswers(matched, currentKey);
                if (ok) lastSolvedKey = currentKey;
            }
            return;
        }

        if (aiEnabled && currentKey !== lastSolvedKey) {
            lastSolvedKey = currentKey;
            highlightCorrectAnswersAI(false);
        }
    }

    function setupDomObserver() {
        const target = document.body || document.documentElement;
        if (!target) return;

        const observer = new MutationObserver((mutations) => {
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

    // ================= EXPORT & BACKUP =================
    function downloadFile(filename, content, mime = 'text/plain;charset=utf-8') {
        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            a.remove();
            URL.revokeObjectURL(url);
        }, 300);
    }

    function exportQuestions(format) {
        const list = Array.from(questionsMap.values());
        if (!list.length) {
            showToast('Chưa có câu hỏi nào để xuất', 'error');
            return;
        }
        const stamp = new Date().toISOString().slice(0, 10);

        if (format === 'json') {
            downloadFile(`quiz-answers-${stamp}.json`, JSON.stringify(list, null, 2), 'application/json');
        } else if (format === 'csv') {
            const rows = [['Question', 'Correct Answers', 'Type']];
            list.forEach(q => {
                const esc = (s) => `"${String(s || '').replace(/"/g, '""')}"`;
                rows.push([esc(q.question), esc(q.correctTexts.join(' | ')), esc(q.type)]);
            });
            downloadFile(`quiz-answers-${stamp}.csv`, '\uFEFF' + rows.map(r => r.join(',')).join('\n'), 'text/csv;charset=utf-8');
        } else {
            const txt = list.map((q, i) => `${i + 1}. ${q.question}\n   ✓ ${q.correctTexts.join(' | ') || '(Chưa có đáp án gốc)'}`).join('\n\n');
            downloadFile(`quiz-answers-${stamp}.txt`, txt);
        }
        showToast(`Đã xuất ${list.length} câu (.${format.toUpperCase()})`, 'success');
    }

    function exportConfigBackup() {
        const cfg = {
            version: VERSION,
            apiProfiles,
            activeApiId,
            logoUrl,
            uiAccentColor,
            uiBgColor,
            answerColor,
            ansEnabled,
            aiEnabled,
            visionEnabled,
            autoFallbackApi,
            antiCheatEnabled,
            notificationsEnabled,
            ghostModeEnabled,
            autoClickEnabled,
            autoSubmitEnabled,
            autoClickMinMs,
            autoClickMaxMs
        };
        downloadFile('qk-helper-backup.json', JSON.stringify(cfg, null, 2), 'application/json');
        showToast('Đã tải xuống file sao lưu cấu hình', 'success');
    }

    function importConfigBackup(rawJson) {
        try {
            const cfg = JSON.parse(rawJson);
            if (!cfg || typeof cfg !== 'object') throw new Error('JSON không hợp lệ');
            if (Array.isArray(cfg.apiProfiles)) {
                apiProfiles = cfg.apiProfiles;
                activeApiId = cfg.activeApiId || apiProfiles[0]?.id || '';
                saveApiProfiles();
            }
            if (cfg.logoUrl) updateLogoEverywhere(cfg.logoUrl);
            if (cfg.uiAccentColor || cfg.uiBgColor) applyUiThemeColors(cfg.uiAccentColor || uiAccentColor, cfg.uiBgColor || uiBgColor);
            if (cfg.answerColor) applyAnswerColorTheme(cfg.answerColor);
            renderApiProfiles();
            showToast('Đã khôi phục cấu hình thành công', 'success');
        } catch (err) {
            showToast(`Import lỗi: ${err.message}`, 'error');
        }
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
        shadow.host.style.setProperty('--ui-accent', uiAccentColor);
        shadow.host.style.setProperty('--ui-bg-top', `rgba(${r}, ${g}, ${b}, 0.92)`);
        shadow.host.style.setProperty('--ui-bg-bottom', `rgba(${Math.max(0, r - 8)}, ${Math.max(0, g - 8)}, ${Math.max(0, b - 6)}, 0.96)`);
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
            return normalizeText(q.question + ' ' + q.correctTexts.join(' ')).includes(searchVal);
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
                noAns.textContent = 'Phòng ẩn đáp án gốc (dùng AI Answer)';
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
            container.innerHTML = `<div class="qk-empty">Chưa có API Key nào. Thêm key Groq / Cerebras / OpenRouter / Mistral / Gemini bên trên.</div>`;
            return;
        }

        container.innerHTML = '';
        apiProfiles.forEach(p => {
            const isActive = p.id === activeApiId;
            const row = document.createElement('div');
            row.className = `api-profile-row ${isActive ? 'active' : ''}`;

            const masked = p.key.length > 10 ? `${p.key.slice(0, 6)}...${p.key.slice(-4)}` : '••••••';
            const statusClass = p.status === 'ok' ? 'ok' : (p.status === 'cooldown' ? 'warn' : (p.status === 'error' ? 'err' : 'idle'));
            const visionTag = isProfileVisionCapable(p) ? '👁' : '';

            row.innerHTML = `
                <div class="api-meta" data-action="select">
                    <span class="api-dot ${statusClass}"></span>
                    <div style="min-width:0;">
                        <div class="api-name">${p.name} <span class="api-badge">${(PROVIDER_CONFIG[p.provider]?.label || p.provider).toUpperCase()} ${visionTag}</span></div>
                        <div class="api-key-mask">${masked} • ${p.model || ''}</div>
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
                if (activeApiId === p.id) activeApiId = apiProfiles[0]?.id || '';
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
        let moved = false;
        let startX = 0;
        let startY = 0;
        let origLeft = 0;
        let origTop = 0;

        handleEl.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button, input, select')) return;
            dragging = true;
            moved = false;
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
            if (Math.hypot(dx, dy) > 4) moved = true;
            const nextLeft = Math.max(8, Math.min(window.innerWidth - 56, origLeft + dx));
            const nextTop = Math.max(8, Math.min(window.innerHeight - 56, origTop + dy));
            mainEl.style.left = `${nextLeft}px`;
            mainEl.style.top = `${nextTop}px`;
        });

        window.addEventListener('pointerup', (e) => {
            if (!dragging) return;
            dragging = false;
            if (moved) {
                GM_setValue('uiPos', { left: mainEl.style.left, top: mainEl.style.top });
            } else if (e.pointerType === 'touch') {
                isExpandedTouch = !isExpandedTouch;
                mainEl.classList.toggle('expanded', isExpandedTouch);
            }
        });
    }

    function setUiVisibility(hidden) {
        isUiHidden = hidden;
        if (!shadow) return;
        const main = shadow.querySelector('.main');
        if (main) main.classList.toggle('qk-ui-hidden', isUiHidden);
    }

    function setupGlobalShowHideShortcuts() {
        // Mac: Option (Alt) | Windows & Linux: Ctrl (chỉ kích hoạt khi nhấn & nhả 1 phím đơn)
        const toggleKey = isMac ? 'Alt' : 'Control';
        let modifierDownAlone = false;

        window.addEventListener('keydown', (e) => {
            if (e.key === toggleKey && !e.repeat) {
                const otherMod = isMac ? (e.ctrlKey || e.metaKey || e.shiftKey) : (e.altKey || e.metaKey || e.shiftKey);
                modifierDownAlone = !otherMod;
            } else {
                modifierDownAlone = false;
            }

            // Alt+A (Option+A trên Mac): ép AI giải lại câu hiện tại
            if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'a') {
                modifierDownAlone = false;
                e.preventDefault();
                lastSolvedKey = '';
                highlightCorrectAnswersAI(true);
                showToast('Đang hỏi AI giải lại câu này...', 'info');
                return;
            }

            // Phím 1-4 chọn nhanh đáp án (không kích hoạt khi đang gõ chữ)
            const activeTag = document.activeElement?.tagName?.toLowerCase() || '';
            const isTyping = activeTag === 'input' || activeTag === 'textarea' || document.activeElement?.isContentEditable;
            if (!isTyping && !e.ctrlKey && !e.altKey && !e.metaKey && /^[1-4]$/.test(e.key)) {
                const idx = parseInt(e.key, 10) - 1;
                const opts = getDomOptionButtons();
                if (opts[idx]) {
                    opts[idx].click();
                }
            }
        }, true);

        window.addEventListener('keyup', (e) => {
            if (e.key === toggleKey && modifierDownAlone) {
                modifierDownAlone = false;
                setUiVisibility(!isUiHidden);
            }
        }, true);

        window.addEventListener('blur', () => {
            modifierDownAlone = false;
        });

        // Mobile: Chạm đồng thời 3 ngón tay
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
                if (Date.now() - threeFinger.startTime <= 500 && threeFinger.maxMove <= 25) {
                    setUiVisibility(!isUiHidden);
                }
                threeFinger = null;
            }
        }, { passive: true, capture: true });
    }

    function syncModelPresetOptions(provider) {
        if (!shadow) return;
        const presetSel = shadow.querySelector('#new-api-model-preset');
        const customInput = shadow.querySelector('#new-api-model-custom');
        const cfg = PROVIDER_CONFIG[provider] || PROVIDER_CONFIG.gemini;
        presetSel.innerHTML = cfg.models.map(m => `<option value="${m}">${m}</option>`).join('') + '<option value="__custom__">Tùy chỉnh...</option>';
        customInput.value = cfg.defaultModel;
        customInput.style.display = 'none';
    }

    function setupToggleControls() {
        if (!shadow) return;
        const main = shadow.querySelector('.main');

        const pinBtn = shadow.querySelector('#btn-pin');
        pinBtn.addEventListener('click', () => {
            isPinned = !isPinned;
            main.classList.toggle('pinned', isPinned);
            pinBtn.classList.toggle('active', isPinned);
        });

        shadow.querySelector('#btn-hide').addEventListener('click', () => {
            setUiVisibility(true);
            showToast(`Đã ẩn menu (nhấn ${isMac ? 'Option' : 'Ctrl'} hoặc chạm 3 ngón để mở)`, 'info');
        });

        shadow.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                currentTab = btn.dataset.tab;
                shadow.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
                shadow.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.dataset.panel === currentTab));
            });
        });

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

        const cbGhost = shadow.querySelector('#toggle-ghost');
        cbGhost.checked = ghostModeEnabled;
        cbGhost.addEventListener('change', () => {
            ghostModeEnabled = cbGhost.checked;
            GM_setValue('ghostModeEnabled', ghostModeEnabled);
            updateGhostBar(currentGhostAnswerText);
        });
        shadow.querySelector('#btn-ghost-close').addEventListener('click', () => {
            ghostModeEnabled = false;
            cbGhost.checked = false;
            GM_setValue('ghostModeEnabled', false);
            updateGhostBar('');
        });

        // Auto-click controls
        const cbAutoClick = shadow.querySelector('#toggle-autoclick');
        const cbAutoSubmit = shadow.querySelector('#toggle-autosubmit');
        const minInput = shadow.querySelector('#input-delay-min');
        const maxInput = shadow.querySelector('#input-delay-max');
        cbAutoClick.checked = autoClickEnabled;
        cbAutoSubmit.checked = autoSubmitEnabled;
        minInput.value = autoClickMinMs;
        maxInput.value = autoClickMaxMs;

        cbAutoClick.addEventListener('change', () => {
            autoClickEnabled = cbAutoClick.checked;
            GM_setValue('autoClickEnabled', autoClickEnabled);
            if (autoClickEnabled) {
                lastAutoClickedKey = '';
                startQuizSolver();
            }
        });
        cbAutoSubmit.addEventListener('change', () => {
            autoSubmitEnabled = cbAutoSubmit.checked;
            GM_setValue('autoSubmitEnabled', autoSubmitEnabled);
        });
        minInput.addEventListener('change', () => {
            autoClickMinMs = Math.max(300, Number(minInput.value) || 1500);
            GM_setValue('autoClickMinMs', autoClickMinMs);
        });
        maxInput.addEventListener('change', () => {
            autoClickMaxMs = Math.max(autoClickMinMs, Number(maxInput.value) || 3200);
            GM_setValue('autoClickMaxMs', autoClickMaxMs);
        });

        shadow.querySelector('#btn-solve-now').addEventListener('click', () => {
            lastSolvedKey = '';
            startQuizSolver();
            showToast('Đã quét câu hỏi hiện tại', 'info');
        });
        shadow.querySelector('#btn-explain-ai').addEventListener('click', explainCurrentQuestionAI);

        // Answers tab
        shadow.querySelector('#answers-search').addEventListener('input', renderAnswersMenu);
        shadow.querySelector('#btn-exp-json').addEventListener('click', () => exportQuestions('json'));
        shadow.querySelector('#btn-exp-txt').addEventListener('click', () => exportQuestions('txt'));
        shadow.querySelector('#btn-exp-csv').addEventListener('click', () => exportQuestions('csv'));

        // AI tab
        const providerSel = shadow.querySelector('#new-api-provider');
        const presetSel = shadow.querySelector('#new-api-model-preset');
        const customInput = shadow.querySelector('#new-api-model-custom');
        syncModelPresetOptions(providerSel.value);

        providerSel.addEventListener('change', () => syncModelPresetOptions(providerSel.value));
        presetSel.addEventListener('change', () => {
            if (presetSel.value === '__custom__') {
                customInput.style.display = 'block';
                customInput.focus();
            } else {
                customInput.style.display = 'none';
                customInput.value = presetSel.value;
            }
        });

        const cbVision = shadow.querySelector('#toggle-vision');
        cbVision.checked = visionEnabled;
        cbVision.addEventListener('change', () => {
            visionEnabled = cbVision.checked;
            GM_setValue('visionEnabled', visionEnabled);
        });

        const cbFallback = shadow.querySelector('#toggle-fallback');
        cbFallback.checked = autoFallbackApi;
        cbFallback.addEventListener('change', () => {
            autoFallbackApi = cbFallback.checked;
            GM_setValue('autoFallbackApi', autoFallbackApi);
        });

        shadow.querySelector('#btn-add-api').addEventListener('click', () => {
            const nameInput = shadow.querySelector('#new-api-name');
            const keyInput = shadow.querySelector('#new-api-key');
            const key = keyInput.value.trim();
            if (!key) {
                showToast('Vui lòng nhập API Key', 'error');
                return;
            }
            const provider = providerSel.value;
            const model = (presetSel.value === '__custom__' ? customInput.value.trim() : presetSel.value) || PROVIDER_CONFIG[provider].defaultModel;
            const name = nameInput.value.trim() || `${PROVIDER_CONFIG[provider].label} #${apiProfiles.length + 1}`;
            const profile = {
                id: 'api_' + Date.now(),
                name,
                provider,
                model,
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

        shadow.querySelector('#btn-backup-export').addEventListener('click', exportConfigBackup);
        const fileInput = shadow.querySelector('#input-backup-file');
        shadow.querySelector('#btn-backup-import').addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', () => {
            const f = fileInput.files && fileInput.files[0];
            if (!f) return;
            const reader = new FileReader();
            reader.onload = () => importConfigBackup(String(reader.result || ''));
            reader.readAsText(f);
            fileInput.value = '';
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
        const hideKeyLabel = isMac ? 'Option (⌥)' : 'Ctrl';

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
                .main.pinned,
                .main.expanded {
                    width: min(352px, calc(100vw - 24px));
                    height: min(478px, 82vh);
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
                .qk-logo-fallback { font-size: 12px; font-weight: 800; color: var(--ui-accent); }

                .title-wrap { flex: 1; min-width: 0; opacity: 0; transition: opacity 0.18s ease; }
                .main:hover .title-wrap, .main.pinned .title-wrap, .main.expanded .title-wrap { opacity: 1; }
                .title-text { font-size: 13px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .sub-text { font-size: 10px; color: rgba(255,255,255,0.58); }

                #main-ai-indicator {
                    width: 8px; height: 8px; border-radius: 50%;
                    background: var(--ui-accent); box-shadow: 0 0 8px var(--ui-accent);
                    opacity: 0; transition: opacity 0.18s ease; flex-shrink: 0;
                }
                .main:hover #main-ai-indicator, .main.pinned #main-ai-indicator, .main.expanded #main-ai-indicator { opacity: 1; }

                .hdr-actions { display: flex; align-items: center; gap: 4px; opacity: 0; transition: opacity 0.18s ease; }
                .main:hover .hdr-actions, .main.pinned .hdr-actions, .main.expanded .hdr-actions { opacity: 1; }

                .icon-btn {
                    width: 26px; height: 26px; border-radius: 8px;
                    border: 1px solid rgba(255,255,255,0.1); background: rgba(255,255,255,0.06);
                    color: #e2e8f0; cursor: pointer; font-size: 12px;
                    display: flex; align-items: center; justify-content: center;
                }
                .icon-btn:hover { background: rgba(255,255,255,0.14); }
                .icon-btn.active { background: var(--ui-accent); color: #0b0f1d; border-color: var(--ui-accent); }

                .body { flex: 1; display: flex; flex-direction: column; min-height: 0; opacity: 0; pointer-events: none; transition: opacity 0.18s ease; }
                .main:hover .body, .main.pinned .body, .main.expanded .body { opacity: 1; pointer-events: auto; }

                .tabs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; padding: 8px 10px; border-bottom: 1px solid rgba(255,255,255,0.07); }
                .tab-btn { padding: 6px 4px; border-radius: 9px; border: none; background: transparent; color: rgba(255,255,255,0.65); font-size: 11px; font-weight: 600; cursor: pointer; }
                .tab-btn.active { background: color-mix(in srgb, var(--ui-accent) 22%, transparent); color: var(--ui-accent); }

                .tab-panel { display: none; flex: 1; overflow-y: auto; padding: 10px 12px; gap: 9px; flex-direction: column; }
                .tab-panel.active { display: flex; }
                .tab-panel::-webkit-scrollbar { width: 5px; }
                .tab-panel::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.16); border-radius: 99px; }

                .card { background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 9px 10px; display: flex; flex-direction: column; gap: 8px; }
                .switch-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; }
                .switch-desc { font-size: 10.5px; color: rgba(255,255,255,0.52); }

                .switch { position: relative; width: 38px; height: 21px; flex-shrink: 0; }
                .switch input { opacity: 0; width: 0; height: 0; }
                .slider { position: absolute; inset: 0; border-radius: 99px; background: rgba(255,255,255,0.16); cursor: pointer; transition: 0.2s; }
                .slider::before { content: ""; position: absolute; width: 15px; height: 15px; left: 3px; top: 3px; border-radius: 50%; background: #fff; transition: 0.2s; }
                .switch input:checked + .slider { background: var(--ui-accent); }
                .switch input:checked + .slider::before { transform: translateX(17px); }

                .primary-btn { width: 100%; padding: 8px 10px; border-radius: 10px; border: none; background: var(--ui-accent); color: #0b0f1d; font-weight: 700; font-size: 12px; cursor: pointer; }
                .primary-btn:hover { filter: brightness(1.08); }
                .mini-btn { padding: 5px 8px; border-radius: 7px; border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.08); color: #e2e8f0; font-size: 11px; cursor: pointer; }
                .mini-btn:hover { background: rgba(255,255,255,0.16); }
                .mini-btn.danger { color: #fca5a5; border-color: rgba(239,68,68,0.35); }

                .qk-input, .qk-select { width: 100%; padding: 7px 9px; border-radius: 9px; border: 1px solid rgba(255,255,255,0.14); background: rgba(0,0,0,0.3); color: #f8fafc; font-size: 12px; outline: none; }
                .qk-input:focus, .qk-select:focus { border-color: var(--ui-accent); }

                .answer-item { background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 11px; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }
                .q-title { font-size: 12px; font-weight: 600; line-height: 1.35; }
                .pills-wrap { display: flex; flex-wrap: wrap; gap: 5px; }
                .ans-pill { border: 1px solid color-mix(in srgb, var(--ans-color) 55%, transparent); background: color-mix(in srgb, var(--ans-color) 16%, transparent); color: #f0fdf4; border-radius: 8px; padding: 4px 8px; font-size: 11.5px; cursor: pointer; text-align: left; }
                .ans-pill .text { opacity: 1; }
                .no-ans { font-size: 11px; color: rgba(255,255,255,0.5); }

                .api-profile-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 9px; border-radius: 10px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); }
                .api-profile-row.active { border-color: var(--ui-accent); background: color-mix(in srgb, var(--ui-accent) 12%, transparent); }
                .api-meta { display: flex; align-items: center; gap: 8px; cursor: pointer; flex: 1; min-width: 0; }
                .api-dot { width: 8px; height: 8px; border-radius: 50%; background: #94a3b8; flex-shrink: 0; }
                .api-dot.ok { background: #22c55e; }
                .api-dot.warn { background: #f59e0b; }
                .api-dot.err { background: #ef4444; }
                .api-name { font-size: 12px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .api-badge { font-size: 9px; padding: 1px 5px; border-radius: 5px; background: rgba(255,255,255,0.12); }
                .api-key-mask { font-size: 10px; color: rgba(255,255,255,0.52); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .api-actions { display: flex; gap: 4px; flex-shrink: 0; }

                .color-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; }
                .swatches { display: flex; align-items: center; gap: 5px; }
                .swatch { width: 18px; height: 18px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.35); cursor: pointer; padding: 0; }
                input[type="color"] { width: 24px; height: 22px; border: none; background: none; cursor: pointer; padding: 0; }

                .qk-empty { text-align: center; font-size: 11.5px; color: rgba(255,255,255,0.52); padding: 12px 8px; }

                #ai-explain-box { display: none; font-size: 11.5px; line-height: 1.4; background: rgba(255,255,255,0.06); border-left: 3px solid var(--ui-accent); padding: 7px 9px; border-radius: 8px; }

                #qk-ghost-bar {
                    position: fixed;
                    bottom: 16px;
                    left: 16px;
                    max-width: min(360px, calc(100vw - 32px));
                    display: none;
                    align-items: center;
                    gap: 8px;
                    padding: 7px 12px;
                    border-radius: 99px;
                    background: linear-gradient(145deg, var(--ui-bg-top), var(--ui-bg-bottom));
                    border: 1px solid color-mix(in srgb, var(--ans-color) 65%, transparent);
                    color: #f8fafc;
                    font-size: 12.5px;
                    font-weight: 600;
                    box-shadow: 0 8px 24px rgba(0,0,0,0.45);
                    backdrop-filter: blur(12px);
                    pointer-events: auto;
                    z-index: 2147483647;
                }
                #qk-ghost-bar.show { display: inline-flex; }
                #qk-ghost-text { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

                #qk-toast-container { position: fixed; bottom: 18px; right: 18px; display: flex; flex-direction: column; gap: 6px; pointer-events: none; z-index: 2147483647; }
                .qk-toast { background: rgba(15, 23, 42, 0.94); color: #f8fafc; border: 1px solid rgba(255,255,255,0.14); border-left: 3px solid var(--ui-accent); padding: 8px 12px; border-radius: 10px; font-size: 12px; opacity: 0; transform: translateY(8px); transition: all 0.22s ease; box-shadow: 0 8px 20px rgba(0,0,0,0.4); max-width: 300px; }
                .qk-toast.qk-toast-error { border-left-color: #ef4444; }
                .qk-toast.show { opacity: 1; transform: translateY(0); }

                details summary { cursor: pointer; font-size: 11.5px; font-weight: 600; color: var(--ui-accent); }
                .guide-list { font-size: 10.5px; color: rgba(255,255,255,0.72); line-height: 1.5; margin-top: 6px; }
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
                        <button type="button" class="tab-btn" data-tab="ai">AI (5 Free)</button>
                        <button type="button" class="tab-btn" data-tab="settings">Cài đặt</button>
                    </div>

                    <div class="tab-panel active" data-panel="main">
                        <div class="card">
                            <div class="switch-row">
                                <div><div>Show Đáp Án</div><div class="switch-desc">MCQ, Match, Reorder, Blank, Dropdown</div></div>
                                <label class="switch"><input type="checkbox" id="toggle-ans"><span class="slider"></span></label>
                            </div>
                            <div class="switch-row">
                                <div><div>AI Answer (Tiết kiệm token)</div><div class="switch-desc">Chỉ gọi khi phòng thi ẩn đáp án gốc</div></div>
                                <label class="switch"><input type="checkbox" id="toggle-ai"><span class="slider"></span></label>
                            </div>
                            <div class="switch-row">
                                <div><div>Anti-Cheat</div><div class="switch-desc">Giữ trạng thái focus / visible</div></div>
                                <label class="switch"><input type="checkbox" id="toggle-anticheat"><span class="slider"></span></label>
                            </div>
                            <div class="switch-row">
                                <div><div>Ghost Mini Bar</div><div class="switch-desc">Thanh đáp án siêu gọn ở góc dưới trái</div></div>
                                <label class="switch"><input type="checkbox" id="toggle-ghost"><span class="slider"></span></label>
                            </div>
                        </div>

                        <div class="card">
                            <div class="switch-row">
                                <div><div>Auto-Click (Delay ngẫu nhiên)</div><div class="switch-desc">Tự bấm đáp án giống người thật</div></div>
                                <label class="switch"><input type="checkbox" id="toggle-autoclick"><span class="slider"></span></label>
                            </div>
                            <div class="switch-row">
                                <span style="font-size:11px;color:rgba(255,255,255,0.7);">Trễ Min / Max (ms):</span>
                                <div style="display:flex;gap:4px;width:140px;">
                                    <input type="number" class="qk-input" id="input-delay-min" style="padding:4px 6px;font-size:11px;">
                                    <input type="number" class="qk-input" id="input-delay-max" style="padding:4px 6px;font-size:11px;">
                                </div>
                            </div>
                            <div class="switch-row">
                                <span style="font-size:11.5px;">Tự bấm Submit / Tiếp theo</span>
                                <label class="switch"><input type="checkbox" id="toggle-autosubmit"><span class="slider"></span></label>
                            </div>
                        </div>

                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                            <button type="button" class="primary-btn" id="btn-solve-now">Quét Ngay</button>
                            <button type="button" class="mini-btn" id="btn-explain-ai" style="font-weight:700;">AI Giải Thích</button>
                        </div>
                        <div id="ai-explain-box"></div>

                        <div class="card" style="font-size:10.5px;color:rgba(255,255,255,0.68);line-height:1.45;">
                            <div>• Ẩn/Hiện UI: Nhấn nhả <b>${hideKeyLabel}</b> (hoặc chạm <b>3 ngón</b> Mobile).</div>
                            <div>• Phím <b>1–4</b> chọn nhanh • <b>${isMac ? 'Option' : 'Alt'}+A</b> hỏi lại AI.</div>
                            <div>• Đã bắt được: <b id="captured-count">0 câu</b></div>
                        </div>
                    </div>

                    <div class="tab-panel" data-panel="answers">
                        <input type="text" class="qk-input" id="answers-search" placeholder="Tìm câu hỏi hoặc đáp án...">
                        <div style="display:flex;gap:6px;">
                            <button type="button" class="mini-btn" id="btn-exp-json" style="flex:1;">Xuất .JSON</button>
                            <button type="button" class="mini-btn" id="btn-exp-txt" style="flex:1;">Xuất .TXT</button>
                            <button type="button" class="mini-btn" id="btn-exp-csv" style="flex:1;">Xuất .CSV</button>
                        </div>
                        <div id="answers-list" style="display:flex;flex-direction:column;gap:8px;"></div>
                    </div>

                    <div class="tab-panel" data-panel="ai">
                        <div class="card">
                            <div style="display:flex;gap:6px;">
                                <input type="text" class="qk-input" id="new-api-name" placeholder="Tên gợi nhớ">
                                <select class="qk-select" id="new-api-provider" style="width:120px;">
                                    <option value="groq">Groq (Free)</option>
                                    <option value="cerebras">Cerebras (Free)</option>
                                    <option value="openrouter">OpenRouter (Free)</option>
                                    <option value="mistral">Mistral (Free)</option>
                                    <option value="gemini">Gemini (Free)</option>
                                    <option value="openai">OpenAI</option>
                                </select>
                            </div>
                            <select class="qk-select" id="new-api-model-preset"></select>
                            <input type="text" class="qk-input" id="new-api-model-custom" placeholder="Nhập tên model..." style="display:none;">
                            <input type="password" class="qk-input" id="new-api-key" placeholder="Dán API Key...">
                            <button type="button" class="primary-btn" id="btn-add-api">+ Lưu API Key</button>
                            <div class="switch-row">
                                <span style="font-size:11px;">Đọc ảnh Vision (chỉ gửi khi có ảnh)</span>
                                <label class="switch"><input type="checkbox" id="toggle-vision"><span class="slider"></span></label>
                            </div>
                            <div class="switch-row">
                                <span style="font-size:11px;">Tự động Fallback & Cooldown 429</span>
                                <label class="switch"><input type="checkbox" id="toggle-fallback"><span class="slider"></span></label>
                            </div>
                        </div>

                        <div class="card">
                            <details>
                                <summary>Link lấy nhanh 5 API Free</summary>
                                <div class="guide-list">
                                    • <b>Groq:</b> console.groq.com/keys<br>
                                    • <b>Cerebras:</b> cloud.cerebras.ai<br>
                                    • <b>OpenRouter:</b> openrouter.ai/settings/keys<br>
                                    • <b>Mistral:</b> console.mistral.ai/api-keys<br>
                                    • <b>Gemini:</b> aistudio.google.com/apikey
                                </div>
                            </details>
                        </div>

                        <div id="api-profiles-list" style="display:flex;flex-direction:column;gap:6px;"></div>
                    </div>

                    <div class="tab-panel" data-panel="settings">
                        <div class="card">
                            <div class="switch-row">
                                <div><div>Notifications</div><div class="switch-desc">Bật/tắt thông báo góc màn hình</div></div>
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

                        <div class="card">
                            <div style="font-size:12px;font-weight:600;">Sao lưu & Khôi phục cấu hình</div>
                            <div style="display:flex;gap:6px;">
                                <button type="button" class="mini-btn" id="btn-backup-export" style="flex:1;">Xuất Backup JSON</button>
                                <button type="button" class="mini-btn" id="btn-backup-import" style="flex:1;">Nhập Backup JSON</button>
                                <input type="file" id="input-backup-file" accept=".json" style="display:none;">
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div id="qk-ghost-bar">
                <span style="color:var(--ans-color);">✓</span>
                <span id="qk-ghost-text"></span>
                <button type="button" id="btn-ghost-close" style="background:none;border:none;color:#94a3b8;cursor:pointer;font-size:13px;padding:0 2px;">×</button>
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
    loadPersistedCaches();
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

    logInfo(`Initialized v${VERSION} (${isMac ? 'macOS Option mode' : 'Ctrl mode'})`);
})();
