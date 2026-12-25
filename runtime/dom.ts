/**
 * pagina/runtime/dom.ts — the pagina-owned DOM host runtime (pagina:dom).
 *
 * SOURCE: faber-web/runtime/dom.ts copied + adapted (web-surface-import U2,
 * web-import-u2-pagina-dom-runtime-bindings; DELIVERY.md §U2 + §5.2). The
 * runtime symbols (`webDom*`) are KEPT (the documented host-binding
 * contract — the bindings/ts.toml routes map pagina:dom.X → webDomX, and the
 * harness assemblies bind the DOM_NS const over these). The one forced
 * adaptation: the snapshot node type `WebDomNodus` → `WebDomNode` with the
 * `identitas` field → `identity` (the en genus `DomNode` + the English-
 * first identity field, §5.2 — matches the Stage 5 U0 kernel rename).
 * faber-web's consumers stay frozen on the la `identitas` spelling (C1 —
 * the la runtime is untouched); this file is the en-lane adaptation.
 *
 * The type names mirror the en Faber genera: Scope → WebDomScope, Element →
 * WebDomElement (opaque), DomNode → WebDomNode, DomEvent → WebDomEvent,
 * FrameState → WebDomFrameState, ResizeState → WebDomResizeState,
 * KeyboardState → WebDomKeyboardState, PointerState → WebDomPointerState,
 * FocusState → WebDomFocusState, PointerLockState → WebDomPointerLockState,
 * Subscription → WebDomSubscription, SubmitOptions → WebDomSubmitOptions,
 * FetchRequest → WebDomFetchRequest, FetchResponse → WebDomFetchResponse —
 * verified mechanically by tests/contract-test.ts (the en-adjusted plain-
 * text cross-check of src/dom.fab ↔ bindings/ts.toml ↔ this runtime).
 */

export type WebDomScope = {
  readonly root: ParentNode;
  readonly selector: string;
  readonly dispose?: () => void;
};
export type WebDomElement = Element;
export type WebDomNode = {
  readonly identity: string;
  readonly tag: string;
  readonly namespace: string;
  readonly local: string;
};
export type WebDomEvent = Event;
export type WebDomSubscription = { readonly id: number; readonly dispose: () => void };
export type WebDomEventHandler = (event: WebDomEvent) => void;
export type WebDomAction = {
  identity: string;
  kind: string;
  key: string;
  value: string;
  checked: boolean;
};
export type WebDomActionHandler = (action: WebDomAction) => void;
export type WebDomHashHandler = (hash: string) => void;
export type WebDomScrollHandler = () => void;
export type WebDomElementHandler = (element: WebDomElement) => void;
export type WebDomWsMessageHandler = (payload: string) => void;
export type WebDomWsStatusHandler = (status: string) => void;
export type WebDomInputHandler = (element: WebDomElement, value: string) => void;
export type WebDomSubmitHandler = (form: WebDomElement) => void;
export type WebDomFrameState = {
  readonly frame: number;
  readonly time_ms: number;
  readonly delta_ms: number;
};
export type WebDomResizeState = {
  readonly width: number;
  readonly height: number;
  readonly device_pixel_ratio: number;
};
export type WebDomKeyboardState = {
  readonly kind: string;
  readonly key: string;
  readonly code: string;
  readonly repeat: boolean;
  readonly alt: boolean;
  readonly ctrl: boolean;
  readonly shift: boolean;
  readonly meta: boolean;
};
export type WebDomPointerState = {
  readonly kind: string;
  readonly x: number;
  readonly y: number;
  readonly movement_x: number;
  readonly movement_y: number;
  readonly button: number;
  readonly primary: boolean;
};
export type WebDomFocusState = {
  readonly focused: boolean;
};
export type WebDomPointerLockState = {
  readonly supported: boolean;
  readonly locked: boolean;
  readonly denied: boolean;
  readonly target_matches: boolean;
};
export type WebDomFrameHandler = (state: WebDomFrameState) => void;
export type WebDomResizeHandler = (state: WebDomResizeState) => void;
export type WebDomKeyboardHandler = (state: WebDomKeyboardState) => void;
export type WebDomPointerHandler = (state: WebDomPointerState) => void;
export type WebDomFocusHandler = (state: WebDomFocusState) => void;
export type WebDomPointerLockHandler = (state: WebDomPointerLockState) => void;

export class WebDomSubmitOptions {
  readonly prevent_default?: boolean;
}

export type WebDomFetchRequest = {
  readonly url: string;
  readonly method?: string;
  readonly body?: string | null;
  readonly headers?: Record<string, string>;
};

export type WebDomFetchResponse = {
  readonly status: number;
  readonly ok: boolean;
  readonly body: string;
};

export type WebDomFetchResult =
  | { readonly ok: true; readonly value: WebDomFetchResponse }
  | { readonly ok: false; readonly error: string };

const WS_READY_STATE_OPEN = 1;

type WebSocketLike = {
  readonly readyState: number;
  readonly OPEN?: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener?: (type: string, listener: (event: unknown) => void) => void;
  removeEventListener?: (type: string, listener: (event: unknown) => void) => void;
  onopen?: ((event: unknown) => void) | null;
  onmessage?: ((event: unknown) => void) | null;
  onerror?: ((event: unknown) => void) | null;
  onclose?: ((event: unknown) => void) | null;
};

type WebSocketConstructorLike = {
  new (url: string): WebSocketLike;
  readonly OPEN?: number;
};

type ActiveWebSocket = {
  readonly id: number;
  readonly socket: WebSocketLike;
  readonly onStatus: WebDomWsStatusHandler;
  readonly detach: () => void;
  readonly unregisterScope: () => void;
  closed: boolean;
};

let nextSubscriptionId = 1;
const activeSubscriptions = new Map<number, () => void>();
let nextWsHandleId = 1;
const activeWebSockets = new Map<number, ActiveWebSocket>();
const scopeCleanups = new WeakMap<WebDomScope, Set<() => void>>();
const disposedScopes = new WeakSet<WebDomScope>();

export function webDomScope(selector: string, root: ParentNode = document): WebDomScope {
  const scopedRoot = selector.length === 0 ? root : scopedRequire(root, selector);
  const scope: WebDomScope = {
    root: scopedRoot,
    selector,
    dispose: () => webDomScopeDispose(scope),
  };
  return scope;
}

export function webDomQuery(scope: WebDomScope, selector: string): WebDomElement | null {
  return scope.root.querySelector(selector);
}

export function webDomRequire(scope: WebDomScope, selector: string): WebDomElement {
  return scopedRequire(scope.root, selector);
}

export function webDomAll(scope: WebDomScope, selector: string): WebDomElement[] {
  return Array.from(scope.root.querySelectorAll(selector));
}

export function webDomSnapshot(scope: WebDomScope | null): WebDomNode[] | null {
  if (scope === null) {
    return null;
  }
  return Array.from(scope.root.querySelectorAll("[data-pagina]")).map((el) => ({
    identity: el.getAttribute("data-pagina") ?? "",
    tag: el.tagName.toLowerCase(),
    // Canonical identity pair: DOM namespaceURI + localName, case-preserved.
    // "" = HTML default (namespaceURI absent/null); local keeps SVG camel-case
    // names (foreignObject) intact so hydration can distinguish them.
    namespace: el.namespaceURI ?? "",
    local: el.localName,
  }));
}

export function webDomTextSet(element: WebDomElement, value: string): void {
  element.textContent = value;
}

export function webDomAttrSet(element: WebDomElement, name: string, value: string): void {
  element.setAttribute(name, value);
}

export function webDomAttrRemove(element: WebDomElement, name: string): void {
  element.removeAttribute(name);
}

export function webDomClassAdd(element: WebDomElement, className: string): void {
  element.classList.add(className);
}

export function webDomClassRemove(element: WebDomElement, className: string): void {
  element.classList.remove(className);
}

export function webDomClassToggle(element: WebDomElement, className: string): void {
  element.classList.toggle(className);
}

export function webDomOn(
  element: WebDomElement,
  eventName: string,
  handler: WebDomEventHandler,
): WebDomSubscription {
  element.addEventListener(eventName, handler);
  return rememberSubscription(() => element.removeEventListener(eventName, handler));
}

export function webDomUnsubscribe(subscription: WebDomSubscription): void {
  const dispose = activeSubscriptions.get(subscription.id) ?? subscription.dispose;
  activeSubscriptions.delete(subscription.id);
  dispose();
}

export function webDomValue(element: WebDomElement): string {
  return elementWithValue(element).value;
}

export function webDomValueSet(element: WebDomElement, value: string): void {
  elementWithValue(element).value = value;
}

export function webDomOnInput(
  element: WebDomElement,
  handler: WebDomInputHandler,
): WebDomSubscription {
  return webDomOn(element, "input", () => handler(element, webDomValue(element)));
}

export function webDomOnSubmit(
  form: WebDomElement,
  options: WebDomSubmitOptions,
  handler: WebDomSubmitHandler,
): WebDomSubscription {
  return webDomOn(form, "submit", (event) => {
    if (options.prevent_default !== false) {
      event.preventDefault();
    }
    handler(form);
  });
}

export function webDomOnFrame(handler: WebDomFrameHandler): WebDomSubscription {
  let active = true;
  let frame = 0;
  let previousTime: number | null = null;
  let requestId = 0;
  const step = (time: number): void => {
    if (!active) {
      return;
    }
    const delta = previousTime === null ? 0 : time - previousTime;
    previousTime = time;
    frame += 1;
    handler({ frame, time_ms: time, delta_ms: delta });
    requestId = requestAnimationFrame(step);
  };
  requestId = requestAnimationFrame(step);
  return rememberSubscription(() => {
    active = false;
    cancelAnimationFrame(requestId);
  });
}

export function webDomOnResize(handler: WebDomResizeHandler): WebDomSubscription {
  const emit = (): void => handler(currentResizeState());
  window.addEventListener("resize", emit);
  emit();
  return rememberSubscription(() => window.removeEventListener("resize", emit));
}

export function webDomOnKeyboard(
  element: WebDomElement,
  eventName: string,
  handler: WebDomKeyboardHandler,
): WebDomSubscription {
  // Listen on the bound element (scoped) and on window so drive/apps receive
  // keys without requiring the bound element to hold DOM focus first.
  // Boolean key state is idempotent under double-fire when both targets see
  // the same event (focused element + bubble to window).
  const wrapped = (event: Event): void => {
    handler(keyboardState(event));
  };
  element.addEventListener(eventName, wrapped);
  const win = typeof globalThis !== "undefined" ? globalThis.window : undefined;
  const alsoWindow =
    win !== undefined &&
    typeof win.addEventListener === "function" &&
    (element as unknown) !== win;
  if (alsoWindow) {
    win.addEventListener(eventName, wrapped);
  }
  return rememberSubscription(() => {
    element.removeEventListener(eventName, wrapped);
    if (alsoWindow) {
      win.removeEventListener(eventName, wrapped);
    }
  });
}

export function webDomOnPointer(
  element: WebDomElement,
  eventName: string,
  handler: WebDomPointerHandler,
): WebDomSubscription {
  return webDomOn(element, eventName, (event) => handler(pointerState(event)));
}

export function webDomOnFocus(
  element: WebDomElement,
  eventName: string,
  handler: WebDomFocusHandler,
): WebDomSubscription {
  // Focus state here means "the document has focus", which is also what
  // decides whether window-level keyboard events can arrive. Mirror
  // on_keyboard and listen on window as well, so a subscriber tracks the
  // window gaining and losing focus without the bound element ever holding
  // DOM focus. Emit once at subscribe, as on_resize does; otherwise the
  // subscriber keeps an unfocused default that no event will correct.
  const emit = (): void => handler({ focused: document.hasFocus() });
  element.addEventListener(eventName, emit);
  const win = typeof globalThis !== "undefined" ? globalThis.window : undefined;
  const alsoWindow =
    win !== undefined &&
    typeof win.addEventListener === "function" &&
    (element as unknown) !== win;
  if (alsoWindow) {
    win.addEventListener(eventName, emit);
  }
  emit();
  return rememberSubscription(() => {
    element.removeEventListener(eventName, emit);
    if (alsoWindow) {
      win.removeEventListener(eventName, emit);
    }
  });
}

export function webDomPointerLockState(element: WebDomElement): WebDomPointerLockState {
  return pointerLockState(element, false);
}

export function webDomRequestPointerLock(element: WebDomElement): WebDomPointerLockState {
  const request = element.requestPointerLock;
  if (typeof request !== "function") {
    return pointerLockState(element, true);
  }
  try {
    const result = request.call(element) as Promise<void> | void;
    if (result !== undefined && typeof result.catch === "function") {
      result.catch(() => undefined);
    }
  } catch {
    return pointerLockState(element, true);
  }
  return pointerLockState(element, false);
}

export function webDomExitPointerLock(): WebDomPointerLockState {
  const exit = document.exitPointerLock;
  if (typeof exit !== "function") {
    return {
      supported: false,
      locked: false,
      denied: false,
      target_matches: false,
    };
  }
  exit.call(document);
  return {
    supported: true,
    locked: document.pointerLockElement !== null,
    denied: false,
    target_matches: false,
  };
}

export function webDomOnPointerLock(
  element: WebDomElement,
  handler: WebDomPointerLockHandler,
): WebDomSubscription {
  const emit = (): void => handler(pointerLockState(element, false));
  document.addEventListener("pointerlockchange", emit);
  document.addEventListener("pointerlockerror", emit);
  emit();
  return rememberSubscription(() => {
    document.removeEventListener("pointerlockchange", emit);
    document.removeEventListener("pointerlockerror", emit);
  });
}

export function webDomHtmlSet(element: WebDomElement, html: string): void {
  // Remember focus by data-pagina identity so a re-render does not drop it.
  const active = element.ownerDocument.activeElement;
  const identity = active !== null && element.contains(active) ? active.getAttribute("data-pagina") : null;
  const field = active as HTMLInputElement | null;
  const start = identity !== null && typeof field?.selectionStart === "number" ? field.selectionStart : null;
  const end = identity !== null && typeof field?.selectionEnd === "number" ? field.selectionEnd : null;
  element.innerHTML = html;
  if (identity === null) {
    return;
  }
  const next = Array.from(element.querySelectorAll("[data-pagina]")).find(
    (el) => el.getAttribute("data-pagina") === identity,
  );
  if (next instanceof HTMLElement) {
    next.focus();
    if (start !== null && end !== null && "setSelectionRange" in next) {
      try {
        (next as HTMLInputElement).setSelectionRange(start, end);
      } catch {
        // Not every input type supports a selection (checkbox, number).
      }
    }
  }
}

export function webDomOnAction(
  root: WebDomElement,
  eventName: string,
  handler: WebDomActionHandler,
): WebDomSubscription {
  const listener = (event: Event): void => {
    const target = event.target instanceof Element ? event.target : null;
    const marked = target?.closest("[data-pagina]") ?? null;
    if (marked === null || !root.contains(marked)) {
      return;
    }
    const field = marked as Partial<HTMLInputElement>;
    handler({
      identity: marked.getAttribute("data-pagina") ?? "",
      kind: event.type,
      key: (event as KeyboardEvent).key ?? "",
      value: typeof field.value === "string" ? field.value : "",
      checked: field.checked === true,
    });
  };
  // Capture phase so non-bubbling events (focus, blur) reach the root too.
  root.addEventListener(eventName, listener, true);
  return rememberSubscription(() => root.removeEventListener(eventName, listener, true));
}

export function webDomFocus(element: WebDomElement): void {
  if (element instanceof HTMLElement) {
    element.focus();
  }
}

export function webDomLocationHash(): string {
  return globalThis.location?.hash ?? "";
}

export function webDomOnHash(handler: WebDomHashHandler): WebDomSubscription {
  const listener = (): void => handler(webDomLocationHash());
  globalThis.addEventListener("hashchange", listener);
  return rememberSubscription(() => globalThis.removeEventListener("hashchange", listener));
}

export function webDomAttrGet(element: WebDomElement, name: string): string {
  return element.getAttribute(name) ?? "";
}

export function webDomTextGet(element: WebDomElement): string {
  return element.textContent ?? "";
}

export function webDomStyleSet(element: WebDomElement, property: string, value: string): void {
  if ("style" in element) {
    (element as HTMLElement).style.setProperty(property, value);
  }
}

export function webDomDocumentElement(): WebDomElement {
  return (typeof document === "undefined" ? null : (document.documentElement ?? null)) as WebDomElement;
}

export function webDomBody(): WebDomElement {
  return (typeof document === "undefined" ? null : (document.body ?? null)) as WebDomElement;
}

export function webDomParentElement(element: WebDomElement): WebDomElement | null {
  return element.parentElement;
}

export function webDomQueryAllIn(element: WebDomElement, selector: string): WebDomElement[] {
  return Array.from(element.querySelectorAll(selector));
}

export function webDomRectTop(element: WebDomElement): number {
  return element.getBoundingClientRect().top;
}

export function webDomViewportHeight(): number {
  if (typeof window === "undefined" || typeof window.innerHeight !== "number") {
    return 0;
  }
  return window.innerHeight;
}

export function webDomPrefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)")?.matches === true;
}

export function webDomOnScroll(handler: WebDomScrollHandler): WebDomSubscription {
  const listener = (): void => handler();
  window.addEventListener("scroll", listener, { passive: true });
  return rememberSubscription(() => window.removeEventListener("scroll", listener));
}

export function webDomOnIntersect(
  element: WebDomElement,
  threshold: number,
  rootMargin: string,
  once: boolean,
  handler: WebDomElementHandler,
): WebDomSubscription {
  if (typeof IntersectionObserver !== "function") {
    handler(element);
    return rememberSubscription(() => {});
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) {
          continue;
        }
        handler(entry.target);
        if (once) {
          observer.unobserve(entry.target);
        }
      }
    },
    { threshold, rootMargin },
  );
  observer.observe(element);
  return rememberSubscription(() => observer.disconnect());
}

export function webDomStorageGet(key: string): string {
  try {
    return window.localStorage?.getItem(key) ?? "";
  } catch {
    return "";
  }
}

export function webDomStorageSet(key: string, value: string): void {
  try {
    window.localStorage?.setItem(key, value);
  } catch {
    // Ignore storage quota or restricted-context failures.
  }
}

export function webDomNavigate(url: string): void {
  window.location.assign(url);
}

export function webDomHiddenSet(element: WebDomElement, hidden: boolean): void {
  if ("hidden" in element) {
    (element as HTMLElement).hidden = hidden;
  } else if (hidden) {
    element.setAttribute("hidden", "");
  } else {
    element.removeAttribute("hidden");
  }
}

/**
 * Tear down a scope and run all cleanups registered on it (such as active
 * WebSocket connections). Idempotent.
 */
export function webDomScopeDispose(scope: WebDomScope): void {
  disposedScopes.add(scope);
  const cleanups = scopeCleanups.get(scope);
  if (cleanups === undefined) {
    return;
  }
  scopeCleanups.delete(scope);
  let firstError: unknown;
  let hasError = false;
  for (const cleanup of Array.from(cleanups)) {
    try {
      cleanup();
    } catch (err) {
      if (!hasError) {
        firstError = err;
        hasError = true;
      }
    }
  }
  if (hasError) {
    throw firstError;
  }
}

/**
 * Open a WebSocket connection bound to `scope`, returning a positive handle ID
 * (or 0 when `WebSocket` is unavailable, construction throws, or `scope` has
 * already been disposed).
 *
 * Status strings emitted to `onStatus`:
 *   - "connecting" — socket constructed and awaiting handshake
 *   - "open"       — socket entered OPEN state
 *   - "error"      — socket errored, failed to construct, or WebSocket is absent
 *   - "closed"     — socket closed cleanly or via scope teardown / ws_close
 */
export function webDomWsConnect(
  scope: WebDomScope,
  url: string,
  onMessage: WebDomWsMessageHandler,
  onStatus: WebDomWsStatusHandler,
): number {
  if (disposedScopes.has(scope)) {
    onStatus("closed");
    return 0;
  }
  const WsCtor = typeof globalThis !== "undefined"
    ? (globalThis as unknown as { WebSocket?: WebSocketConstructorLike }).WebSocket
    : undefined;
  if (typeof WsCtor !== "function") {
    onStatus("error");
    return 0;
  }
  let socket: WebSocketLike;
  try {
    socket = new WsCtor(url);
  } catch {
    onStatus("error");
    return 0;
  }

  const id = nextWsHandleId;
  nextWsHandleId += 1;

  const scopeCleanup = (): void => {
    webDomWsClose(id);
  };
  let cleanups = scopeCleanups.get(scope);
  if (cleanups === undefined) {
    cleanups = new Set<() => void>();
    scopeCleanups.set(scope, cleanups);
  }
  cleanups.add(scopeCleanup);

  const record: ActiveWebSocket = {
    id,
    socket,
    onStatus,
    detach: () => {},
    unregisterScope: () => {
      scopeCleanups.get(scope)?.delete(scopeCleanup);
    },
    closed: false,
  };

  const handleOpen = (): void => {
    if (record.closed) {
      return;
    }
    onStatus("open");
  };
  const handleMessage = (event: unknown): void => {
    if (record.closed) {
      return;
    }
    const raw = (event as { data?: unknown } | null | undefined)?.data;
    onMessage(decodeWsPayload(raw));
  };
  const handleError = (): void => {
    if (record.closed) {
      return;
    }
    onStatus("error");
  };
  const handleClose = (): void => {
    if (record.closed) {
      return;
    }
    finalizeWebSocket(record, false);
    onStatus("closed");
  };

  let detach: () => void;
  if (typeof socket.addEventListener === "function") {
    socket.addEventListener("open", handleOpen);
    socket.addEventListener("message", handleMessage);
    socket.addEventListener("error", handleError);
    socket.addEventListener("close", handleClose);
    detach = (): void => {
      socket.removeEventListener?.("open", handleOpen);
      socket.removeEventListener?.("message", handleMessage);
      socket.removeEventListener?.("error", handleError);
      socket.removeEventListener?.("close", handleClose);
    };
  } else {
    socket.onopen = handleOpen;
    socket.onmessage = handleMessage;
    socket.onerror = handleError;
    socket.onclose = handleClose;
    detach = (): void => {
      if (socket.onopen === handleOpen) socket.onopen = null;
      if (socket.onmessage === handleMessage) socket.onmessage = null;
      if (socket.onerror === handleError) socket.onerror = null;
      if (socket.onclose === handleClose) socket.onclose = null;
    };
  }

  (record as { detach: () => void }).detach = detach;
  activeWebSockets.set(id, record);
  onStatus("connecting");
  return id;
}

/**
 * Send a text payload on an open WebSocket handle. Returns false cleanly when
 * the handle is unknown/closed or the socket is not in OPEN state, never
 * throwing.
 */
export function webDomWsSend(handle: number, payload: string): boolean {
  const record = activeWebSockets.get(handle);
  if (record === undefined || record.closed) {
    return false;
  }
  const openState = typeof record.socket.OPEN === "number" ? record.socket.OPEN : WS_READY_STATE_OPEN;
  if (record.socket.readyState !== openState) {
    return false;
  }
  try {
    record.socket.send(payload);
    return true;
  } catch {
    return false;
  }
}

/**
 * Idempotently close a WebSocket handle, unregister it, remove its handlers,
 * and report "closed" status without double-firing.
 */
export function webDomWsClose(handle: number): void {
  const record = activeWebSockets.get(handle);
  if (record === undefined || record.closed) {
    return;
  }
  finalizeWebSocket(record, true);
  record.onStatus("closed");
}

export function webDomPreventDefault(event: WebDomEvent): WebDomEvent {
  event.preventDefault();
  return event;
}

export async function webDomFetchText(request: WebDomFetchRequest): Promise<WebDomFetchResult> {
  try {
    const response = await fetch(request.url, {
      method: request.method ?? "GET",
      body: request.body ?? undefined,
      headers: request.headers,
    });
    return {
      ok: true,
      value: {
        status: response.status,
        ok: response.ok,
        body: await response.text(),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function finalizeWebSocket(record: ActiveWebSocket, closeSocket: boolean): void {
  if (record.closed) {
    return;
  }
  record.closed = true;
  activeWebSockets.delete(record.id);
  record.unregisterScope();
  record.detach();
  if (closeSocket) {
    try {
      record.socket.close();
    } catch {
      // Ignore close errors during teardown or already-closing sockets.
    }
  }
}

function decodeWsPayload(data: unknown): string {
  if (typeof data === "string") {
    return data;
  }
  if (data === null || data === undefined) {
    return "";
  }
  if (typeof ArrayBuffer !== "undefined" && data instanceof ArrayBuffer && typeof TextDecoder === "function") {
    return new TextDecoder().decode(data);
  }
  return String(data);
}

function scopedRequire(root: ParentNode, selector: string): Element {
  const element = root.querySelector(selector);
  if (element === null) {
    throw new Error(`pagina:dom required selector not found: ${selector}`);
  }
  return element;
}

function rememberSubscription(dispose: () => void): WebDomSubscription {
  const id = nextSubscriptionId;
  nextSubscriptionId += 1;
  activeSubscriptions.set(id, dispose);
  return { id, dispose };
}

function currentResizeState(): WebDomResizeState {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    device_pixel_ratio: window.devicePixelRatio,
  };
}

function keyboardState(event: WebDomEvent): WebDomKeyboardState {
  const keyEvent = event as KeyboardEvent;
  return {
    kind: event.type,
    key: keyEvent.key ?? "",
    code: keyEvent.code ?? "",
    repeat: keyEvent.repeat ?? false,
    alt: keyEvent.altKey ?? false,
    ctrl: keyEvent.ctrlKey ?? false,
    shift: keyEvent.shiftKey ?? false,
    meta: keyEvent.metaKey ?? false,
  };
}

function pointerState(event: WebDomEvent): WebDomPointerState {
  const pointerEvent = event as PointerEvent;
  return {
    kind: event.type,
    x: pointerEvent.clientX ?? 0,
    y: pointerEvent.clientY ?? 0,
    movement_x: pointerEvent.movementX ?? 0,
    movement_y: pointerEvent.movementY ?? 0,
    button: pointerEvent.button ?? 0,
    primary: pointerEvent.isPrimary ?? false,
  };
}

function pointerLockState(element: WebDomElement, denied: boolean): WebDomPointerLockState {
  const supported = typeof element.requestPointerLock === "function"
    && typeof document.exitPointerLock === "function";
  const lockedElement = document.pointerLockElement;
  return {
    supported,
    locked: lockedElement !== null,
    denied,
    target_matches: lockedElement === element,
  };
}

function elementWithValue(element: WebDomElement): HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  if ("value" in element) {
    return element as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  }
  throw new Error("pagina:dom element has no value property");
}
