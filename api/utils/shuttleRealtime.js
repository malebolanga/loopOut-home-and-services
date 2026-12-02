const publicClients = new Set();
const userClients = new Map();

const writeSseFrame = (res, eventName, payload) => {
  if (!res || res.writableEnded || res.destroyed) return false;
  try {
    res.write(`event: ${eventName}\n`);
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
    if (typeof res.flush === 'function') res.flush();
    return true;
  } catch {
    return false;
  }
};

const setupSseStream = (req, res, onDisconnect) => {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(': connected\n\n');
  if (typeof res.flush === 'function') res.flush();

  const heartbeat = setInterval(() => {
    if (res.writableEnded || res.destroyed) {
      clearInterval(heartbeat);
      onDisconnect?.();
      return;
    }
    try {
      res.write(': keepalive\n\n');
      if (typeof res.flush === 'function') res.flush();
    } catch {
      clearInterval(heartbeat);
      onDisconnect?.();
    }
  }, 25000);
  heartbeat.unref?.();

  const cleanup = () => {
    clearInterval(heartbeat);
    onDisconnect?.();
  };
  req.on('close', cleanup);
  res.on('close', cleanup);
};

export const subscribePublicShuttleStream = (req, res) => {
  if (req.method === 'HEAD') {
    res.status(200).end();
    return;
  }
  publicClients.add(res);
  setupSseStream(req, res, () => {
    publicClients.delete(res);
  });
  writeSseFrame(res, 'connected', { scope: 'public', at: new Date().toISOString() });
};

export const subscribeUserShuttleStream = (req, res) => {
  if (req.method === 'HEAD') {
    res.status(200).end();
    return;
  }
  const userId = String(req.user?.id || '');
  if (!userId) {
    res.status(401).end();
    return;
  }
  if (!userClients.has(userId)) {
    userClients.set(userId, new Set());
  }
  const sockets = userClients.get(userId);
  sockets.add(res);

  setupSseStream(req, res, () => {
    const active = userClients.get(userId);
    if (!active) return;
    active.delete(res);
    if (active.size === 0) {
      userClients.delete(userId);
    }
  });
  writeSseFrame(res, 'connected', { scope: 'user', userId, at: new Date().toISOString() });
};

export const emitPublicShuttleEvent = (eventName, payload = {}) => {
  const data = { ...payload, emittedAt: new Date().toISOString() };
  for (const res of [...publicClients]) {
    if (!writeSseFrame(res, eventName, data)) {
      publicClients.delete(res);
    }
  }
};

export const emitUserShuttleEvent = (userIds, eventName, payload = {}) => {
  const uniqueIds = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).map((id) => String(id || '')).filter(Boolean))];
  if (!uniqueIds.length) return;
  const data = { ...payload, emittedAt: new Date().toISOString() };

  for (const userId of uniqueIds) {
    const sockets = userClients.get(userId);
    if (!sockets?.size) continue;
    for (const res of [...sockets]) {
      if (!writeSseFrame(res, eventName, data)) {
        sockets.delete(res);
      }
    }
    if (sockets.size === 0) {
      userClients.delete(userId);
    }
  }
};
