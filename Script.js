// ==UserScript==
// @name         Wayground & Quizizz Helper - Project Edit by quangkhoi
// @namespace    https://github.com/quangkhoi/wayground-quizizz-helper
// @version      1.2.0
// @description  Classic & Liquid Glass UI, AI Dashboard, Study Notes - Project Edit by quangkhoi
// @author       quangkhoi
// @match        *://*.wayground.com/*
// @match        *://*.quizizz.com/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @connect      api.groq.com
// @connect      api.cerebras.ai
// @connect      openrouter.ai
// @connect      api.mistral.ai
// @connect      generativelanguage.googleapis.com
// @connect      api.openai.com
// ==/UserScript==

(function () {
    'use strict';

    if (document.getElementById('qk-helper-host')) return;

    const VERSION = '1.2.0';

    const DEFAULT_LOGO =
        'https://cdn11.dienmaycholon.vn/filewebdmclnew/public/userupload/files/Image%20FP_2024/hinh-anime-2.jpg';

    const PROVIDERS = {
        groq: {
            name: 'Groq',
            model: 'openai/gpt-oss-120b',
            base: 'https://api.groq.com/openai/v1',
            guide: 'https://console.groq.com/keys'
        },

        cerebras: {
            name: 'Cerebras',
            model: 'llama-3.3-70b',
            base: 'https://api.cerebras.ai/v1',
            guide: 'https://cloud.cerebras.ai/'
        },

        openrouter: {
            name: 'OpenRouter',
            model: 'openrouter/free',
            base: 'https://openrouter.ai/api/v1',
            guide: 'https://openrouter.ai/settings/keys'
        },

        mistral: {
            name: 'Mistral',
            model: 'mistral-small-latest',
            base: 'https://api.mistral.ai/v1',
            guide: 'https://console.mistral.ai/api-keys'
        },

        gemini: {
            name: 'Gemini',
            model: 'gemini-3.5-flash-lite',
            base: 'https://generativelanguage.googleapis.com/v1beta',
            guide: 'https://aistudio.google.com/apikey'
        },

        openai: {
            name: 'OpenAI',
            model: 'gpt-4o-mini',
            base: 'https://api.openai.com/v1',
            guide: 'https://platform.openai.com/api-keys'
        }
    };

    const DEFAULTS = {
        theme: 'classic',
        accent: '#ef4444',
        background: '#0f172a',
        highlight: '#22c55e',
        opacity: 72,
        blur: 24,
        reflection: true,
        animation: true,
        notifications: true,
        logo: DEFAULT_LOGO,
        position: { x: 18, y: 80 },
        pinned: false
    };

    function read(key, fallback) {
        try {
            return GM_getValue(key, fallback) ?? fallback;
        } catch {
            return fallback;
        }
    }

    function write(key, value) {
        GM_setValue(key, value);
    }

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function validColor(value) {
        return /^#[0-9a-f]{6}$/i.test(String(value));
    }

    function uniqueKeys(value) {
        return [...new Set(
            String(value || '')
                .split(/[,;\r\n]+/)
                .map(key => key.trim())
                .filter(Boolean)
        )];
    }

    function newProfile(provider = 'groq') {
        return {
            id: crypto.randomUUID(),
            name: '',
            provider,
            model: PROVIDERS[provider].model,
            keys: ''
        };
    }

    function validateSettings(input = {}) {
        const result = structuredClone(DEFAULTS);

        if (input.theme === 'glass') {
            result.theme = 'glass';
        }

        for (const key of ['accent', 'background', 'highlight']) {
            if (validColor(input[key])) {
                result[key] = input[key];
            }
        }

        for (const key of [
            'reflection',
            'animation',
            'notifications',
            'pinned'
        ]) {
            if (typeof input[key] === 'boolean') {
                result[key] = input[key];
            }
        }

        if (Number.isFinite(input.opacity)) {
            result.opacity = clamp(input.opacity, 25, 100);
        }

        if (Number.isFinite(input.blur)) {
            result.blur = clamp(input.blur, 0, 48);
        }

        if (
            typeof input.logo === 'string' &&
            /^https:\/\//i.test(input.logo)
        ) {
            result.logo = input.logo;
        }

        if (
            Number.isFinite(input.position?.x) &&
            Number.isFinite(input.position?.y)
        ) {
            result.position = {
                x: input.position.x,
                y: input.position.y
            };
        }

        return result;
    }

    const legacySettings = {
        accent: read('uiAccentColor', DEFAULTS.accent),
        background: read('uiBgColor', DEFAULTS.background),
        highlight: read('answerColor', DEFAULTS.highlight),
        logo: read('logoUrl', DEFAULT_LOGO),
        position: read('uiPos', DEFAULTS.position),
        notifications: read('notificationsEnabled', true)
    };

    let settings = validateSettings({
        ...legacySettings,
        ...read('qk_settings_v14', {})
    });

    let profiles = read('apiProfiles', []);

    if (!Array.isArray(profiles)) profiles = [];

    profiles = profiles.filter(profile =>
        profile &&
        Object.hasOwn(PROVIDERS, profile.provider) &&
        typeof profile.id === 'string'
    );

    if (!profiles.length) {
        profiles = [newProfile()];
    }

    let activeId = read('activeApiId', profiles[0].id);

    if (!profiles.some(p => p.id === activeId)) {
        activeId = profiles[0].id;
    }

    let history = read('qk_study_history', []);

    if (!Array.isArray(history)) history = [];

    history = history.filter(item =>
        item &&
        typeof item.question === 'string' &&
        typeof item.answer === 'string'
    ).slice(0, 100);

    const state = {
        expanded: false,
        hidden: false,
        dragging: false,
        busy: false,
        dirty: false,
        currentTab: 'main',
        models: {},
        revision: 0
    };

    function saveSettings() {
        write('qk_settings_v14', settings);
    }

    function saveProfiles() {
        write('apiProfiles', profiles);
        write('activeApiId', activeId);
    }

    function activeProfile() {
        return profiles.find(p => p.id === activeId) || profiles[0];
    }

    saveProfiles();

    // =====================================================
    // SHADOW DOM
    // =====================================================

    const host = document.createElement('div');

    host.id = 'qk-helper-host';

    host.style.cssText = `
        position:fixed;
        inset:0;
        z-index:2147483647;
        pointer-events:none;
    `;

    document.body.appendChild(host);

    const root = host.attachShadow({ mode: 'closed' });

    const $ = id => root.getElementById(id);

    const toggle = (id, text) => `
        <label class="toggle-row">
            <span>${text}</span>
            <span class="switch">
                <input type="checkbox" id="${id}">
                <span class="slider"></span>
            </span>
        </label>
    `;

    root.innerHTML = `
    <style>
        :host {
            --accent: #ef4444;
            --bg: #0f172a;
            --highlight: #22c55e;
            --opacity: .72;
            --blur: 24px;
            --muted: #a3afc3;
            --line: rgba(255,255,255,.1);
            --surface: rgba(255,255,255,.045);
            --mx: 50%;
            --my: 0%;

            font-family:
                -apple-system,
                BlinkMacSystemFont,
                "Segoe UI",
                system-ui,
                sans-serif;

            color: #f8fafc;
            font-size: 12px;
            line-height: 1.45;
            color-scheme: dark;
        }

        *, *::before, *::after {
            box-sizing: border-box;
            min-width: 0;
        }

        * {
            scrollbar-width: thin;
            scrollbar-color: var(--accent) transparent;
        }

        *::-webkit-scrollbar {
            width: 5px;
            height: 5px;
        }

        *::-webkit-scrollbar-thumb {
            background: var(--accent);
            border-radius: 50px;
        }

        *::-webkit-scrollbar-track,
        *::-webkit-scrollbar-corner {
            background: transparent;
        }

        *::-webkit-scrollbar-button {
            display: none;
        }

        [hidden] {
            display: none !important;
        }

        button, input, textarea, select {
            font: inherit;
            color: inherit;
        }

        button {
            cursor: pointer;
        }

        button:disabled {
            opacity: .5;
            cursor: not-allowed;
        }

        button:focus-visible,
        input:focus-visible,
        select:focus-visible,
        textarea:focus-visible {
            outline: 2px solid var(--accent);
            outline-offset: 2px;
        }

        #panel {
            position: fixed;
            width: 48px;
            height: 48px;
            display: flex;
            flex-direction: column;
            pointer-events: auto;
            overflow: hidden;
            border: 1px solid var(--accent);
            border-radius: 15px;

            background:
                linear-gradient(
                    145deg,
                    color-mix(in srgb, var(--bg) 95%, white),
                    var(--bg)
                );

            box-shadow:
                0 12px 40px rgba(0,0,0,.34),
                0 2px 8px rgba(0,0,0,.2);

            isolation: isolate;
        }

        #panel.expanded {
            width: min(366px, calc(100vw - 20px));
            height: auto;

            max-height:
                min(610px, calc(100vh - 20px));

            max-height:
                min(610px, calc(100dvh - 20px));

            border-radius: 21px;
        }

        #panel.glass {
            background:
                linear-gradient(
                    145deg,
                    rgba(255,255,255,.105),
                    rgba(255,255,255,.015)
                ),
                color-mix(
                    in srgb,
                    var(--bg) var(--glass-percent),
                    transparent
                );

            backdrop-filter:
                blur(var(--blur))
                saturate(165%);

            -webkit-backdrop-filter:
                blur(var(--blur))
                saturate(165%);

            border: 1px solid rgba(255,255,255,.25);

            box-shadow:
                inset 0 1px 0 rgba(255,255,255,.27),
                inset 0 -1px 0 rgba(255,255,255,.08),
                0 18px 55px rgba(0,0,0,.32),
                0 4px 12px rgba(0,0,0,.15);
        }

        #panel.glass.reflection::before {
            content: "";
            position: absolute;
            inset: 0;
            border-radius: inherit;
            pointer-events: none;

            background:
                radial-gradient(
                    240px circle at var(--mx) var(--my),
                    rgba(255,255,255,.115),
                    transparent 76%
                );

            z-index: -1;
        }

        #panel.glass .card {
            background:
                linear-gradient(
                    135deg,
                    rgba(255,255,255,.105),
                    rgba(255,255,255,.035)
                );

            border-color: rgba(255,255,255,.145);

            box-shadow:
                inset 0 1px 0 rgba(255,255,255,.08);
        }

        #panel.glass .btn:not(.primary),
        #panel.glass .icon {
            background: rgba(255,255,255,.1);

            box-shadow:
                inset 0 1px 0 rgba(255,255,255,.12),
                0 2px 5px rgba(0,0,0,.08);
        }

        #panel.glass .primary {
            background:
                linear-gradient(
                    145deg,
                    color-mix(in srgb, var(--accent) 75%, white),
                    var(--accent)
                );

            box-shadow:
                inset 0 1px 0 rgba(255,255,255,.28),
                0 4px 13px
                color-mix(in srgb, var(--accent) 25%, transparent);
        }

        #panel.motion .btn,
        #panel.motion .icon,
        #panel.motion .theme-item,
        #panel.motion .tab,
        #panel.motion .slider,
        #panel.motion .slider::before {
            transition:
                background .2s ease,
                transform .2s ease,
                border-color .2s ease,
                filter .2s ease;
        }

        #panel.motion .btn:hover,
        #panel.motion .icon:hover {
            transform: translateY(-1px);
            filter: brightness(1.12);
        }

        #panel.motion button:active {
            transform: scale(.96);
        }

        #panel.motion .page.active {
            animation: page-in .19s ease;
        }

        @keyframes page-in {
            from {
                opacity: 0;
                transform: translateY(4px);
            }

            to {
                opacity: 1;
                transform: translateY(0);
            }
        }

        @supports not (backdrop-filter: blur(1px)) {
            #panel.glass {
                background: var(--bg);
            }
        }

        @media (prefers-reduced-motion: reduce) {
            * {
                transition: none !important;
                animation: none !important;
            }
        }

        .header {
            display: flex;
            align-items: center;
            flex-shrink: 0;
            height: 46px;
            gap: 10px;
            cursor: grab;
            touch-action: none;
            user-select: none;
        }

        .header:active {
            cursor: grabbing;
        }

        .expanded .header {
            height: 62px;
            padding: 10px 12px;
            border-bottom: 1px solid var(--line);
        }

        .logo {
            display: grid;
            place-items: center;
            width: 46px;
            height: 46px;
            flex-shrink: 0;
            overflow: hidden;
            border-radius: 14px;
            background:
                color-mix(in srgb, var(--accent) 25%, transparent);
            font-size: 15px;
            font-weight: 800;
        }

        .expanded .logo {
            width: 39px;
            height: 39px;
            border-radius: 12px;
        }

        #logo {
            width: 100%;
            height: 100%;
            object-fit: cover;
            pointer-events: none;
            user-select: none;
            -webkit-user-drag: none;
        }

        .meta {
            flex: 1;
        }

        .title {
            font-size: 14px;
            font-weight: 750;
            letter-spacing: -.35px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .credit {
            color: var(--muted);
            font-size: 10px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        #panel:not(.expanded) .meta,
        #panel:not(.expanded) .head-tools,
        #panel:not(.expanded) .tabs,
        #panel:not(.expanded) .body {
            display: none;
        }

        .head-tools, .row {
            display: flex;
            align-items: center;
            gap: 7px;
        }

        .row > input,
        .row > select {
            flex: 1;
        }

        .icon {
            display: inline-grid;
            place-items: center;
            border: 1px solid var(--line);
            border-radius: 9px;
            width: 29px;
            height: 29px;
            flex: 0 0 29px;
            background: var(--surface);
            font-size: 14px;
        }

        .icon.selected {
            border-color: var(--accent);
            background:
                color-mix(in srgb, var(--accent) 24%, transparent);
        }

        .dot {
            height: 10px;
            width: 10px;
            border-radius: 50%;
            background: #94a3b8;
            flex-shrink: 0;
        }

        .dot[data-state="ok"] {
            background: #22c55e;
            box-shadow: 0 0 12px #22c55e;
        }

        .dot[data-state="working"] {
            background: #fbbf24;
            box-shadow: 0 0 10px #fbbf24;
        }

        .dot[data-state="error"] {
            background: #ef4444;
            box-shadow: 0 0 10px #ef4444;
        }

        .dot[data-state="warn"] {
            background: #fb923c;
            box-shadow: 0 0 10px #fb923c;
        }

        .tabs {
            display: grid;
            grid-template-columns: repeat(4,minmax(0,1fr));
            padding: 8px 10px;
            gap: 4px;
            flex-shrink: 0;
            border-bottom: 1px solid var(--line);
        }

        .tab {
            border: 0;
            background: transparent;
            border-radius: 10px;
            font-size: 11.5px;
            font-weight: 650;
            color: var(--muted);
            padding: 8px 2px;
        }

        .tab.active {
            color: white;
            background: var(--accent);
        }

        .glass .tab.active {
            background:
                color-mix(in srgb, var(--accent) 75%, transparent);

            box-shadow:
                inset 0 1px 0 rgba(255,255,255,.22);
        }

        .body {
            min-height: 0;
            overflow-y: auto;
            overflow-x: hidden;
            padding: 11px;
            overscroll-behavior: contain;
        }

        .page {
            display: none;
        }

        .page.active {
            display: flex;
            flex-direction: column;
            gap: 10px;
        }

        .card {
            display: flex;
            flex-direction: column;
            gap: 10px;
            padding: 12px;
            border-radius: 15px;
            border: 1px solid var(--line);
            background: var(--surface);
        }

        .section-title {
            color: var(--muted);
            font-weight: 750;
            font-size: 10.5px;
            text-transform: uppercase;
            letter-spacing: .8px;
        }

        .between {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }

        .grid2, .grid3 {
            display: grid;
            gap: 8px;
        }

        .grid2 {
            grid-template-columns: repeat(2,minmax(0,1fr));
        }

        .grid3 {
            grid-template-columns: repeat(3,minmax(0,1fr));
        }

        .field {
            display: flex;
            flex-direction: column;
            gap: 5px;
            font-size: 11.5px;
            color: #c5cfe0;
        }

        input:not([type="checkbox"]):not([type="range"]),
        textarea,
        select {
            display: block;
            width: 100%;
            min-height: 35px;
            border: 1px solid var(--line);
            background: rgba(0,0,0,.19);
            color: #f8fafc;
            padding: 8px 10px;
            border-radius: 10px;
            font-size: 12px;
        }

        input::placeholder,
        textarea::placeholder {
            color: #8492a9;
        }

        select {
            cursor: pointer;
            text-overflow: ellipsis;
        }

        select option {
            background: #151c2b;
            color: white;
        }

        textarea {
            resize: vertical;
            min-height: 85px;
            max-height: 220px;
            line-height: 1.5;
        }

        input[type="color"] {
            height: 34px;
            padding: 3px !important;
            cursor: pointer;
        }

        input[type="range"] {
            width: 100%;
            height: 16px;
            margin: 0;
            cursor: pointer;
            accent-color: var(--accent);
        }

        input[type="checkbox"] {
            accent-color: var(--accent);
        }

        .btn {
            display: inline-flex;
            justify-content: center;
            align-items: center;
            gap: 5px;
            padding: 9px 10px;
            min-height: 35px;
            border-radius: 10px;
            border: 1px solid var(--line);
            background: rgba(255,255,255,.065);
            font-weight: 650;
            font-size: 11.5px;
        }

        .primary {
            background: var(--accent);
            border-color: transparent;
            color: #fff;
        }

        .danger {
            color: #fca5a5;
        }

        .muted {
            color: var(--muted);
            font-size: 10.5px;
        }

        .link {
            text-decoration: none;
            color: var(--accent);
            font-size: 11px;
            font-weight: 650;
        }

        .toggle-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            min-height: 25px;
            font-size: 12px;
            cursor: pointer;
        }

        .switch {
            width: 36px;
            height: 21px;
            position: relative;
            flex-shrink: 0;
        }

        .switch input {
            position: absolute;
            opacity: 0;
            inset: 0;
            margin: 0;
            width: 100%;
            height: 100%;
            cursor: pointer;
        }

        .slider {
            position: absolute;
            inset: 0;
            background: rgba(255,255,255,.15);
            pointer-events: none;
            border-radius: 20px;
        }

        .slider::before {
            content: "";
            position: absolute;
            width: 15px;
            height: 15px;
            left: 3px;
            top: 3px;
            background: #fff;
            border-radius: 50%;
            box-shadow: 0 2px 4px rgba(0,0,0,.25);
        }

        .switch input:checked + .slider {
            background: var(--accent);
        }

        .switch input:checked + .slider::before {
            transform: translateX(15px);
        }

        .switch input:focus-visible + .slider {
            outline: 2px solid white;
            outline-offset: 2px;
        }

        .theme-item {
            border: 1px solid var(--line);
            border-radius: 13px;
            background: rgba(255,255,255,.035);
            padding: 7px;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 7px;
            font-weight: 600;
        }

        .theme-item.active {
            border-color: var(--accent);
            background:
                color-mix(in srgb, var(--accent) 13%, transparent);
        }

        .preview {
            width: 100%;
            height: 62px;
            border-radius: 9px;
            padding: 9px;
            display: flex;
            flex-direction: column;
            gap: 6px;
            overflow: hidden;
        }

        .preview.classic {
            background: #111827;
        }

        .preview.liquid {
            background:
                radial-gradient(
                    circle at 25% 20%,
                    var(--accent),
                    transparent 65%
                ),
                linear-gradient(145deg,#364367,#111827);
        }

        .preview span {
            border-radius: 5px;
            display: block;
            height: 10px;
            background: rgba(255,255,255,.15);
        }

        .preview span:first-child {
            width: 50%;
            background: var(--accent);
        }

        .preview.liquid span {
            background: rgba(255,255,255,.27);
            border: 1px solid rgba(255,255,255,.22);
            box-shadow: inset 0 1px 0 rgba(255,255,255,.15);
        }

        #glass-settings {
            display: flex;
            flex-direction: column;
            gap: 12px;
        }

        .key-wrap {
            position: relative;
        }

        #keys {
            padding-right: 42px;
        }

        #show-keys {
            position: absolute;
            right: 4px;
            top: 3px;
            border: 0;
            background: transparent;
        }

        #status {
            font-size: 11px;
            padding: 9px 10px;
            border-radius: 10px;
            background: var(--surface);
            color: var(--muted);
            overflow-wrap: anywhere;
        }

        #status[data-state="ok"] {
            background: rgba(34,197,94,.11);
            color: #86efac;
        }

        #status[data-state="error"] {
            background: rgba(239,68,68,.12);
            color: #fca5a5;
        }

        #status[data-state="working"],
        #status[data-state="warn"] {
            color: #fcd34d;
            background: rgba(245,158,11,.1);
        }

        #study-result {
            white-space: pre-wrap;
            overflow-wrap: anywhere;
            line-height: 1.65;
            max-height: 210px;
            overflow-y: auto;
            border-left: 3px solid var(--highlight);
            padding: 10px;
            border-radius: 9px;
            background: rgba(0,0,0,.16);
        }

        .history-item {
            overflow-wrap: anywhere;
        }

        .history-answer {
            white-space: pre-wrap;
            line-height: 1.6;
            color: #d4deed;
            font-size: 11.5px;
        }

        #history-list {
            display: flex;
            flex-direction: column;
            gap: 8px;
        }

        details summary {
            cursor: pointer;
            color: var(--muted);
        }

        details[open] summary {
            margin-bottom: 9px;
        }

        .footer {
            position: sticky;
            bottom: -11px;
            padding: 8px 0 11px;
            background:
                linear-gradient(
                    transparent,
                    var(--bg) 28%
                );

            display: flex;
            flex-direction: column;
            gap: 8px;
        }

        .glass .footer {
            background: transparent;
            backdrop-filter: blur(18px);
            -webkit-backdrop-filter: blur(18px);
            border-radius: 11px;
        }

        #toast {
            position: fixed;
            right: 15px;
            top: 15px;
            max-width: min(320px,90vw);
            padding: 11px 15px;
            background: var(--bg);
            color: #fff;
            pointer-events: none;
            border: 1px solid var(--line);
            border-left: 3px solid var(--accent);
            border-radius: 12px;
            box-shadow: 0 8px 30px rgba(0,0,0,.3);
        }

        @media (max-width: 320px) {
            .grid2 {
                grid-template-columns: 1fr;
            }

            .tab {
                font-size: 10px;
            }
        }
    </style>

    <section id="panel">

        <header id="header" class="header">
            <div class="logo">
                <img id="logo" draggable="false"
                     referrerpolicy="no-referrer" alt="">
                <strong id="fallback" hidden>QK</strong>
            </div>

            <div class="meta">
                <div class="title">Wayground Helper</div>
                <div class="credit">
                    Project Edit by quangkhoi • v${VERSION}
                </div>
            </div>

            <div class="head-tools">
                <span class="dot" id="main-ai-indicator"></span>

                <button class="icon" id="pin"
                        title="Ghim giao diện">📌</button>

                <button class="icon" id="close"
                        title="Ẩn giao diện">✕</button>
            </div>
        </header>

        <nav class="tabs">
            <button class="tab active" data-tab="main">Chính</button>
            <button class="tab" data-tab="history">Lịch sử</button>
            <button class="tab" data-tab="ai">AI (5 Free)</button>
            <button class="tab" data-tab="settings">Cài đặt</button>
        </nav>

        <main class="body" id="body">

            <section class="page active" id="page-main">
                <div class="card">
                    <div class="section-title">Hỗ trợ ôn tập</div>

                    ${toggle('notifications', 'Thông báo')}

                    <label class="field">
                        Nội dung cần giải thích

                        <textarea id="question"
                            maxlength="12000"
                            placeholder="Nhập câu hỏi hoặc kiến thức cần ôn tập..."></textarea>
                    </label>

                    <div class="grid2">
                        <button class="btn primary" id="explain">
                            Giải thích AI
                        </button>

                        <button class="btn" id="clear-question">
                            Xóa nội dung
                        </button>
                    </div>

                    <div id="study-result" hidden></div>
                </div>

                <div class="card">
                    <div class="section-title">Thông tin</div>

                    <div class="between">
                        <span>AI hiện tại</span>
                        <strong id="current-provider"></strong>
                    </div>

                    <div class="between">
                        <span>Đã lưu</span>
                        <strong id="history-count"></strong>
                    </div>

                    <div class="between">
                        <span>Giao diện</span>
                        <strong id="current-theme"></strong>
                    </div>
                </div>
            </section>

            <section class="page" id="page-history">
                <input id="search" type="text"
                       placeholder="Tìm kiếm lịch sử...">

                <div id="history-list"></div>

                <div class="grid2">
                    <button class="btn" id="export-history">
                        Xuất JSON
                    </button>

                    <button class="btn danger" id="clear-history">
                        Xóa lịch sử
                    </button>
                </div>
            </section>

            <section class="page" id="page-ai">

                <div class="card">

                    <div class="between">
                        <span class="section-title">Hồ sơ AI</span>

                        <div class="row">
                            <span id="dirty" class="muted" hidden>
                                Chưa lưu
                            </span>

                            <button class="icon" id="add-profile"
                                    title="Thêm hồ sơ">＋</button>

                            <button class="icon danger" id="delete-profile"
                                    title="Xóa hồ sơ">🗑</button>
                        </div>
                    </div>

                    <select id="profiles" aria-label="Hồ sơ AI"></select>

                    <div class="grid2">
                        <label class="field">
                            Tên AI
                            <input id="profile-name" type="text"
                                   placeholder="Tự đặt tên..."
                                   maxlength="40">
                        </label>

                        <label class="field">
                            Nhà cung cấp
                            <select id="provider"></select>
                        </label>
                    </div>

                </div>

                <div class="card">

                    <div class="between">
                        <span class="section-title">Model AI</span>

                        <button class="icon" id="fetch-models"
                                title="Tải model">↻</button>
                    </div>

                    <select id="model" aria-label="Model"></select>

                    <input id="custom-model"
                           type="text"
                           placeholder="Nhập model tùy chỉnh..."
                           hidden>

                    <div class="between">
                        <span class="section-title">API Key</span>

                        <a id="key-guide" class="link"
                           target="_blank"
                           rel="noopener noreferrer">
                            Lấy Key ↗
                        </a>
                    </div>

                    <div class="key-wrap">
                        <input id="keys"
                               type="password"
                               autocomplete="new-password"
                               spellcheck="false"
                               placeholder="Nhập API Key...">

                        <button class="icon" id="show-keys"
                                title="Ẩn hoặc hiện API Key">👁</button>
                    </div>

                    <div class="between muted">
                        <span id="key-count">0 Key</span>
                        <span>Phân cách bằng dấu phẩy</span>
                    </div>

                    <details>
                        <summary>Cài đặt nâng cao</summary>

                        <label class="field">
                            Chọn Key sử dụng
                            <select id="key-index"></select>
                        </label>

                        <div class="muted" style="margin:8px 0">
                            Không tự động gửi Key sang nhà cung cấp khác.
                        </div>

                        <div class="grid2">
                            <button class="btn danger" id="clear-keys">
                                Xóa Key
                            </button>

                            <button class="btn" id="default-model">
                                Model mặc định
                            </button>
                        </div>
                    </details>
                </div>

                <div class="footer">
                    <div id="status" role="status">
                        Chưa kiểm tra kết nối
                    </div>

                    <div class="grid2">
                        <button class="btn primary" id="save-profile">
                            Lưu hồ sơ
                        </button>

                        <button class="btn" id="test-api">
                            Test API
                        </button>
                    </div>
                </div>
            </section>

            <section class="page" id="page-settings">

                <div class="card">

                    <div class="section-title">Phong cách giao diện</div>

                    <div class="grid2">

                        <button class="theme-item" id="classic-theme">
                            <span class="preview classic">
                                <span></span>
                                <span></span>
                                <span></span>
                            </span>

                            Classic
                        </button>

                        <button class="theme-item" id="glass-theme">
                            <span class="preview liquid">
                                <span></span>
                                <span></span>
                                <span></span>
                            </span>

                            Liquid Glass
                        </button>
                    </div>

                    <div id="glass-settings" hidden>
                        <label class="field">
                            <span class="between">
                                <span>Độ đậm nền kính</span>
                                <span id="opacity-value"></span>
                            </span>

                            <input id="opacity" type="range"
                                   min="25" max="100">
                        </label>

                        <label class="field">
                            <span class="between">
                                <span>Độ mờ kính</span>
                                <span id="blur-value"></span>
                            </span>

                            <input id="blur" type="range"
                                   min="0" max="48">
                        </label>

                        ${toggle('reflection', 'Phản chiếu ánh sáng')}
                    </div>

                    ${toggle('animation', 'Hiệu ứng chuyển động')}

                </div>

                <div class="card">
                    <div class="section-title">Màu sắc & Logo</div>

                    <div class="grid3">
                        <label class="field">
                            Chủ đạo
                            <input type="color" id="accent">
                        </label>

                        <label class="field">
                            Nền UI
                            <input type="color" id="background">
                        </label>

                        <label class="field">
                            Điểm nhấn
                            <input type="color" id="highlight">
                        </label>
                    </div>

                    <label class="field">
                        Logo URL

                        <span class="row">
                            <input id="logo-url" type="text"
                                   placeholder="https://...">

                            <button id="save-logo" class="btn">
                                Lưu
                            </button>
                        </span>
                    </label>

                    <button class="btn" id="reset-theme">
                        Khôi phục giao diện mặc định
                    </button>
                </div>

                <div class="card">
                    <div class="section-title">Dữ liệu</div>

                    <div class="grid2">
                        <button class="btn" id="backup">
                            Sao lưu
                        </button>

                        <button class="btn" id="restore">
                            Khôi phục
                        </button>
                    </div>

                    <input type="file" id="restore-file"
                           accept=".json" hidden>

                    <div class="muted">
                        Bản sao lưu giao diện không chứa API Key.
                    </div>
                </div>

                <div class="card">
                    <div class="section-title">Phím tắt</div>

                    <div class="between">
                        <span>macOS</span>
                        <strong>Option</strong>
                    </div>

                    <div class="between">
                        <span>Windows / Linux</span>
                        <strong>Ctrl</strong>
                    </div>

                    <div class="between">
                        <span>Điện thoại</span>
                        <strong>Chạm 3 ngón</strong>
                    </div>

                    <div class="muted">
                        Project Edit by quangkhoi • v${VERSION}
                    </div>
                </div>

            </section>
        </main>
    </section>

    <div id="toast" hidden></div>
    `;

    const panel = $('panel');

    // =====================================================
    // NOTIFICATIONS
    // =====================================================

    let toastTimer;

    function notify(message) {
        if (!settings.notifications) return;

        const toast = $('toast');

        toast.textContent = message;
        toast.hidden = false;

        clearTimeout(toastTimer);

        toastTimer = setTimeout(() => {
            toast.hidden = true;
        }, 2600);
    }

    function status(type, message) {
        $('status').dataset.state = type;
        $('status').textContent = message;

        $('main-ai-indicator').dataset.state = type;
        $('main-ai-indicator').title = message;
    }

    // =====================================================
    // LIQUID GLASS ENGINE
    // =====================================================

    function applyTheme() {
        const css = host.style;

        css.setProperty('--accent', settings.accent);
        css.setProperty('--bg', settings.background);
        css.setProperty('--highlight', settings.highlight);

        css.setProperty(
            '--glass-percent',
            `${settings.opacity}%`
        );

        css.setProperty('--blur', `${settings.blur}px`);

        const glass = settings.theme === 'glass';

        panel.classList.toggle('glass', glass);

        panel.classList.toggle(
            'reflection',
            glass && settings.reflection
        );

        panel.classList.toggle(
            'motion',
            settings.animation
        );

        $('classic-theme').classList.toggle(
            'active',
            !glass
        );

        $('glass-theme').classList.toggle(
            'active',
            glass
        );

        $('classic-theme').setAttribute(
            'aria-pressed',
            String(!glass)
        );

        $('glass-theme').setAttribute(
            'aria-pressed',
            String(glass)
        );

        $('glass-settings').hidden = !glass;

        $('opacity-value').textContent =
            `${settings.opacity}%`;

        $('blur-value').textContent =
            `${settings.blur}px`;

        $('current-theme').textContent =
            glass ? 'Liquid Glass' : 'Classic';

        $('pin').classList.toggle(
            'selected',
            settings.pinned
        );
    }

    function syncSettings() {
        for (const key of [
            'accent',
            'background',
            'highlight',
            'opacity',
            'blur'
        ]) {
            $(key).value = settings[key];
        }

        for (const key of [
            'reflection',
            'animation',
            'notifications'
        ]) {
            $(key).checked = settings[key];
        }

        $('logo-url').value = settings.logo;

        applyTheme();
    }

    function loadLogo() {
        const image = $('logo');
        const fallback = $('fallback');

        image.onload = () => {
            image.hidden = false;
            fallback.hidden = true;
        };

        image.onerror = () => {
            image.hidden = true;
            fallback.hidden = false;
        };

        image.src = settings.logo;
    }

    let reflectionFrame = 0;
    let pointerX = 0;
    let pointerY = 0;

    panel.addEventListener('pointermove', event => {
        if (
            settings.theme !== 'glass' ||
            !settings.reflection ||
            !settings.animation ||
            state.dragging ||
            event.pointerType !== 'mouse'
        ) return;

        pointerX = event.clientX;
        pointerY = event.clientY;

        if (reflectionFrame) return;

        reflectionFrame = requestAnimationFrame(() => {
            reflectionFrame = 0;

            const rect = panel.getBoundingClientRect();

            host.style.setProperty(
                '--mx',
                `${pointerX - rect.left}px`
            );

            host.style.setProperty(
                '--my',
                `${pointerY - rect.top}px`
            );
        });
    });

    panel.addEventListener('pointerleave', () => {
        host.style.setProperty('--mx', '50%');
        host.style.setProperty('--my', '0%');
    });

    for (const theme of ['classic', 'glass']) {
        $(`${theme}-theme`).onclick = () => {
            settings.theme = theme;

            applyTheme();
            saveSettings();

            notify(
                theme === 'glass'
                    ? 'Đã bật Liquid Glass.'
                    : 'Đã bật Classic.'
            );
        };
    }

    for (const key of [
        'accent',
        'background',
        'highlight',
        'opacity',
        'blur'
    ]) {
        $(key).addEventListener('input', event => {
            settings[key] = ['opacity', 'blur'].includes(key)
                ? Number(event.target.value)
                : event.target.value;

            applyTheme();
        });

        $(key).addEventListener('change', saveSettings);
    }

    for (const key of [
        'reflection',
        'animation',
        'notifications'
    ]) {
        $(key).addEventListener('change', event => {
            settings[key] = event.target.checked;

            applyTheme();
            saveSettings();

            if (
                key === 'notifications' &&
                !settings.notifications
            ) {
                $('toast').hidden = true;
            }
        });
    }

    $('save-logo').onclick = () => {
        const value = $('logo-url').value.trim();

        if (value && !/^https:\/\//i.test(value)) {
            notify('Logo cần sử dụng URL HTTPS.');
            return;
        }

        settings.logo = value || DEFAULT_LOGO;

        saveSettings();
        loadLogo();

        notify('Đã cập nhật logo.');
    };

    $('reset-theme').onclick = () => {
        settings = {
            ...structuredClone(DEFAULTS),
            notifications: settings.notifications,
            position: settings.position,
            pinned: settings.pinned
        };

        syncSettings();
        loadLogo();
        saveSettings();

        notify('Đã khôi phục giao diện.');
    };

    // =====================================================
    // DRAG, COLLAPSE & PIN
    // =====================================================

    function positionPanel() {
        const width = panel.offsetWidth || 48;
        const height = panel.offsetHeight || 48;

        const x = clamp(
            settings.position.x,
            6,
            Math.max(6, innerWidth - width - 6)
        );

        const y = clamp(
            settings.position.y,
            6,
            Math.max(6, innerHeight - height - 6)
        );

        panel.style.left = `${x}px`;
        panel.style.top = `${y}px`;
    }

    function hideKeys() {
        $('keys').type = 'password';
        $('show-keys').textContent = '👁';
    }

    function expand(value) {
        state.expanded = value;

        panel.classList.toggle('expanded', value);

        if (!value) hideKeys();

        positionPanel();
    }

    let collapseTimer;

    panel.addEventListener('pointerenter', event => {
        clearTimeout(collapseTimer);

        if (
            event.pointerType === 'mouse' &&
            !state.dragging
        ) {
            expand(true);
        }
    });

    panel.addEventListener('pointerleave', event => {
        if (event.pointerType !== 'mouse') return;

        clearTimeout(collapseTimer);

        collapseTimer = setTimeout(() => {
            if (
                !settings.pinned &&
                !state.dragging &&
                !root.activeElement?.matches(
                    'input,textarea,select'
                )
            ) {
                expand(false);
            }
        }, 220);
    });

    let drag = null;

    $('header').addEventListener('pointerdown', event => {
        if (
            event.target.closest('button') ||
            event.button !== 0
        ) return;

        const rect = panel.getBoundingClientRect();

        drag = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            left: rect.left,
            top: rect.top,
            moved: false
        };

        state.dragging = true;

        $('header').setPointerCapture(event.pointerId);
    });

    $('header').addEventListener('pointermove', event => {
        if (!drag || event.pointerId !== drag.id) return;

        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;

        if (Math.hypot(dx, dy) < 4 && !drag.moved) {
            return;
        }

        drag.moved = true;

        settings.position = {
            x: clamp(
                drag.left + dx,
                6,
                Math.max(6, innerWidth - panel.offsetWidth - 6)
            ),

            y: clamp(
                drag.top + dy,
                6,
                Math.max(6, innerHeight - panel.offsetHeight - 6)
            )
        };

        positionPanel();
    });

    function finishDrag(event) {
        if (!drag || event.pointerId !== drag.id) return;

        const wasMoved = drag.moved;

        drag = null;
        state.dragging = false;

        if (wasMoved) {
            saveSettings();
        } else if (
            event.pointerType === 'touch' &&
            event.type === 'pointerup'
        ) {
            expand(!state.expanded);
        }
    }

    $('header').addEventListener('pointerup', finishDrag);
    $('header').addEventListener('pointercancel', finishDrag);
    $('header').addEventListener('lostpointercapture', finishDrag);

    $('pin').onclick = () => {
        settings.pinned = !settings.pinned;

        applyTheme();
        saveSettings();

        if (settings.pinned) expand(true);
    };

    function toggleUI() {
        state.hidden = !state.hidden;

        panel.hidden = state.hidden;

        hideKeys();

        if (!state.hidden) {
            expand(settings.pinned);
            positionPanel();
        }
    }

    $('close').onclick = toggleUI;

    window.addEventListener('resize', positionPanel);

    new ResizeObserver(positionPanel).observe(panel);

    document.addEventListener('pointerdown', event => {
        if (
            event.pointerType === 'touch' &&
            !event.composedPath().includes(host) &&
            !settings.pinned &&
            !state.dragging
        ) {
            expand(false);
        }
    }, { passive: true });

    // =====================================================
    // TABS
    // =====================================================

    root.querySelectorAll('.tab').forEach(button => {
        button.addEventListener('click', () => {
            state.currentTab = button.dataset.tab;

            root.querySelectorAll('.tab').forEach(item => {
                item.classList.toggle('active', item === button);
            });

            root.querySelectorAll('.page').forEach(page => {
                page.classList.toggle(
                    'active',
                    page.id === `page-${state.currentTab}`
                );
            });

            $('body').scrollTop = 0;

            if (state.currentTab !== 'ai') hideKeys();

            if (state.currentTab === 'history') renderHistory();

            requestAnimationFrame(positionPanel);
        });
    });

    // =====================================================
    // AI API CLIENT
    // =====================================================

    function request(method, url, headers, body) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method,
                url,
                headers,
                anonymous: true,
                timeout: 30000,

                data: body === undefined
                    ? undefined
                    : JSON.stringify(body),

                onload(response) {
                    let data;

                    try {
                        data = JSON.parse(response.responseText);
                    } catch {
                        data = {};
                    }

                    if (
                        response.status < 200 ||
                        response.status >= 300
                    ) {
                        const error =
                            new Error(`HTTP ${response.status}`);

                        error.status = response.status;

                        reject(error);
                        return;
                    }

                    resolve(data);
                },

                ontimeout() {
                    reject(new Error('TIMEOUT'));
                },

                onerror() {
                    reject(new Error('NETWORK'));
                }
            });
        });
    }

    function errorMessage(error) {
        switch (error.status) {
            case 400:
                return 'Yêu cầu hoặc tham số model không hợp lệ.';

            case 401:
            case 403:
                return 'API Key không hợp lệ hoặc thiếu quyền.';

            case 404:
                return 'Không tìm thấy model hoặc endpoint.';

            case 429:
                return 'Đã đạt giới hạn API. Vui lòng thử lại sau.';

            case 500:
            case 502:
            case 503:
                return 'Máy chủ AI đang gặp sự cố.';
        }

        if (error.message === 'TIMEOUT') {
            return 'Kết nối quá thời gian.';
        }

        if (error.message === 'NO_KEY') {
            return 'Bạn chưa nhập API Key.';
        }

        if (error.message === 'NO_MODEL') {
            return 'Bạn chưa chọn model.';
        }

        if (error.message === 'EMPTY') {
            return 'Model không trả về nội dung.';
        }

        return 'Không thể kết nối. Hãy kiểm tra cấu hình.';
    }

    function getSelectedKey(profile) {
        const keys = uniqueKeys(profile.keys);

        return keys[Number(profile.keyIndex) || 0] || keys[0];
    }

    async function askAI(profile, text, test = false) {
        const provider = profile.provider;
        const cfg = PROVIDERS[provider];
        const key = getSelectedKey(profile);

        if (!key) throw new Error('NO_KEY');
        if (!profile.model) throw new Error('NO_MODEL');

        let result = '';

        if (provider === 'gemini') {
            const model = encodeURIComponent(profile.model);

            const response = await request(
                'POST',
                `${cfg.base}/models/${model}:generateContent`,
                {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': key
                },
                {
                    contents: [{
                        role: 'user',
                        parts: [{ text }]
                    }],

                    generationConfig: {
                        maxOutputTokens: test ? 256 : 1200
                    }
                }
            );

            result = (
                response.candidates?.[0]?.content?.parts || []
            )
                .filter(part => !part.thought)
                .map(part => part.text || '')
                .join('');

        } else {
            const payload = {
                model: profile.model,

                messages: [{
                    role: 'user',
                    content: text
                }]
            };

            if (
                /gpt-oss|^o[134](?:-|$)|gpt-5/i.test(
                    profile.model
                )
            ) {
                payload.max_completion_tokens =
                    test ? 512 : 1400;

                if (
                    provider === 'groq' &&
                    /gpt-oss/i.test(profile.model)
                ) {
                    payload.reasoning_effort = 'low';
                }

            } else {
                payload.max_tokens = test ? 32 : 700;
            }

            const response = await request(
                'POST',
                `${cfg.base}/chat/completions`,
                {
                    Authorization: `Bearer ${key}`,
                    'Content-Type': 'application/json'
                },
                payload
            );

            result =
                response.choices?.[0]?.message?.content || '';
        }

        result = String(result)
            .replace(/<think>[\s\S]*?<\/think>/gi, '')
            .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, '')
            .trim();

        if (!result) throw new Error('EMPTY');

        return result;
    }

    async function fetchModels(profile) {
        const cfg = PROVIDERS[profile.provider];
        const key = getSelectedKey(profile);

        const headers = {};

        if (profile.provider === 'gemini') {
            if (!key) throw new Error('NO_KEY');

            headers['x-goog-api-key'] = key;

        } else if (key) {
            headers.Authorization = `Bearer ${key}`;

        } else if (profile.provider !== 'openrouter') {
            throw new Error('NO_KEY');
        }

        const response = await request(
            'GET',
            `${cfg.base}/models`,
            headers
        );

        let models;

        if (profile.provider === 'gemini') {
            models = (response.models || [])
                .filter(model =>
                    model.supportedGenerationMethods?.includes(
                        'generateContent'
                    )
                )
                .map(model =>
                    String(model.name).replace(/^models\//, '')
                );

        } else {
            models = (response.data || [])
                .map(model => model.id)
                .filter(Boolean);
        }

        return [...new Set(models)].sort();
    }

    // =====================================================
    // AI DASHBOARD
    // =====================================================

    function addOption(select, value, label) {
        const option = document.createElement('option');

        option.value = value;
        option.textContent = label;

        select.appendChild(option);
    }

    Object.entries(PROVIDERS).forEach(([key, cfg]) => {
        addOption($('provider'), key, cfg.name);
    });

    function currentModel() {
        return $('model').value === '__custom__'
            ? $('custom-model').value.trim()
            : $('model').value;
    }

    function formProfile() {
        return {
            id: activeId,
            name: $('profile-name').value.trim(),
            provider: $('provider').value,
            model: currentModel(),
            keys: uniqueKeys($('keys').value).join('\n'),
            keyIndex: Number($('key-index').value) || 0
        };
    }

    function renderModels(provider, selected) {
        const select = $('model');

        select.replaceChildren();

        const models = [...new Set([
            PROVIDERS[provider].model,
            ...(state.models[provider] || []),
            selected
        ].filter(Boolean))];

        models.forEach(model => {
            addOption(select, model, model);
        });

        addOption(
            select,
            '__custom__',
            '＋ Model tùy chỉnh'
        );

        select.value =
            selected || PROVIDERS[provider].model;

        $('custom-model').hidden = true;
        $('custom-model').value = '';
    }

    function renderKeys(index = 0) {
        const keys = uniqueKeys($('keys').value);

        $('key-count').textContent =
            `${keys.length} API Key`;

        $('key-index').replaceChildren();

        if (!keys.length) {
            addOption($('key-index'), '0', 'Chưa có Key');
        }

        keys.forEach((_, i) => {
            addOption(
                $('key-index'),
                String(i),
                `API Key ${i + 1}`
            );
        });

        $('key-index').value = String(
            clamp(Number(index) || 0, 0, Math.max(0, keys.length - 1))
        );
    }

    function markDirty() {
        state.dirty = true;
        state.revision++;

        $('dirty').hidden = false;

        status('idle', 'Cấu hình đã thay đổi.');
    }

    function renderProfile() {
        const profile = activeProfile();

        $('profiles').replaceChildren();

        profiles.forEach((item, index) => {
            const provider = PROVIDERS[item.provider].name;

            addOption(
                $('profiles'),
                item.id,
                item.name
                    ? `${item.name} · ${provider}`
                    : `${provider} · Hồ sơ ${index + 1}`
            );
        });

        $('profiles').value = activeId;
        $('profile-name').value = profile.name || '';
        $('provider').value = profile.provider;

        $('keys').value =
            uniqueKeys(profile.keys).join(', ');

        $('key-guide').href =
            PROVIDERS[profile.provider].guide;

        $('delete-profile').disabled =
            profiles.length <= 1;

        $('current-provider').textContent =
            profile.name || PROVIDERS[profile.provider].name;

        renderModels(profile.provider, profile.model);
        renderKeys(profile.keyIndex);

        hideKeys();

        state.dirty = false;
        state.revision++;

        $('dirty').hidden = true;

        status('idle', 'Chưa kiểm tra kết nối.');
    }

    function discardChanges() {
        return !state.dirty ||
            confirm('Bỏ các thay đổi chưa lưu?');
    }

    $('profiles').onchange = () => {
        if (!discardChanges()) {
            $('profiles').value = activeId;
            return;
        }

        activeId = $('profiles').value;

        saveProfiles();
        renderProfile();
    };

    $('provider').onchange = () => {
        const provider = $('provider').value;

        $('keys').value = '';

        $('key-guide').href =
            PROVIDERS[provider].guide;

        renderModels(provider, PROVIDERS[provider].model);
        renderKeys();

        hideKeys();
        markDirty();
    };

    $('model').onchange = () => {
        const custom =
            $('model').value === '__custom__';

        $('custom-model').hidden = !custom;

        if (custom) $('custom-model').focus();

        markDirty();
    };

    $('profile-name').oninput = markDirty;
    $('custom-model').oninput = markDirty;
    $('key-index').onchange = markDirty;

    $('keys').oninput = () => {
        renderKeys($('key-index').value);
        markDirty();
    };

    $('keys').addEventListener('paste', event => {
        const input = event.currentTarget;
        const value = event.clipboardData?.getData('text');

        if (!value || !/[\r\n]/.test(value)) return;

        event.preventDefault();

        input.setRangeText(
            uniqueKeys(value).join(', '),
            input.selectionStart,
            input.selectionEnd,
            'end'
        );

        input.dispatchEvent(new Event('input'));
    });

    $('show-keys').onclick = () => {
        const visible = $('keys').type === 'text';

        $('keys').type = visible ? 'password' : 'text';

        $('show-keys').textContent =
            visible ? '👁' : '◉';
    };

    $('add-profile').onclick = () => {
        if (!discardChanges()) return;

        const profile = newProfile();

        profiles.push(profile);
        activeId = profile.id;

        saveProfiles();
        renderProfile();

        $('profile-name').focus();
    };

    $('delete-profile').onclick = () => {
        if (profiles.length <= 1) return;

        if (!confirm('Xóa hồ sơ AI và các Key của hồ sơ này?')) {
            return;
        }

        profiles = profiles.filter(p => p.id !== activeId);

        activeId = profiles[0].id;

        saveProfiles();
        renderProfile();

        notify('Đã xóa hồ sơ.');
    };

    $('save-profile').onclick = () => {
        const profile = formProfile();

        if (!profile.model) {
            status('warn', 'Bạn chưa nhập model.');
            return;
        }

        Object.assign(activeProfile(), profile);

        saveProfiles();
        renderProfile();

        notify('Đã lưu hồ sơ AI.');
    };

    $('clear-keys').onclick = () => {
        if (!confirm('Xóa các Key trong biểu mẫu?')) return;

        $('keys').value = '';

        renderKeys();
        hideKeys();
        markDirty();
    };

    $('default-model').onclick = () => {
        const provider = $('provider').value;

        renderModels(provider, PROVIDERS[provider].model);

        markDirty();
    };

    function setBusy(value) {
        state.busy = value;

        for (const id of [
            'test-api',
            'fetch-models',
            'explain'
        ]) {
            $(id).disabled = value;
        }
    }

    $('fetch-models').onclick = async () => {
        if (state.busy) return;

        const profile = formProfile();
        const revision = state.revision;

        setBusy(true);

        status('working', 'Đang tải danh sách model...');

        try {
            const models = await fetchModels(profile);

            if (revision !== state.revision) return;

            state.models[profile.provider] = models;

            renderModels(profile.provider, profile.model);

            status(
                'idle',
                `Đã tải ${models.length} model.`
            );

        } catch (error) {
            if (revision === state.revision) {
                status('error', errorMessage(error));
            }
        } finally {
            setBusy(false);
        }
    };

    $('test-api').onclick = async () => {
        if (state.busy) return;

        const profile = formProfile();

        const revision = state.revision;

        setBusy(true);
        hideKeys();

        $('test-api').textContent = 'Đang test...';

        status('working', 'Đang kiểm tra kết nối...');

        const start = performance.now();

        try {
            await askAI(
                profile,
                'Reply with only the word OK.',
                true
            );

            if (state.revision !== revision) return;

            const ms = Math.round(performance.now() - start);

            status(
                'ok',
                `● ${PROVIDERS[profile.provider].name} · ${ms} ms`
            );

            notify('Test API thành công.');

        } catch (error) {
            if (state.revision === revision) {
                status(
                    error.status === 429 ? 'warn' : 'error',
                    errorMessage(error)
                );
            }
        } finally {
            $('test-api').textContent = 'Test API';

            setBusy(false);
        }
    };

    // =====================================================
    // STUDY HISTORY
    // =====================================================

    function updateHistoryCount() {
        $('history-count').textContent =
            `${history.length} mục`;
    }

    function renderHistory() {
        const container = $('history-list');

        const search = $('search').value
            .trim()
            .toLowerCase();

        container.replaceChildren();

        const entries = history.filter(item =>
            !search ||
            item.question.toLowerCase().includes(search) ||
            item.answer.toLowerCase().includes(search)
        );

        if (!entries.length) {
            const empty = document.createElement('div');

            empty.className = 'card muted';
            empty.textContent = 'Chưa có nội dung phù hợp.';

            container.appendChild(empty);
        }

        entries.forEach(item => {
            const card = document.createElement('div');

            card.className = 'card history-item';

            const title = document.createElement('strong');
            title.textContent = item.question;

            const answer = document.createElement('div');

            answer.className = 'history-answer';
            answer.textContent = item.answer;

            const copy = document.createElement('button');

            copy.className = 'btn';
            copy.textContent = 'Sao chép giải thích';

            copy.onclick = async () => {
                try {
                    await navigator.clipboard.writeText(item.answer);
                    notify('Đã sao chép.');
                } catch {
                    notify('Trình duyệt không cho phép sao chép.');
                }
            };

            card.append(title, answer, copy);

            container.appendChild(card);
        });

        updateHistoryCount();
    }

    let studyRevision = 0;

    $('question').addEventListener('input', () => {
        studyRevision++;

        $('study-result').hidden = true;
        $('study-result').textContent = '';
    });

    $('clear-question').onclick = () => {
        studyRevision++;

        $('question').value = '';
        $('study-result').textContent = '';
        $('study-result').hidden = true;
    };

    $('explain').onclick = async () => {
        if (state.busy) return;

        const question = $('question').value.trim();

        if (!question) {
            notify('Hãy nhập nội dung cần giải thích.');
            return;
        }

        const result = $('study-result');

        const cached = history.find(item =>
            item.question === question
        );

        result.hidden = false;

        if (cached) {
            result.textContent = cached.answer;
            notify('Đã sử dụng nội dung đã lưu.');
            return;
        }

        const revision = studyRevision;

        const profile = { ...activeProfile() };

        setBusy(true);

        result.textContent = 'Đang tạo giải thích...';

        status('working', 'AI đang xử lý...');

        try {
            const explanation = await askAI(
                profile,
                `Bạn là gia sư hỗ trợ ôn tập.
Hãy giải thích bằng tiếng Việt dễ hiểu.
Tập trung vào kiến thức, phương pháp và ví dụ.
Không chỉ đưa ra đáp án ngắn.
Nội dung người dùng cần học:

${question}`
            );

            if (revision === studyRevision) {
                result.textContent = explanation;
            }

            history.unshift({
                question,
                answer: explanation,
                createdAt: Date.now()
            });

            history = history.slice(0, 100);

            write('qk_study_history', history);

            updateHistoryCount();

            status('ok', 'Đã tạo giải thích.');

        } catch (error) {
            if (revision === studyRevision) {
                result.textContent = errorMessage(error);
            }

            status('error', errorMessage(error));

        } finally {
            setBusy(false);
        }
    };

    $('search').oninput = renderHistory;

    $('clear-history').onclick = () => {
        if (!confirm('Xóa toàn bộ lịch sử ôn tập?')) return;

        history = [];

        write('qk_study_history', history);

        renderHistory();

        notify('Đã xóa lịch sử.');
    };

    // =====================================================
    // BACKUP & RESTORE
    // =====================================================

    function downloadJSON(filename, data) {
        const blob = new Blob(
            [JSON.stringify(data, null, 2)],
            { type: 'application/json;charset=utf-8' }
        );

        const url = URL.createObjectURL(blob);

        const anchor = document.createElement('a');

        anchor.href = url;
        anchor.download = filename;

        anchor.click();

        setTimeout(() => URL.revokeObjectURL(url), 1500);
    }

    $('backup').onclick = () => {
        downloadJSON(
            'quangkhoi-glass-settings.json',
            {
                version: VERSION,
                settings
            }
        );

        notify('Đã sao lưu giao diện, không kèm Key.');
    };

    $('export-history').onclick = () => {
        downloadJSON(
            'quangkhoi-study-history.json',
            history
        );
    };

    $('restore').onclick = () => {
        $('restore-file').click();
    };

    $('restore-file').onchange = async event => {
        const file = event.target.files?.[0];

        if (!file) return;

        try {
            if (file.size > 1024 * 1024) {
                throw new Error('SIZE');
            }

            const data = JSON.parse(await file.text());

            if (
                !data.settings ||
                typeof data.settings !== 'object' ||
                Array.isArray(data.settings)
            ) {
                throw new Error('INVALID');
            }

            settings = validateSettings(data.settings);

            saveSettings();
            syncSettings();
            loadLogo();
            positionPanel();

            notify('Đã khôi phục giao diện.');

        } catch {
            notify('Tệp cấu hình không hợp lệ.');
        }

        event.target.value = '';
    };

    // =====================================================
    // KEYBOARD SHORTCUTS
    // =====================================================

    const modKey = /Mac/i.test(navigator.platform)
        ? 'Alt'
        : 'Control';

    let modifierOnly = false;

    window.addEventListener('keydown', event => {
        if (event.repeat) return;

        if (
            event.key === modKey &&
            !event.shiftKey &&
            !event.metaKey &&
            (modKey === 'Alt'
                ? !event.ctrlKey
                : !event.altKey)
        ) {
            modifierOnly = true;
        } else {
            modifierOnly = false;
        }
    }, true);

    window.addEventListener('keyup', event => {
        if (event.key === modKey && modifierOnly) {
            toggleUI();
        }

        modifierOnly = false;
    }, true);

    window.addEventListener('blur', () => {
        modifierOnly = false;
        hideKeys();
    });
  
    let gesture = null;

    window.addEventListener('touchstart', event => {
        if (event.touches.length > 3) {
            gesture = null;
            return;
        }

        if (event.touches.length === 3) {
            gesture = {
                time: performance.now(),
                points: new Map(
                    Array.from(event.touches).map(touch => [
                        touch.identifier,
                        [touch.clientX, touch.clientY]
                    ])
                )
            };
        }
    }, { passive: true });

    function checkGesture(event) {
        if (!gesture) return;

        for (const touch of event.changedTouches) {
            const point = gesture.points.get(touch.identifier);

            if (
                !point ||
                Math.hypot(
                    touch.clientX - point[0],
                    touch.clientY - point[1]
                ) > 25
            ) {
                gesture = null;
                return;
            }
        }
    }

    window.addEventListener(
        'touchmove',
        checkGesture,
        { passive: true }
    );

    window.addEventListener('touchend', event => {
        checkGesture(event);

        if (!gesture || event.touches.length) return;

        if (performance.now() - gesture.time <= 500) {
            toggleUI();
        }

        gesture = null;
    }, { passive: true });

    window.addEventListener('touchcancel', () => {
        gesture = null;
    }, { passive: true });
  
    syncSettings();
    loadLogo();
    renderProfile();
    renderHistory();

    expand(settings.pinned);

    positionPanel();

    console.info(
        `[Project Edit by quangkhoi] v${VERSION} initialized`
    );

})();
