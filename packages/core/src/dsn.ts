/**
 * A bugtail DSN, as copied off the collector settings screen.
 *
 *   https://<public key>@ingest.bugtail.test/<project id>
 *
 * The key is safe to ship inside a bundle: it can add events and nothing else.
 */
export interface Dsn {
    scheme: string;
    host: string;
    key: string;
    projectId: string;
    /** Where a batch is posted. The key is in the path, not a header. */
    batchUrl: string;
}

export class DsnError extends Error {}

export function parseDsn(dsn: string): Dsn {
    let url: URL;

    try {
        url = new URL(dsn);
    } catch {
        throw new DsnError(`Not a URL: ${dsn}`);
    }

    const key = url.username;

    if (!key) {
        throw new DsnError('A DSN carries its public key as the user part: https://<key>@host/<project>');
    }

    const projectId = url.pathname.replace(/^\/+|\/+$/g, '');

    if (!projectId) {
        throw new DsnError('A DSN ends in a project id: https://<key>@host/<project>');
    }

    const scheme = url.protocol.replace(':', '');

    // The port is part of the host on purpose: a local installation runs on one,
    // and dropping it is how a copied DSN silently fails to work.
    const host = url.host;

    return {
        scheme,
        host,
        key,
        projectId,
        // sendBeacon cannot set headers, so the key has to travel in the URL.
        // The native endpoints already take it as a path segment.
        batchUrl: `${scheme}://${host}/ingest/${key}/batch`,
    };
}
