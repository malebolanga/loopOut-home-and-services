export function normalizeRuralFeatureDetails(details, features) {
  if (!Array.isArray(details) || !Array.isArray(features)) return [];
  const seen = new Set();
  return details.filter(detail => {
    if (!detail || !features.includes(detail.feature) || seen.has(detail.feature)) return false;
    seen.add(detail.feature);
    return true;
  }).map(detail => ({
    feature: detail.feature,
    description: String(detail.description || '').trim().slice(0, 500),
    photos: Array.isArray(detail.photos) ? detail.photos.filter(url => typeof url === 'string' && url.length <= 2048 && /^(https?:\/\/|\/)/i.test(url)).slice(0, 12) : [],
  }));
}
