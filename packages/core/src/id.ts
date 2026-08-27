/**
 * Event ids are 32 lowercase hex characters, the shape the server stores in a
 * char(32) primary key and uses to ignore a redelivered event.
 */
export function eventId(): string {
    const bytes = new Uint8Array(16);

    if (typeof globalThis.crypto?.getRandomValues === 'function') {
        globalThis.crypto.getRandomValues(bytes);
    } else {
        for (let i = 0; i < bytes.length; i++) {
            bytes[i] = Math.floor(Math.random() * 256);
        }
    }

    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Unix seconds with a fraction. Whole seconds round a page load down to zero. */
export function nowSeconds(): number {
    return Date.now() / 1000;
}
