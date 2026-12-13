export type PersistedAppRoute =
  | 'home'
  | 'my-rides'
  | 'history'
  | 'profile'
  | 'driver-dashboard'
  | 'agent-dashboard'
  | 'admin-dashboard'
  | 'support'
  | 'driver-joining';

export const IN_APP_REFRESH_EVENT = 'lar-in-app-refresh';

export const ROUTE_STORAGE_KEY = 'lar_active_route_v1';
export const ADMIN_TAB_STORAGE_KEY = 'lar_admin_active_tab_v1';
export const AGENT_TAB_STORAGE_KEY = 'lar_agent_active_tab_v1';
export const HOME_FILTER_STORAGE_KEY = 'lar_home_filter_v1';

const VALID_ROUTES: readonly PersistedAppRoute[] = [
  'home',
  'my-rides',
  'history',
  'profile',
  'driver-dashboard',
  'agent-dashboard',
  'admin-dashboard',
  'support',
  'driver-joining',
];

let allowVerifyDriverInUrl = false;
let currentTrackedRoute: PersistedAppRoute = 'home';

function isValidRoute(value: string | null | undefined): value is PersistedAppRoute {
  return Boolean(value && VALID_ROUTES.includes(value as PersistedAppRoute));
}

function readRouteFromHash(): PersistedAppRoute | null {
  if (typeof window === 'undefined') return null;
  try {
    const rawHash = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
    return isValidRoute(rawHash) ? rawHash : null;
  } catch {
    return null;
  }
}

function readRouteFromStorage(): PersistedAppRoute | null {
  if (typeof window === 'undefined') return null;
  try {
    const sessionVal = window.sessionStorage.getItem(ROUTE_STORAGE_KEY);
    if (isValidRoute(sessionVal)) return sessionVal;
  } catch {
    // Ignore sessionStorage errors
  }
  try {
    const localVal = window.localStorage.getItem(ROUTE_STORAGE_KEY);
    if (isValidRoute(localVal)) return localVal;
  } catch {
    // Ignore localStorage errors
  }
  return null;
}

export function readInitialPersistedRoute(sessions: {
  hasAdmin: boolean;
  hasAgent: boolean;
  hasDriver: boolean;
}): PersistedAppRoute {
  const rawRoute = readRouteFromHash() ?? readRouteFromStorage();

  let resolved: PersistedAppRoute;
  if (rawRoute) {
    if (rawRoute === 'admin-dashboard' && !sessions.hasAdmin) {
      resolved = 'home';
    } else if (rawRoute === 'agent-dashboard' && !sessions.hasAgent) {
      resolved = 'home';
    } else if (rawRoute === 'driver-dashboard' && !sessions.hasDriver) {
      resolved = 'profile';
    } else {
      resolved = rawRoute;
    }
  } else if (sessions.hasAdmin) {
    resolved = 'admin-dashboard';
  } else {
    resolved = 'home';
  }

  currentTrackedRoute = resolved;
  return resolved;
}

export function setAllowVerifyDriverInUrl(allow: boolean): void {
  allowVerifyDriverInUrl = allow;
}

export function stripVerifyDriverParamFromUrl(routeForHash?: PersistedAppRoute): void {
  if (typeof window === 'undefined' || !window.history) return;
  const targetRoute = routeForHash ?? currentTrackedRoute;
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('verify_driver');
    const desiredHash = targetRoute === 'home' ? '' : `#${targetRoute}`;
    const nextUrl = `${url.pathname}${url.search}${desiredHash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(window.history.state, '', nextUrl);
    }
  } catch {
    // Ignore restricted history API errors
  }
}

export function savePersistedRoute(route: PersistedAppRoute, syncUrl = true): void {
  currentTrackedRoute = route;
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(ROUTE_STORAGE_KEY, route);
  } catch {
    // Ignore sessionStorage errors
  }
  try {
    window.localStorage.setItem(ROUTE_STORAGE_KEY, route);
  } catch {
    // Ignore localStorage errors
  }

  if (syncUrl && !allowVerifyDriverInUrl) {
    stripVerifyDriverParamFromUrl(route);
  }
}

/**
 * Called immediately after programmatic or hardware history navigation (`popstate`)
 * so `history.go(-n)` can never re-introduce a stale `?verify_driver=...` param
 * or desync the URL hash from the active screen.
 */
export function enforceCleanUrlIfNeeded(): void {
  if (allowVerifyDriverInUrl) return;
  stripVerifyDriverParamFromUrl(currentTrackedRoute);
}

export function readPersistedTab<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const sessionVal = window.sessionStorage.getItem(key);
    if (sessionVal && allowed.includes(sessionVal as T)) {
      return sessionVal as T;
    }
  } catch {
    // Ignore sessionStorage errors
  }
  try {
    const localVal = window.localStorage.getItem(key);
    if (localVal && allowed.includes(localVal as T)) {
      return localVal as T;
    }
  } catch {
    // Ignore localStorage errors
  }
  return fallback;
}

export function savePersistedTab(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Ignore sessionStorage errors
  }
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore localStorage errors
  }
}
