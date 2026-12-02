import { resolveApiUrl } from './apiBaseUrl';
import { authenticatedFetch } from './authenticatedFetch';

const unsupportedUrls = new Set();
const checkedPublicUrls = new Set();
const publicChannels = new Map();
const authChannels = new Map();

const isUnsupportedStatus = (status) => status === 404 || status === 405 || status === 501;

const dispatchToSubscriber = (handlers, eventName, payload) => {
  const specific = handlers?.[eventName];
  if (typeof specific === 'function') specific(payload);
  const catchAll = handlers?.['*'];
  if (typeof catchAll === 'function') catchAll(eventName, payload);
};

const parseEventPayload = (rawData) => {
  if (!rawData) return {};
  try {
    return JSON.parse(rawData);
  } catch {
    return { raw: rawData };
  }
};

const startSubscriberFallback = (subscriber) => {
  if (subscriber.closed || subscriber.fallbackTimer || typeof subscriber.fallbackPoll !== 'function') return;
  const intervalMs = Math.max(10000, Number(subscriber.fallbackIntervalMs) || 25000);
  subscriber.fallbackTimer = window.setInterval(() => {
    if (subscriber.closed) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    subscriber.fallbackPoll();
  }, intervalMs);
};

const stopSubscriberFallback = (subscriber) => {
  if (subscriber.fallbackTimer) {
    window.clearInterval(subscriber.fallbackTimer);
    subscriber.fallbackTimer = null;
  }
};

const markChannelUnsupported = (channel, url) => {
  unsupportedUrls.add(url);
  channel.unsupported = true;
  channel.closeTransport();
  channel.subscribers.forEach((sub) => startSubscriberFallback(sub));
};

const dispatchChannelEvent = (channel, eventName, rawData) => {
  const payload = parseEventPayload(rawData);
  channel.subscribers.forEach((sub) => {
    if (!sub.closed) dispatchToSubscriber(sub.handlers, eventName, payload);
  });
};

const attachPublicListener = (channel, eventName) => {
  if (!channel.source || channel.boundEvents.has(eventName)) return;
  channel.boundEvents.add(eventName);
  channel.source.addEventListener(eventName, (event) => {
    dispatchChannelEvent(channel, eventName, event.data);
  });
};

const createPublicChannel = (url) => {
  const channel = {
    url,
    subscribers: new Set(),
    boundEvents: new Set(),
    source: null,
    reconnectTimer: null,
    retryAttempt: 0,
    hasOpened: false,
    probingUnsupported: false,
    unsupported: unsupportedUrls.has(url),
    closeTransport() {
      if (channel.reconnectTimer) {
        window.clearTimeout(channel.reconnectTimer);
        channel.reconnectTimer = null;
      }
      if (channel.source) {
        channel.source.close();
        channel.source = null;
      }
      channel.boundEvents.clear();
    },
    async connect() {
      if (channel.unsupported || channel.subscribers.size === 0 || channel.source || channel.probingUnsupported) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      if (!checkedPublicUrls.has(url)) {
        channel.probingUnsupported = true;
        try {
          const probeRes = await fetch(url, { method: 'HEAD', credentials: 'include' });
          if (isUnsupportedStatus(probeRes.status)) {
            markChannelUnsupported(channel, url);
            channel.probingUnsupported = false;
            return;
          }
          checkedPublicUrls.add(url);
        } catch {
          // Network error — allow EventSource / backoff below to manage reconnect
        }
        channel.probingUnsupported = false;
        if (channel.unsupported || channel.subscribers.size === 0 || channel.source) return;
      }

      const source = new EventSource(url, { withCredentials: true });
      channel.source = source;
      channel.hasOpened = false;
      channel.boundEvents.clear();

      source.onopen = () => {
        channel.hasOpened = true;
        channel.retryAttempt = 0;
        channel.subscribers.forEach((sub) => stopSubscriberFallback(sub));
      };

      const eventNames = new Set(['message', 'connected']);
      channel.subscribers.forEach((sub) => {
        Object.keys(sub.handlers || {}).forEach((name) => {
          if (name !== '*') eventNames.add(name);
        });
      });
      eventNames.forEach((name) => attachPublicListener(channel, name));

      source.onerror = async () => {
        channel.closeTransport();
        if (channel.subscribers.size === 0 || channel.unsupported) return;

        // If the stream never opened, probe once via HEAD to detect 404/405/501 and stop looping.
        if (!channel.hasOpened && !channel.probingUnsupported) {
          channel.probingUnsupported = true;
          try {
            const probeRes = await fetch(url, { method: 'HEAD', credentials: 'include' });
            if (isUnsupportedStatus(probeRes.status)) {
              markChannelUnsupported(channel, url);
              channel.probingUnsupported = false;
              return;
            }
          } catch {
            // Network/CORS error — fall back to backoff retry below
          }
          channel.probingUnsupported = false;
        }

        if (channel.subscribers.size === 0 || channel.unsupported || channel.reconnectTimer) return;
        const delayMs = Math.min(30000, 4000 * 2 ** Math.min(channel.retryAttempt, 3));
        channel.retryAttempt += 1;
        channel.reconnectTimer = window.setTimeout(() => {
          channel.reconnectTimer = null;
          channel.connect();
        }, delayMs);
      };
    },
    onOnline() {
      if (!channel.unsupported && !channel.source && channel.subscribers.size > 0) {
        channel.retryAttempt = 0;
        channel.connect();
      }
    },
  };

  window.addEventListener('online', channel.onOnline);
  return channel;
};

/**
 * Subscribe to a shared public SSE stream per endpoint, with automatic 404 detection
 * and optional polling fallback when the active backend doesn't expose SSE yet.
 */
export const subscribePublicSse = (path, handlers = {}, options = {}) => {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }

  const url = resolveApiUrl(path);
  let channel = publicChannels.get(url);
  if (!channel) {
    channel = createPublicChannel(url);
    publicChannels.set(url, channel);
  }

  const subscriber = {
    handlers,
    fallbackPoll: options?.fallbackPoll,
    fallbackIntervalMs: options?.fallbackIntervalMs,
    fallbackTimer: null,
    closed: false,
  };
  channel.subscribers.add(subscriber);

  if (channel.unsupported || unsupportedUrls.has(url)) {
    channel.unsupported = true;
    startSubscriberFallback(subscriber);
  } else {
    Object.keys(handlers || {}).forEach((name) => {
      if (name !== '*') attachPublicListener(channel, name);
    });
    if (!channel.source && !channel.reconnectTimer) {
      channel.connect();
    }
  }

  return () => {
    subscriber.closed = true;
    stopSubscriberFallback(subscriber);
    channel.subscribers.delete(subscriber);
    if (channel.subscribers.size === 0) {
      window.removeEventListener('online', channel.onOnline);
      channel.closeTransport();
      publicChannels.delete(url);
    }
  };
};

const createAuthChannel = (url) => {
  const channel = {
    url,
    subscribers: new Set(),
    controller: null,
    reconnectTimer: null,
    retryAttempt: 0,
    connecting: false,
    unsupported: unsupportedUrls.has(url),
    closeTransport() {
      if (channel.reconnectTimer) {
        window.clearTimeout(channel.reconnectTimer);
        channel.reconnectTimer = null;
      }
      if (channel.controller) {
        channel.controller.abort();
        channel.controller = null;
      }
      channel.connecting = false;
    },
    scheduleReconnect() {
      if (channel.unsupported || channel.subscribers.size === 0 || channel.reconnectTimer) return;
      const delayMs = Math.min(30000, 3000 * 2 ** Math.min(channel.retryAttempt, 3));
      channel.retryAttempt += 1;
      channel.reconnectTimer = window.setTimeout(() => {
        channel.reconnectTimer = null;
        channel.connect();
      }, delayMs);
    },
    async connect() {
      if (channel.unsupported || channel.subscribers.size === 0 || channel.connecting) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      channel.connecting = true;
      const controller = new AbortController();
      channel.controller = controller;

      try {
        const response = await authenticatedFetch(url, {
          method: 'GET',
          headers: { Accept: 'text/event-stream' },
          signal: controller.signal,
        });

        if (isUnsupportedStatus(response.status)) {
          markChannelUnsupported(channel, url);
          return;
        }

        if (response.status === 401 || response.status === 403) {
          channel.closeTransport();
          return;
        }

        if (!response.ok || !response.body) {
          channel.connecting = false;
          channel.scheduleReconnect();
          return;
        }

        channel.retryAttempt = 0;
        channel.subscribers.forEach((sub) => stopSubscriberFallback(sub));

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (channel.subscribers.size > 0 && !controller.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let boundaryIndex = buffer.indexOf('\n\n');
          while (boundaryIndex !== -1) {
            const frame = buffer.slice(0, boundaryIndex);
            buffer = buffer.slice(boundaryIndex + 2);

            let eventName = 'message';
            const dataLines = [];
            frame.split('\n').forEach((line) => {
              const clean = line.replace(/\r$/, '');
              if (!clean || clean.startsWith(':')) return;
              if (clean.startsWith('event:')) {
                eventName = clean.slice(6).trim();
              } else if (clean.startsWith('data:')) {
                dataLines.push(clean.slice(5).trim());
              }
            });

            if (dataLines.length > 0) {
              dispatchChannelEvent(channel, eventName, dataLines.join('\n'));
            }

            boundaryIndex = buffer.indexOf('\n\n');
          }
        }

        channel.connecting = false;
        if (channel.subscribers.size > 0 && !controller.signal.aborted) {
          channel.scheduleReconnect();
        }
      } catch (err) {
        channel.connecting = false;
        if (channel.subscribers.size > 0 && err?.name !== 'AbortError') {
          channel.scheduleReconnect();
        }
      }
    },
    onOnline() {
      if (!channel.unsupported && channel.subscribers.size > 0) {
        if (channel.reconnectTimer) {
          window.clearTimeout(channel.reconnectTimer);
          channel.reconnectTimer = null;
        }
        channel.retryAttempt = 0;
        channel.connect();
      }
    },
  };

  window.addEventListener('online', channel.onOnline);
  return channel;
};

/**
 * Subscribe to a shared authenticated SSE stream via fetch + ReadableStream,
 * stopping immediately on 404/405/501 and engaging optional polling fallback.
 */
export const subscribeAuthenticatedSse = (path, handlers = {}, options = {}) => {
  if (typeof window === 'undefined') return () => {};

  const url = resolveApiUrl(path);
  let channel = authChannels.get(url);
  if (!channel) {
    channel = createAuthChannel(url);
    authChannels.set(url, channel);
  }

  const subscriber = {
    handlers,
    fallbackPoll: options?.fallbackPoll,
    fallbackIntervalMs: options?.fallbackIntervalMs,
    fallbackTimer: null,
    closed: false,
  };
  channel.subscribers.add(subscriber);

  if (channel.unsupported || unsupportedUrls.has(url)) {
    channel.unsupported = true;
    startSubscriberFallback(subscriber);
  } else if (!channel.connecting && !channel.reconnectTimer) {
    channel.connect();
  }

  return () => {
    subscriber.closed = true;
    stopSubscriberFallback(subscriber);
    channel.subscribers.delete(subscriber);
    if (channel.subscribers.size === 0) {
      window.removeEventListener('online', channel.onOnline);
      channel.closeTransport();
      authChannels.delete(url);
    }
  };
};
