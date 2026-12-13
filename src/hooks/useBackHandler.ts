import { useEffect, useRef } from 'react';
import { enforceCleanUrlIfNeeded } from '../utils/routePersistence';

interface BackLayer {
  id: string;
  close: () => void;
}

const layerStack: BackLayer[] = [];
let pushedHistoryDepth = 0;
let ignorePopstateCount = 0;
let ignoreResetTimer: number | null = null;
let reconcileScheduled = false;
let listenerAttached = false;

function scheduleIgnoreSafetyReset(): void {
  if (typeof window === 'undefined') return;
  if (ignoreResetTimer !== null) {
    window.clearTimeout(ignoreResetTimer);
  }
  ignoreResetTimer = window.setTimeout(() => {
    ignorePopstateCount = 0;
    ignoreResetTimer = null;
  }, 500);
}

function handleGlobalPopState(): void {
  // Ignore synthetic popstate events triggered by programmatic UI close sync (history.go(-n))
  if (ignorePopstateCount > 0) {
    ignorePopstateCount -= 1;
    if (ignorePopstateCount === 0 && ignoreResetTimer !== null) {
      window.clearTimeout(ignoreResetTimer);
      ignoreResetTimer = null;
    }
    enforceCleanUrlIfNeeded();
    return;
  }

  // Real Android hardware back button / side-swipe back gesture / browser back button
  if (pushedHistoryDepth > 0) {
    pushedHistoryDepth -= 1;
  }

  const topLayer = layerStack.pop();
  if (topLayer) {
    try {
      topLayer.close();
    } catch {
      // Never allow a modal close callback error to corrupt history state
    }
  }
  if (typeof queueMicrotask === 'function') {
    queueMicrotask(enforceCleanUrlIfNeeded);
  } else {
    enforceCleanUrlIfNeeded();
  }
}

function ensurePopStateListener(): void {
  if (listenerAttached || typeof window === 'undefined') return;
  window.addEventListener('popstate', handleGlobalPopState);
  listenerAttached = true;
}

function reconcileHistory(): void {
  reconcileScheduled = false;
  if (typeof window === 'undefined' || !window.history) return;

  const targetDepth = layerStack.length;

  if (targetDepth > pushedHistoryDepth) {
    const toPush = targetDepth - pushedHistoryDepth;
    for (let i = 0; i < toPush; i += 1) {
      pushedHistoryDepth += 1;
      try {
        window.history.pushState(
          { modalOpen: true, depth: pushedHistoryDepth },
          '',
        );
      } catch {
        // Ignore restricted history API errors
      }
    }
  } else if (targetDepth < pushedHistoryDepth) {
    // Modal(s) closed via on-screen X / Close / Home / Back buttons:
    // sync browser history depth immediately so no extra back press is ever required.
    const toPop = pushedHistoryDepth - targetDepth;
    pushedHistoryDepth = targetDepth;
    ignorePopstateCount += 1;
    scheduleIgnoreSafetyReset();
    try {
      window.history.go(-toPop);
    } catch {
      ignorePopstateCount = Math.max(0, ignorePopstateCount - 1);
    }
  } else if (targetDepth > 0) {
    // Atomic modal swap (e.g. Settings -> Joining / Apply): keep current entry marked
    try {
      window.history.replaceState(
        { modalOpen: true, depth: pushedHistoryDepth },
        '',
      );
    } catch {
      // Ignore
    }
  }
}

function scheduleReconcile(): void {
  if (reconcileScheduled) return;
  reconcileScheduled = true;
  if (typeof queueMicrotask === 'function') {
    queueMicrotask(reconcileHistory);
  } else {
    Promise.resolve().then(reconcileHistory);
  }
}

function registerBackLayer(id: string, close: () => void): void {
  ensurePopStateListener();
  const existingIdx = layerStack.findIndex((item) => item.id === id);
  if (existingIdx !== -1) {
    layerStack.splice(existingIdx, 1);
  }
  layerStack.push({ id, close });
  scheduleReconcile();
}

function unregisterBackLayer(id: string): void {
  const existingIdx = layerStack.findIndex((item) => item.id === id);
  if (existingIdx === -1) {
    // Already popped by hardware back button (popstate)
    return;
  }
  layerStack.splice(existingIdx, 1);
  scheduleReconcile();
}

/**
 * Registers an open modal, drawer, lightbox, or sub-view with the global LIFO
 * Android back-button / side-swipe gesture stack (`window.history.pushState` + `popstate`).
 */
export function useBackHandler(
  id: string,
  isOpen: boolean,
  onClose: () => void,
): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;

    registerBackLayer(id, () => {
      closeRef.current();
    });

    return () => {
      unregisterBackLayer(id);
    };
  }, [id, isOpen]);
}
