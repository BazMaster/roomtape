import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/**
 * Writes sw.js after the build: the service worker from tools/serviceWorker.js with
 * the list of all built files and a version made from their contents.
 */
export function offline(): Plugin {
    let publicDir = '';
    return {
        name: 'roomtape-offline',
        apply: 'build',
        configResolved(config) {
            publicDir = config.publicDir;
        },
        generateBundle: {
            // After Vite has added index.html to the bundle.
            order: 'post',
            handler(_, bundle) {
                const hash = createHash('sha256');
                const files: string[] = [];
                for (const [name, item] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
                    if (name.endsWith('.map')) continue;
                    files.push(name);
                    hash.update(name).update(item.type === 'chunk' ? item.code : item.source);
                }
                for (const name of readdirSync(publicDir).sort()) {
                    files.push(name);
                    hash.update(name).update(readFileSync(join(publicDir, name)));
                }
                const worker = readFileSync(join(import.meta.dirname, 'serviceWorker.js'), 'utf8');
                hash.update(worker);
                this.emitFile({
                    type: 'asset',
                    fileName: 'sw.js',
                    source: worker
                        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
                        .replace('__FILES__', JSON.stringify(files)),
                });
            },
        },
    };
}
