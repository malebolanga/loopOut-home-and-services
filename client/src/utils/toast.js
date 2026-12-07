const TOAST_EVENT = 'loopout:toast';

const inferVariant = (message) => {
  const text = String(message || '').toLowerCase();
  if (
    /fail|error|could not|unable|cannot|missing|please |invalid|denied|already booked|not found|required/.test(
      text,
    )
  ) {
    return 'error';
  }
  if (/success|copied|published|saved|approved|updated|sent|confirmed|referred|completed/.test(text)) {
    return 'success';
  }
  return 'info';
};

export function showToast(message, variant) {
  const text = String(message ?? '').trim();
  if (!text) return;
  const resolvedVariant = variant || inferVariant(text);
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(
      new CustomEvent(TOAST_EVENT, {
        detail: {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          message: text,
          variant: resolvedVariant,
        },
      }),
    );
  }
}

export const TOAST_EVENT_NAME = TOAST_EVENT;
