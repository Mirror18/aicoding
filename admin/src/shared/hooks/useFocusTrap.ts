import { onBeforeUnmount, watch, type Ref } from "vue";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

/**
 * 模态层焦点陷阱：打开时记录并移入焦点，Tab 在容器内循环，关闭时还原焦点。
 * 供 PModal / PDrawer 等浮层复用，保证键盘可达性（WCAG 2.4.3 / 2.1.2）。
 */
export function useFocusTrap(
  container: Ref<HTMLElement | null>,
  active: () => boolean,
) {
  let previous: HTMLElement | null = null;

  function getFocusable(): HTMLElement[] {
    const root = container.value;
    if (!root) return [];
    return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement,
    );
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key !== "Tab" || !active()) return;
    const root = container.value;
    if (!root) return;
    const items = getFocusable();
    if (!items.length) {
      event.preventDefault();
      root.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  watch(active, (open) => {
    if (open) {
      previous = document.activeElement as HTMLElement | null;
      document.addEventListener("keydown", handleKeydown);
      requestAnimationFrame(() => {
        const root = container.value;
        if (!root) return;
        const first = getFocusable()[0];
        (first || root).focus();
      });
    } else {
      document.removeEventListener("keydown", handleKeydown);
      previous?.focus?.();
      previous = null;
    }
  });

  onBeforeUnmount(() => {
    document.removeEventListener("keydown", handleKeydown);
  });
}
