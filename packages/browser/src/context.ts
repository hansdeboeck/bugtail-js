/**
 * Which browser and which operating system, from the user agent string.
 *
 * Deliberately small. A full UA database is a dependency that grows forever and
 * goes stale, and the server only keeps a name and a version: enough to answer
 * "only in Safari 17", which is the question that actually gets asked. The whole
 * user agent stays in the payload for the rare case it is not.
 *
 * Order matters. Every Chromium browser claims to be Safari, Edge claims to be
 * Chrome, so the most specific patterns have to be tried first.
 */
const BROWSERS: Array<[name: string, pattern: RegExp]> = [
    ['Edge', /Edg(?:e|A|iOS)?\/(\d+(?:\.\d+)?)/],
    ['Opera', /OPR\/(\d+(?:\.\d+)?)/],
    ['Samsung Internet', /SamsungBrowser\/(\d+(?:\.\d+)?)/],
    ['Firefox', /(?:Firefox|FxiOS)\/(\d+(?:\.\d+)?)/],
    ['Chrome', /(?:Chrome|CriOS)\/(\d+(?:\.\d+)?)/],
    ['Safari', /Version\/(\d+(?:\.\d+)?).*Safari/],
];

const OPERATING_SYSTEMS: Array<[name: string, pattern: RegExp]> = [
    ['Windows', /Windows NT (\d+(?:\.\d+)?)/],
    ['Android', /Android (\d+(?:\.\d+)?)/],
    ['iOS', /(?:iPhone|iPad)[^)]*OS (\d+(?:[._]\d+)?)/],
    ['macOS', /Mac OS X (\d+(?:[._]\d+)?)/],
    ['Linux', /(Linux)/],
];

export interface ClientContexts {
    browser?: { name: string; version?: string };
    os?: { name: string; version?: string };
}

export function detectContexts(userAgent: string | undefined): ClientContexts {
    if (!userAgent) {
        return {};
    }

    const contexts: ClientContexts = {};

    for (const [name, pattern] of BROWSERS) {
        const match = pattern.exec(userAgent);

        if (match) {
            contexts.browser = match[1] ? { name, version: match[1] } : { name };
            break;
        }
    }

    for (const [name, pattern] of OPERATING_SYSTEMS) {
        const match = pattern.exec(userAgent);

        if (match) {
            const version = match[1] && match[1] !== 'Linux' ? match[1].replace(/_/g, '.') : undefined;
            contexts.os = version ? { name, version } : { name };
            break;
        }
    }

    return contexts;
}

/**
 * The page, without its query string.
 *
 * The server drops the query from the column it stores for the same reason, but
 * dropping it here too means a session token never leaves the browser at all.
 */
export function currentUrl(): string | undefined {
    if (typeof location === 'undefined') {
        return undefined;
    }

    return `${location.origin}${location.pathname}`;
}
