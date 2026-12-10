/* Shared sorting, filtering and modal behavior for tournament tables. */
(() => {
'use strict';

const CHESS_COM_URL = 'https://www.chess.com';
const CHESS_COM_API = 'https://api.chess.com/pub';
const GIST_BASE = 'https://gist.githubusercontent.com/M-DinhHoangViet/9c53a11fca709a656076bf6de7c118b0/raw';
const DEFAULT_AVATAR = 'https://www.chess.com/bundles/web/images/user-image.007dad08.svg';
const TOP_PLAYERS = 6;
const LICHESS_URL = 'https://lichess.org';
const LICHESS_API = 'https://lichess.org/api';
const LICHESS_RATE_LIMIT_DELAY_MS = 60 * 1000;
const LICHESS_USERS_BATCH = 300;
const MAX_CONCURRENT_REQUESTS = 10;

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;
const TTL = Object.freeze({
    PLAYER: 7 * DAY_MS,
    TOURNAMENT: DAY_MS,
    FINISHED_TOURNAMENT: 30 * DAY_MS,
    LIVE_TOURNAMENT: 5 * 60 * 1000,
    LICHESS_PROFILE: DAY_MS,
    AGGREGATE: 12 * HOUR_MS
});

const VARIANTS = Object.freeze({
    chess: { name: 'Cờ tiêu chuẩn', url: '/terms/chess', icon: '/bundles/web/images/icons/smileys/2x/board.png' },
    standard: { name: 'Cờ tiêu chuẩn', url: '/terms/chess', icon: '/bundles/web/images/icons/smileys/2x/board.png' },
    chess960: { name: 'Chess960', url: '/terms/chess960', icon: '/bundles/web/images/variants/live_960_orange.svg' },
    kingofthehill: { name: 'KOTH', url: '/terms/king-of-the-hill', icon: '/bundles/web/images/variants/koth.svg' },
    crazyhouse: { name: 'Crazyhouse', url: '/terms/crazyhouse-chess', icon: '/bundles/web/images/variants/crazyhouse.svg' },
    bughouse: { name: 'Bughouse', url: '/terms/bughouse-chess', icon: '/bundles/web/images/variants/bughouse.svg' },
    threecheck: { name: '3 Chiếu', url: '/terms/3-check-chess', icon: '/bundles/web/images/variants/3check.svg' },
    antichess: { name: 'Antichess', url: 'https://lichess.org/variant/antichess', icon: '/bundles/web/images/icons/smileys/2x/themes.png' },
    atomic: { name: 'Atomic', url: 'https://lichess.org/variant/atomic', icon: '/bundles/web/images/icons/smileys/2x/themes.png' },
    horde: { name: 'Horde', url: 'https://lichess.org/variant/horde', icon: '/bundles/web/images/icons/smileys/2x/themes.png' },
    racingkings: { name: 'Racing Kings', url: 'https://lichess.org/variant/racingKings', icon: '/bundles/web/images/icons/smileys/2x/themes.png' },
    custom: { name: 'Custom', url: '/terms/chess-variants', icon: '/bundles/web/images/icons/smileys/2x/themes.png' }
});

const LICHESS_VARIANTS = Object.freeze({
    standard: 'standard',
    chess960: 'chess960',
    crazyhouse: 'crazyhouse',
    antichess: 'antichess',
    atomic: 'atomic',
    horde: 'horde',
    kingOfTheHill: 'kingofthehill',
    racingKings: 'racingkings',
    threeCheck: 'threecheck',
    fromPosition: 'custom'
});

const TIME_ICONS = Object.freeze({
    lightning: { name: 'Bullet', path: '/bundles/web/images/icons/smileys/2x/bullet.png' },
    bullet: { name: 'Bullet', path: '/bundles/web/images/icons/smileys/2x/bullet.png' },
    blitz: { name: 'Blitz', path: '/bundles/web/images/icons/smileys/2x/blitz.png' },
    rapid: { name: 'Rapid', path: '/bundles/web/images/icons/smileys/2x/live.png' },
    standard: { name: 'Rapid', path: '/bundles/web/images/icons/smileys/2x/live.png' }
});

const ACCOUNT_BADGES = Object.freeze({
    'closed:abuse': { tone: 'closed', icon: 'bx bx-dislike', text: 'Bị khóa: Vi phạm nguyên tắc cộng đồng' },
    'closed:fair_play_violations': { tone: 'closed', icon: 'bx bx-block', text: 'Bị khóa: vi phạm quy tắc Fair Play' },
    closed: { tone: 'inactive', icon: 'bx bx-no-signal', text: 'Tự khóa tài khoản' }
});

const RANK_BADGES = Object.freeze({
    1: '🥇 Hạng 1',
    2: '🥈 Hạng 2',
    3: '🥉 Hạng 3',
    4: '🎖️ Hạng 4',
    5: '🏅 Hạng 5',
    6: '⭐ Hạng 6'
});

const HTML_ESCAPES = Object.freeze({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' });

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => HTML_ESCAPES[character]);
}

function safeHttpUrl(value, fallback = '#') {
    try {
        const url = new URL(String(value ?? ''), window.location.origin);
        return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : fallback;
    } catch {
        return fallback;
    }
}

const resolveSiteUrl = value => (/^https?:\/\//.test(value) ? value : CHESS_COM_URL + value);

function iconHTML(src, size = 15) {
    return `<img src="${escapeHTML(safeHttpUrl(src))}" width="${size}" height="${size}" alt="" style="display: inline-block; vertical-align: middle;">`;
}

function getRankBadge(rank) {
    return RANK_BADGES[rank] || (rank ? `Hạng ${escapeHTML(rank)}` : 'N/A');
}

function formatAccountBadge(status) {
    const badge = ACCOUNT_BADGES[status];
    if (!badge) return '';
    return `<div class="user-badges-component"><div class="user-badges-badge user-badges-${badge.tone}"><span class="${badge.icon}"></span><span>${badge.text}</span></div></div>`;
}

function formatAccountIcon(status) {
    const badge = ACCOUNT_BADGES[status];
    if (!badge) return '';
    return `<span class="user-status-icon user-status-icon--${badge.tone}" role="img" aria-label="${badge.text}" title="${badge.text}"><i class="${badge.icon}" aria-hidden="true"></i></span>`;
}

function formatTimeControl(timeControl, timeClass) {
    const icon = TIME_ICONS[timeClass];
    const iconMarkup = icon ? iconHTML(CHESS_COM_URL + icon.path) : '';
    return `${escapeHTML(timeControl)} ${icon?.name || 'Standard'}${iconMarkup}`;
}

function formatTimestamp(seconds, clockSeparator = 'h') {
    if (!seconds) return 'N/A';
    const date = new Date(seconds * 1000);
    if (Number.isNaN(date.getTime())) return 'N/A';
    const pad = number => String(number).padStart(2, '0');
    return `${pad(date.getHours())}${clockSeparator}${pad(date.getMinutes())}, ngày ${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

const DURATION_UNITS = Object.freeze([
    { name: 'ngày', ms: DAY_MS },
    { name: 'tiếng', ms: HOUR_MS },
    { name: 'phút', ms: 60 * 1000 },
    { name: 'giây', ms: 1000 }
]);

function calculateDuration(startSeconds, endSeconds) {
    if (!startSeconds || !endSeconds) return 'N/A';
    const start = new Date(startSeconds * 1000);
    const end = new Date(endSeconds * 1000);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 'N/A';

    const diff = end - start;
    for (const { name, ms } of DURATION_UNITS) {
        if (diff < ms) continue;
        const value = Math.floor(diff / ms);
        const remainder = diff % ms;
        if (name === 'tiếng' && remainder >= 60000) return `${value} tiếng ${Math.floor(remainder / 60000)} phút`;
        return `${value} ${name}`;
    }
    return 'N/A';
}

function parseTimeControl(timeControl) {
    if (!timeControl) return '3+0';
    const toMinutes = seconds => (seconds >= 60 ? Math.floor(seconds / 60) : seconds);

    const match = String(timeControl).match(/^(\d+)\+(\d+)$/);
    if (match) return `${toMinutes(parseInt(match[1], 10))}+${parseInt(match[2], 10)}`;

    const seconds = parseInt(timeControl, 10);
    return Number.isNaN(seconds) ? '3+0' : `${toMinutes(seconds)}+0`;
}

function formatTournamentType(rounds, duration, spaced, isArena = rounds === 1) {
    const gap = ' ';
    if (isArena) {
        return `<span class="tournament-format-type"><a href="https://support.chess.com/articles/8562889-what-are-arena-tournaments" target="_blank" rel="noopener noreferrer">Đấu trường Arena</a>${gap}<span class="tournament-format-detail">${duration}</span>${gap}<img src="https://chess.com/bundles/web/images/color-icons/arena-club.495ffa75.svg" width="15" height="15" alt="Arena" style="vertical-align:middle"></span>`;
    }
    return `<span class="tournament-format-type"><a href="https://chess.com/terms/swiss-chess" target="_blank" rel="noopener noreferrer">Hệ Thụy Sĩ</a>${gap}<span class="tournament-format-detail">${escapeHTML(rounds)} vòng</span><img src="https://chess.com/bundles/web/images/color-icons/tournaments.3a561883.svg" width="15" height="15" alt="Swiss" style="vertical-align:middle"></span>`;
}

function createCache(prefix) {
    const memory = new Map();
    return {
        get(key) {
            if (memory.has(key)) return memory.get(key);
            try {
                const stored = localStorage.getItem(prefix + key);
                if (stored) {
                    const { val, exp } = JSON.parse(stored);
                    if (Date.now() < exp) {
                        memory.set(key, val);
                        return val;
                    }
                    localStorage.removeItem(prefix + key);
                }
            } catch {
            }
            return null;
        },
        set(key, val, ttlMs) {
            memory.set(key, val);
            try {
                localStorage.setItem(prefix + key, JSON.stringify({ val, exp: Date.now() + ttlMs }));
            } catch (error) {
                if (error.name === 'QuotaExceededError') removeStoredKeys(prefix);
            }
        },

        setMemory(key, val) {
            memory.set(key, val);
        },

        removeStored(keyPrefix = '') {
            removeStoredKeys(prefix + keyPrefix);
        }
    };
}

function removeStoredKeys(startsWith) {
    try {
        Object.keys(localStorage)
            .filter(key => key.startsWith(startsWith))
            .forEach(key => localStorage.removeItem(key));
    } catch {
    }
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function createRequestManager({ maxConcurrent = MAX_CONCURRENT_REQUESTS, cache = null, getTtl = () => null, rateLimitDelayMs = 2000 } = {}) {
    let active = 0;
    const waiting = [];
    const inFlight = new Map();

    async function acquire() {
        if (active < maxConcurrent) {
            active++;
            return;
        }
        await new Promise(resolve => waiting.push(resolve));
    }

    function release() {
        const next = waiting.shift();
        if (next) next();
        else active = Math.max(0, active - 1);
    }

    async function download(source, isJson, init) {
        await acquire();
        try {
            const request = typeof source === 'function' ? source() : { url: source, init };
            for (let attempt = 0; attempt < 2; attempt++) {
                try {
                    const response = await fetch(request.url, request.init);
                    if (response.status === 429) {
                        await wait(rateLimitDelayMs);
                        continue;
                    }
                    if (!response.ok) return null;
                    return isJson ? await response.json() : await response.text();
                } catch {
                    if (attempt === 1) return null;
                    await wait(1000);
                }
            }
            return null;
        } finally {
            release();
        }
    }

    async function fetchResource(url, isJson = true, init) {
        if (cache && !init) {
            const cached = cache.get(url);
            if (cached) return cached;
        }

        const requestKey = `${init?.method || 'GET'}:${isJson ? 'json' : 'text'}:${url}:${init?.body || ''}`;
        const pending = inFlight.get(requestKey);
        if (pending) return pending;

        const request = (async () => {
            const data = await download(url, isJson, init);
            if (data !== null && cache && !init) {
                const ttl = getTtl(url);
                if (ttl) cache.set(url, data, ttl);
                else cache.setMemory(url, data);
            }
            return data;
        })();

        inFlight.set(requestKey, request);
        try {
            return await request;
        } finally {
            if (inFlight.get(requestKey) === request) inFlight.delete(requestKey);
        }
    }

    /* Dựng request khi đến lượt trong hàng đợi để gộp được mọi yêu cầu đã chờ. */
    const fetchDeferred = (factory, isJson = true) => download(factory, isJson);

    return { fetch: fetchResource, fetchDeferred };
}

async function fetchFinalPoints(requests, tournamentId, rounds) {
    const pointsMap = new Map();
    if (!(rounds > 0)) return pointsMap;

    const roundData = await requests.fetch(`${CHESS_COM_API}/tournament/${tournamentId}/${rounds}`);
    const groups = roundData?.groups || [];
    const players = groups.length
        ? (await Promise.allSettled(groups.map(url => requests.fetch(url))))
            .filter(result => result.status === 'fulfilled')
            .flatMap(result => result.value?.players || [])
        : (roundData?.players || []);

    players.forEach(player => {
        if (player.username) pointsMap.set(player.username.toLowerCase(), player.points || 0);
    });
    return pointsMap;
}

const LICHESS_ID = /^[A-Za-z0-9]{8}$/;
const LICHESS_URL_PATTERN = /^(?:https?:\/\/)?(?:www\.)?lichess\.org\/(tournament|swiss)\/([A-Za-z0-9]{8})(?=$|[/?#])/i;
const LICHESS_SHORT_PATTERN = /^lichess:(arena|swiss):([A-Za-z0-9]+)$/i;

function parseTournamentEntry(line) {
    const raw = String(line ?? '').trim();
    if (!raw || raw.startsWith('#')) return null;

    const match = raw.match(LICHESS_URL_PATTERN) || raw.match(LICHESS_SHORT_PATTERN);
    if (match) {
        const kind = match[1].toLowerCase() === 'swiss' ? 'swiss' : 'arena';
        const id = match[2];
        if (LICHESS_ID.test(id)) return { provider: 'lichess', kind, id, key: `lichess:${kind}:${id}`, raw };
        return { provider: 'invalid', kind: null, id: raw, key: raw, raw };
    }
    if (/^lichess:|lichess\.org/i.test(raw)) return { provider: 'invalid', kind: null, id: raw, key: raw, raw };
    return { provider: 'chesscom', kind: null, id: raw, key: raw, raw };
}

function profileUrl(provider, username) {
    const name = encodeURIComponent(username);
    return provider === 'lichess' ? `${LICHESS_URL}/@/${name}` : `${CHESS_COM_URL}/member/${name}`;
}

function lichessTimeClass(limit, increment) {
    const estimatedSeconds = limit + 40 * increment;
    if (estimatedSeconds < 180) return 'bullet';
    if (estimatedSeconds < 480) return 'blitz';
    if (estimatedSeconds < 1500) return 'rapid';
    return 'classical';
}

function formatLichessClock(limit, increment) {
    const fractions = { 15: '¼', 30: '½', 45: '¾' };
    const minutes = fractions[limit] ?? String(Number((limit / 60).toFixed(2)));
    return `${minutes}+${increment}`;
}

function createLichessClient({ cache, rateLimitDelayMs = LICHESS_RATE_LIMIT_DELAY_MS } = {}) {
    const requests = createRequestManager({ maxConcurrent: 1, rateLimitDelayMs });

    const toSeconds = value => {
        const milliseconds = typeof value === 'number' ? value : Date.parse(value);
        return Number.isFinite(milliseconds) ? Math.floor(milliseconds / 1000) : 0;
    };

    const parseResults = (text, pointsKey) => String(text || '')
        .split('\n')
        .map(line => {
            try { return line.trim() ? JSON.parse(line) : null; } catch { return null; }
        })
        .filter(row => row && row.username)
        .map(row => ({ username: row.username, points: row[pointsKey] ?? 0, rank: row.rank }));

    function describe(entry, info, { arena, rounds, startTime, endTime, finished, players }) {
        const limit = info.clock?.limit ?? 0;
        const increment = info.clock?.increment ?? 0;
        return {
            provider: 'lichess',
            finished,
            data: {
                name: info.fullName || info.name || entry.id,
                url: `${LICHESS_URL}/${arena ? 'tournament' : 'swiss'}/${entry.id}`
            },
            meta: {
                arena,
                rounds,
                variant: LICHESS_VARIANTS[info.variant?.key ?? info.variant] || 'custom',
                setup: null,
                startTime,
                endTime,
                playersCount: info.nbPlayers || 0,
                timeClass: lichessTimeClass(limit, increment),
                timeControl: formatLichessClock(limit, increment)
            },
            topPlayers: players
        };
    }

    async function loadArena(entry, limit) {
        const info = await requests.fetch(`${LICHESS_API}/tournament/${entry.id}`);
        if (!info) return null;

        const finished = Boolean(info.isFinished);
        let players = [];
        if (finished) {
            players = limit <= 10
                ? (info.standing?.players || []).map(player => ({ username: player.name, points: player.score ?? 0, rank: player.rank }))
                : [];
            if (players.length < Math.min(limit, info.nbPlayers || 0)) {
                const text = await requests.fetch(`${LICHESS_API}/tournament/${entry.id}/results?nb=${limit}`, false);
                if (text === null) return null;
                players = parseResults(text, 'score');
            }
        }

        const startTime = toSeconds(info.startsAt);
        return describe(entry, info, {
            arena: true,
            rounds: 1,
            startTime,
            endTime: startTime + (info.minutes || 0) * 60,
            finished,
            players: players.slice(0, limit)
        });
    }

    async function loadSwiss(entry, limit) {
        const info = await requests.fetch(`${LICHESS_API}/swiss/${entry.id}`);
        if (!info) return null;

        const finished = info.status === 'finished';
        let players = [];
        if (finished) {
            const text = await requests.fetch(`${LICHESS_API}/swiss/${entry.id}/results?nb=${limit}`, false);
            if (text === null) return null;
            players = parseResults(text, 'points');
        }

        return describe(entry, info, {
            arena: false,
            rounds: info.nbRounds || 0,
            startTime: toSeconds(info.startsAt),
            endTime: undefined,
            finished,
            players: players.slice(0, limit)
        });
    }

    async function loadTournament(entry, limit = TOP_PLAYERS) {
        const cacheKey = `li_${entry.kind}_${entry.id}_${limit}`;
        const cached = cache.get(cacheKey);
        if (cached) return cached;

        const result = await (entry.kind === 'swiss' ? loadSwiss : loadArena)(entry, limit);
        if (result) cache.set(cacheKey, result, result.finished ? TTL.FINISHED_TOURNAMENT : TTL.LIVE_TOURNAMENT);
        return result;
    }

    const queue = new Map();
    let flushing = false;

    function settleProfiles(batch, users) {
        const byId = new Map((Array.isArray(users) ? users : []).map(user => [String(user.id || user.username).toLowerCase(), user]));
        batch.forEach(item => {
            let profile = null;
            if (Array.isArray(users)) {
                const user = byId.get(item.id);
                const status = user?.tosViolation ? 'closed:fair_play_violations' : user?.disabled ? 'closed' : 'N/A';
                profile = { avatar: '', status };
                cache.set(`li_u_${item.id}`, profile, TTL.LICHESS_PROFILE);
            }
            item.resolvers.forEach(resolve => resolve(profile));
        });
    }

    function flushProfiles() {
        if (flushing) return;
        flushing = true;

        let batch = [];
        requests.fetchDeferred(() => {
            batch = Array.from(queue.values()).slice(0, LICHESS_USERS_BATCH);
            batch.forEach(item => queue.delete(item.id));
            return {
                url: `${LICHESS_API}/users`,
                init: { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: batch.map(item => item.id).join(',') }
            };
        }).then(users => settleProfiles(batch, users)).finally(() => {
            flushing = false;
            if (queue.size) flushProfiles();
        });
    }

    function getProfile(username) {
        const id = username.toLowerCase();
        const cached = cache.get(`li_u_${id}`);
        if (cached) return Promise.resolve(cached);

        return new Promise(resolve => {
            const item = queue.get(id) || { id, resolvers: [] };
            item.resolvers.push(resolve);
            queue.set(id, item);
            flushProfiles();
        });
    }

    return { loadTournament, getProfile };
}

async function hydratePlayerCells(rows, loadProfile, onProfile) {
    const byUsername = new Map();
    rows.forEach(row => {
        row.querySelectorAll('.player-cell[data-player-username]').forEach(cell => {
            const username = cell.dataset.playerUsername?.trim();
            if (!username) return;
            const provider = cell.dataset.provider || 'chesscom';
            const key = `${provider}:${username.toLowerCase()}`;
            if (!byUsername.has(key)) byUsername.set(key, { username, provider, cells: [] });
            byUsername.get(key).cells.push(cell);
        });
    });

    await Promise.allSettled(Array.from(byUsername.values(), async ({ username, provider, cells }) => {
        const profile = await loadProfile(username, provider);
        if (!profile) return;

        const avatar = safeHttpUrl(profile.avatar || DEFAULT_AVATAR, DEFAULT_AVATAR);
        const status = profile.status || 'N/A';
        const statusIconHTML = formatAccountIcon(status);
        onProfile?.({ username, provider, avatar, status, cells });

        cells.forEach(cell => {
            const image = cell.querySelector('.cc-avatar-img');
            if (image && profile.avatar) image.src = avatar;
            const statusElement = cell.querySelector('.player-status-icon');
            if (statusElement) statusElement.innerHTML = statusIconHTML;
        });
    }));
}

function createAvatarLoader(loadProfile, onProfile) {
    let pendingRows = null;
    return row => {
        if (pendingRows) {
            pendingRows.add(row);
            return;
        }
        pendingRows = new Set([row]);
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
            const rows = Array.from(pendingRows);
            pendingRows = null;
            hydratePlayerCells(rows, loadProfile, onProfile).catch(error => {
                console.error('Error loading player avatars:', error);
            });
        }));
    };
}

const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function createModalManager() {
    let previousFocus = null;
    let previousOverflow = '';
    let bound = false;

    const getModal = () => document.getElementById('scoreModal');

    function show(title, content) {
        const modal = getModal();
        const titleElement = document.getElementById('modal-player-name');
        const contentElement = document.getElementById('modal-score-breakdown');
        if (!modal || !titleElement || !contentElement) return;

        if (!modal.classList.contains('open')) {
            previousFocus = document.activeElement;
            previousOverflow = document.body.style.overflow;
        }

        titleElement.textContent = title;
        contentElement.innerHTML = content;
        modal.setAttribute('aria-hidden', 'false');
        modal.classList.add('open');
        document.body.style.overflow = 'hidden';

        (modal.querySelector('.cc-modal-close') || modal.querySelector('.cc-modal-dialog'))?.focus({ preventScroll: true });
    }

    function close() {
        const modal = getModal();
        if (!modal?.classList.contains('open')) return;

        modal.classList.remove('open');
        modal.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = previousOverflow;

        const focusTarget = previousFocus;
        previousFocus = null;
        if (focusTarget?.isConnected) focusTarget.focus?.({ preventScroll: true });
    }

    function trapFocus(event) {
        const dialog = getModal()?.querySelector('.score-modal-dialog');
        if (!dialog) return;

        const focusable = Array.from(dialog.querySelectorAll(FOCUSABLE_SELECTOR))
            .filter(element => element.getClientRects().length > 0 && !element.closest('[hidden]'));
        if (!focusable.length) {
            event.preventDefault();
            dialog.focus();
            return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (!dialog.contains(active)) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
        } else if (event.shiftKey && active === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
        }
    }

    function handleKeydown(event) {
        if (!getModal()?.classList.contains('open')) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            close();
        } else if (event.key === 'Tab') {
            trapFocus(event);
        }
    }

    function bind() {
        if (bound) return;
        bound = true;
        const modal = getModal();
        modal?.querySelector('.cc-modal-close')?.addEventListener('click', close);
        modal?.addEventListener('click', event => {
            if (event.target === modal) close();
        });
        document.addEventListener('keydown', handleKeydown);
    }

    return { show, close, bind };
}

const DEFAULT_SORT = 'date-desc';
const SEARCH_DEBOUNCE_MS = 100;

const SORT_ATTRIBUTES = Object.freeze({
    'date-desc': 'data-start-time',
    'date-asc': 'data-start-time',
    'players-desc': 'data-players-count',
    'players-asc': 'data-players-count',
    'tours-desc': 'data-tours-count',
    'tours-asc': 'data-tours-count'
});

const FIELD_FILTERS = Object.freeze([
    {
        elementId: 'searchInput',
        param: 'search',
        read: element => (element.value || '').trim(),
        shouldSave: value => Boolean(value)
    },
    {
        elementId: 'sortFilter',
        param: 'sort',
        read: element => element.value,
        shouldSave: value => value !== DEFAULT_SORT
    }
]);

const GROUP_FILTERS = Object.freeze([
    { groupId: 'timeclass-checkbox-group', param: 'speed' },
    { groupId: 'variant-checkbox-group', param: 'var' },
    { groupId: 'format-checkbox-group', param: 'format' }
]);

const TIME_CLASS_ALIASES = Object.freeze({ lightning: 'bullet', standard: 'rapid' });
const VARIANT_ALIASES = Object.freeze({ chess: 'standard' });

const normalizeWithAliases = aliases => value => {
    const lower = value.toLowerCase();
    return aliases[lower] || lower;
};

const byId = id => document.getElementById(id);

function debounce(func, wait) {
    let timeout;
    return (...args) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => func(...args), wait);
    };
}

function getCheckboxes(groupId) {
    return Array.from(byId(groupId)?.querySelectorAll('input[type="checkbox"]') ?? []);
}

function readCheckboxGroup(groupId) {
    const boxes = getCheckboxes(groupId);
    const checked = boxes.filter(box => box.checked).map(box => box.value);
    return { checked, total: boxes.length, isFiltering: checked.length < boxes.length };
}

const parseListParam = value => value.toLowerCase().split(/[\s+]+/).filter(Boolean);

const splitCheckboxValue = value => value.toLowerCase().split(/\s+/).filter(Boolean);

function loadTournamentFiltersFromURL() {
    const params = new URLSearchParams(window.location.search);

    FIELD_FILTERS.forEach(({ elementId, param }) => {
        const element = byId(elementId);
        const value = params.get(param);
        if (element && value !== null) element.value = value;
    });

    GROUP_FILTERS.forEach(({ groupId, param }) => {
        const value = params.get(param);
        if (value === null) return;
        const wanted = new Set(parseListParam(value));
        getCheckboxes(groupId).forEach(box => {
            box.checked = splitCheckboxValue(box.value).some(part => wanted.has(part));
        });
    });
}

function saveTournamentFiltersToURL() {
    const params = new URLSearchParams();

    FIELD_FILTERS.forEach(({ elementId, param, read, shouldSave }) => {
        const element = byId(elementId);
        if (!element) return;
        const value = read(element);
        if (shouldSave(value)) params.set(param, value);
    });

    GROUP_FILTERS.forEach(({ groupId, param }) => {
        const { checked, isFiltering } = readCheckboxGroup(groupId);
        if (isFiltering) params.set(param, checked.join(' '));
    });

    const query = params.toString();
    const nextURL = window.location.pathname + (query ? `?${query}` : '') + window.location.hash;
    const currentURL = window.location.pathname + window.location.search + window.location.hash;
    if (nextURL === currentURL) return;

    // Safari ném lỗi nếu replaceState bị gọi quá dày; lỗi đó không được chặn việc lọc bảng.
    try {
        window.history.replaceState(null, '', nextURL);
    } catch {
        // Bỏ qua: URL chỉ là tiện ích chia sẻ, không ảnh hưởng kết quả hiển thị.
    }
}

function getTournamentTbody() {
    const table = byId('tournament-results-table');
    if (!table) return null;
    return byId('tournament-tbody') || table.querySelector('tbody');
}

const sortState = { tbody: null, value: null, rowCount: -1, rows: [], keys: [], orders: [] };

/* Sort completed rows and placeholders together so loading never changes row positions. */
function sortTournamentRows() {
    const tbody = getTournamentTbody();
    if (!tbody) return false;

    if (tbody !== sortState.tbody) {
        sortState.tbody = tbody;
        sortState.value = null;
        sortState.rowCount = -1;
        sortState.rows = [];
        sortState.keys = [];
        sortState.orders = [];
    }

    const sortValue = byId('sortFilter')?.value || DEFAULT_SORT;
    const sortAttribute = SORT_ATTRIBUTES[sortValue];
    if (!sortAttribute) return false;

    const rows = Array.from(tbody.children);
    const sortableRows = rows.filter(row =>
        !row.classList.contains('not-match') &&
        (row.classList.contains('skeleton-row') || row.hasAttribute('data-start-time'))
    );

    // Không đoán vị trí khi chưa biết khoá sắp xếp. Trang giải thường nạp đủ
    if (!sortableRows.length || sortableRows.some(row => !row.hasAttribute(sortAttribute))) return false;
    if (
        sortValue === sortState.value &&
        sortableRows.length === sortState.rowCount &&
        sortableRows.every((row, index) =>
            row === sortState.rows[index] &&
            row.getAttribute(sortAttribute) === sortState.keys[index] &&
            row.getAttribute('data-sort-order') === sortState.orders[index]
        )
    ) return false;

    const toNumber = (raw, fallback) => {
        const value = raw === null ? NaN : Number(raw);
        return Number.isFinite(value) ? value : fallback;
    };
    // Tính khoá một lần cho mỗi dòng thay vì trong comparator.
    const sortKeys = new Map(sortableRows.map((row, index) => [row, {
        value: toNumber(row.getAttribute(sortAttribute), 0),
        order: toNumber(row.getAttribute('data-sort-order'), index)
    }]));
    const direction = sortValue.endsWith('-desc') ? -1 : 1;

    sortableRows.sort((a, b) => {
        const keyA = sortKeys.get(a);
        const keyB = sortKeys.get(b);
        const difference = keyA.value - keyB.value;
        return difference !== 0 ? direction * difference : keyA.order - keyB.order;
    });

    // Các dòng còn lại (vd. thông báo "không tìm thấy") luôn nằm cuối.
    const sortableSet = new Set(sortableRows);
    const ordered = sortableRows.concat(rows.filter(row => !sortableSet.has(row)));

    // Chỉ di chuyển DOM khi thứ tự thật sự thay đổi.
    if (ordered.some((row, index) => row !== rows[index])) {
        const fragment = document.createDocumentFragment();
        ordered.forEach(row => fragment.appendChild(row));
        tbody.appendChild(fragment);
    }

    sortState.value = sortValue;
    sortState.rowCount = sortableRows.length;
    sortState.rows = sortableRows.slice();
    sortState.keys = sortableRows.map(row => row.getAttribute(sortAttribute));
    sortState.orders = sortableRows.map(row => row.getAttribute('data-sort-order'));
    return true;
}

const rowTextCache = new WeakMap();
let rowObserver = null;
let observedTbody = null;

function invalidateRowTexts(records) {
    records.forEach(({ target }) => {
        const element = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
        const row = element?.closest('tr');
        if (row) rowTextCache.delete(row);
    });
}

function watchRowContent(tbody) {
    if (typeof MutationObserver === 'undefined') return;
    if (observedTbody !== tbody) {
        rowObserver?.disconnect();
        observedTbody = tbody;
        rowObserver = new MutationObserver(invalidateRowTexts);
        rowObserver.observe(tbody, { childList: true, characterData: true, subtree: true });
    }
    invalidateRowTexts(rowObserver.takeRecords());
}

function getRowText(row) {
    let text = rowTextCache.get(row);
    if (text === undefined) {
        text = row.textContent.toUpperCase();
        rowTextCache.set(row, text);
    }
    return text;
}

function buildAttributeFilters() {
    const timeClass = readCheckboxGroup('timeclass-checkbox-group');
    const variant = readCheckboxGroup('variant-checkbox-group');
    const format = readCheckboxGroup('format-checkbox-group');
    const cttqStatus = byId('cttq-status-filter')?.value || 'all';

    const filters = [];
    if (timeClass.isFiltering) {
        filters.push({ attr: 'data-time-class', allowed: new Set(timeClass.checked), normalize: normalizeWithAliases(TIME_CLASS_ALIASES) });
    }
    if (variant.isFiltering) {
        filters.push({ attr: 'data-variant', allowed: new Set(variant.checked.flatMap(splitCheckboxValue)), normalize: normalizeWithAliases(VARIANT_ALIASES) });
    }
    if (format.isFiltering) {
        filters.push({ attr: 'data-format', allowed: new Set(format.checked), normalize: value => value.toLowerCase() });
    }
    if (cttqStatus !== 'all') {
        filters.push({ attr: 'data-status', allowed: new Set([cttqStatus]), normalize: value => value });
    }
    return filters;
}

function matchesAttributeFilters(row, filters) {
    for (const { attr, allowed, normalize } of filters) {
        const value = row.getAttribute(attr);
        if (!value || !allowed.has(normalize(value))) return false;
    }
    return true;
}

function setRowDisplay(row, display) {
    if (row.style.display !== display) row.style.display = display;
}

function filterTournamentTable() {
    const searchInput = byId('searchInput');
    if (!searchInput) return;

    saveTournamentFiltersToURL();

    const tbody = getTournamentTbody();
    if (!tbody) return;

    watchRowContent(tbody);
    // Dòng đã hoàn thành giữ nguyên vị trí của dòng giữ chỗ tương ứng.
    sortTournamentRows();

    const searchText = searchInput.value.toUpperCase();
    const attributeFilters = buildAttributeFilters();
    const notMatchRow = tbody.querySelector('tr.not-match');

    let matchedCount = 0;
    let hasPendingRows = false;

    for (const row of tbody.getElementsByTagName('tr')) {
        if (row.classList.contains('not-match')) continue;

        if (row.classList.contains('skeleton-row')) {
            hasPendingRows = true;
            setRowDisplay(row, '');
            continue;
        }

        const matches = (!searchText || getRowText(row).includes(searchText)) &&
            matchesAttributeFilters(row, attributeFilters);
        setRowDisplay(row, matches ? '' : 'none');
        if (matches) matchedCount++;
    }

    if (notMatchRow) notMatchRow.style.display = matchedCount === 0 && !hasPendingRows ? '' : 'none';
}

function toggleTourDropdown(id) {
    const element = byId(id);
    if (!element) return;

    document.querySelectorAll('.tour-dropdown').forEach(dropdown => {
        if (dropdown.id !== id) dropdown.classList.remove('open');
    });
    element.classList.toggle('open');
}

window.addEventListener('click', event => {
    if (event.target.closest('.tour-dropdown')) return;
    document.querySelectorAll('.tour-dropdown.open').forEach(dropdown => dropdown.classList.remove('open'));
});

const searchTable = debounce(filterTournamentTable, SEARCH_DEBOUNCE_MS);

// Các hàm HTML inline gọi trực tiếp.
window.loadTournamentFiltersFromURL = loadTournamentFiltersFromURL;
window.sortTournamentRows = sortTournamentRows;
window.searchTable = searchTable;
window.toggleTourDropdown = toggleTourDropdown;

window.TVLTTournamentCommon = Object.freeze({
    CHESS_COM_URL, CHESS_COM_API, GIST_BASE, DEFAULT_AVATAR, TOP_PLAYERS, TTL, VARIANTS,
    escapeHTML, safeHttpUrl, iconHTML, getRankBadge, formatAccountBadge, formatAccountIcon, formatTimeControl,
    formatTimestamp, calculateDuration, parseTimeControl, formatTournamentType,
    createCache, createRequestManager, fetchFinalPoints,
    hydratePlayerCells, createAvatarLoader, createModalManager,
    parseTournamentEntry, profileUrl, resolveSiteUrl, createLichessClient, LICHESS_URL,
    searchTable, sortTournamentRows, loadTournamentFiltersFromURL
});
})();
