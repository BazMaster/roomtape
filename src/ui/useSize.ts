import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

/** The size of an element in pixels, so that a drawing can keep its text readable at any scale. */
export function useSize(element: Ref<Element | null>, start: { width: number; height: number }) {
    const size = ref(start);
    let observer: ResizeObserver | undefined;
    onMounted(() => {
        if (!element.value || typeof ResizeObserver === 'undefined') return;
        observer = new ResizeObserver(([entry]) => {
            const { width, height } = entry!.contentRect;
            if (width > 0 && height > 0) size.value = { width, height };
        });
        observer.observe(element.value);
    });
    onBeforeUnmount(() => observer?.disconnect());
    return size;
}
