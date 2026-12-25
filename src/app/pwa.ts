import { ref } from 'vue';

/**
 * A new version waits in the background. It takes over only after the person
 * agrees, and the caller makes sure that everything is saved before that.
 */
export const updateReady = ref(false);

let waiting: ServiceWorker | null = null;

export async function startOffline(): Promise<void> {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    try {
        const registration = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
        const offer = (worker: ServiceWorker | null): void => {
            // Without a controller this is the first visit: nothing old is running, nothing to update.
            if (!worker || !navigator.serviceWorker.controller) return;
            waiting = worker;
            updateReady.value = true;
        };
        offer(registration.waiting);
        registration.addEventListener('updatefound', () => {
            const worker = registration.installing;
            worker?.addEventListener('statechange', () => {
                if (worker.state === 'installed') offer(worker);
            });
        });
    } catch {
        // No offline mode, for example in some private windows. The app itself still works.
    }
}

export function applyUpdate(): void {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    waiting?.postMessage('take-over');
}
