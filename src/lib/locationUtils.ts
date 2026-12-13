export const GPS_HIGH_ACCURACY_TIMEOUT_MS = 15000;
export const GPS_WEAK_ACCURACY_THRESHOLD_M = 150;
export const GPS_WATCH_REFINE_MS = 5000;

export const GPS_UNAVAILABLE_MESSAGE =
  'تعذّر تحديد موقعك بدقة، تأكد من تفعيل الموقع أو حرّك الدبوس على الخريطة';

export interface GeolocationLike {
  getCurrentPosition: (
    successCallback: PositionCallback,
    errorCallback?: PositionErrorCallback | null,
    options?: PositionOptions
  ) => void;
  watchPosition: (
    successCallback: PositionCallback,
    errorCallback?: PositionErrorCallback | null,
    options?: PositionOptions
  ) => number;
  clearWatch: (watchId: number) => void;
}

export interface AccurateGpsResult {
  lat: number;
  lng: number;
  accuracy: number;
  refined: boolean;
  isWeakAccuracy: boolean;
}

export type GoogleMapsParseResult =
  | {
      ok: true;
      lat: number;
      lng: number;
      source: 'google_maps_pin' | 'google_maps_url' | 'coordinates';
    }
  | {
      ok: false;
      lat?: undefined;
      lng?: undefined;
      isShortLink?: boolean;
      shortUrl?: string;
      error: string;
    };

export function isValidCoordinatePair(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    typeof lng === 'number' &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

/**
 * Captures genuine high-accuracy GPS coordinates with zero hardcoded fallback guesses:
 * 1) Calls `getCurrentPosition` with `{ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }`.
 * 2) If initial accuracy is weak (> 150m), runs `watchPosition` for up to 5 seconds to lock
 *    onto the sharpest available reading, then immediately clears the watch.
 * 3) Rejects with `GPS_UNAVAILABLE_MESSAGE` on failure/denial/timeout.
 */
export function captureAccurateGpsPosition(options?: {
  signal?: AbortSignal;
  geolocation?: GeolocationLike | null;
  refineTimeoutMs?: number;
}): Promise<AccurateGpsResult> {
  const geo =
    options?.geolocation !== undefined
      ? options.geolocation
      : typeof navigator !== 'undefined' && navigator.geolocation
      ? navigator.geolocation
      : null;

  if (!geo) {
    return Promise.reject(new Error(GPS_UNAVAILABLE_MESSAGE));
  }

  if (options?.signal?.aborted) {
    return Promise.reject(new Error('GPS_ABORTED'));
  }

  const refineTimeoutMs = options?.refineTimeoutMs ?? GPS_WATCH_REFINE_MS;

  return new Promise<AccurateGpsResult>((resolve, reject) => {
    let settled = false;
    let watchId: number | null = null;
    let refineTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (watchId !== null) {
        try {
          geo.clearWatch(watchId);
        } catch {
          // Ignore clearWatch errors
        }
        watchId = null;
      }
      if (refineTimer !== null) {
        clearTimeout(refineTimer);
        refineTimer = null;
      }
      options?.signal?.removeEventListener('abort', onAbort);
    };

    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message));
    };

    const succeed = (result: AccurateGpsResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const onAbort = () => {
      fail('GPS_ABORTED');
    };

    options?.signal?.addEventListener('abort', onAbort, { once: true });

    const geoOptions: PositionOptions = {
      enableHighAccuracy: true,
      timeout: GPS_HIGH_ACCURACY_TIMEOUT_MS,
      maximumAge: 0,
    };

    geo.getCurrentPosition(
      (firstPos) => {
        if (settled) return;
        const firstLat = firstPos?.coords?.latitude;
        const firstLng = firstPos?.coords?.longitude;
        if (!isValidCoordinatePair(firstLat, firstLng)) {
          fail(GPS_UNAVAILABLE_MESSAGE);
          return;
        }

        const firstAccuracy =
          typeof firstPos.coords.accuracy === 'number' &&
          Number.isFinite(firstPos.coords.accuracy) &&
          firstPos.coords.accuracy >= 0
            ? firstPos.coords.accuracy
            : Infinity;

        if (firstAccuracy <= GPS_WEAK_ACCURACY_THRESHOLD_M) {
          succeed({
            lat: firstLat,
            lng: firstLng,
            accuracy: firstAccuracy,
            refined: false,
            isWeakAccuracy: false,
          });
          return;
        }

        // Accuracy > 150m: refine briefly via watchPosition (max 5 seconds)
        let best = {
          lat: firstLat,
          lng: firstLng,
          accuracy: firstAccuracy,
        };

        const finishRefine = () => {
          succeed({
            lat: best.lat,
            lng: best.lng,
            accuracy: best.accuracy,
            refined: true,
            isWeakAccuracy: best.accuracy > GPS_WEAK_ACCURACY_THRESHOLD_M,
          });
        };

        if (typeof geo.watchPosition !== 'function') {
          finishRefine();
          return;
        }

        refineTimer = setTimeout(finishRefine, refineTimeoutMs);

        try {
          watchId = geo.watchPosition(
            (watchPos) => {
              if (settled) return;
              const wLat = watchPos?.coords?.latitude;
              const wLng = watchPos?.coords?.longitude;
              if (!isValidCoordinatePair(wLat, wLng)) return;

              const wAcc =
                typeof watchPos.coords.accuracy === 'number' &&
                Number.isFinite(watchPos.coords.accuracy) &&
                watchPos.coords.accuracy >= 0
                  ? watchPos.coords.accuracy
                  : Infinity;

              if (wAcc < best.accuracy) {
                best = { lat: wLat, lng: wLng, accuracy: wAcc };
              }

              if (wAcc <= GPS_WEAK_ACCURACY_THRESHOLD_M) {
                finishRefine();
              }
            },
            () => {
              // On transient watch errors, immediately keep best real reading captured
              finishRefine();
            },
            geoOptions
          );
        } catch {
          finishRefine();
        }
      },
      () => {
        fail(GPS_UNAVAILABLE_MESSAGE);
      },
      geoOptions
    );
  });
}

function normalizeDigitsAndCommas(value: string): string {
  return value
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/\u060C/g, ',')
    .trim();
}

function safeDecodeUrl(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function tryBuildCoords(
  latStr: string | undefined,
  lngStr: string | undefined,
  source: 'google_maps_pin' | 'google_maps_url' | 'coordinates'
): GoogleMapsParseResult | null {
  if (!latStr || !lngStr) return null;
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!isValidCoordinatePair(lat, lng)) return null;
  return { ok: true, lat, lng, source };
}

/**
 * Parses Google Maps links (`maps.google.com`, `google.com/maps`, `!3d..!4d..`, `@lat,lng`,
 * `?q=lat,lng`, `?ll=`, `?query=`, `geo:lat,lng`) as well as direct `lat,lng` coordinates.
 */
export function parseGoogleMapsLocationInput(rawInput: string): GoogleMapsParseResult {
  const normalized = normalizeDigitsAndCommas(rawInput || '');
  if (!normalized) {
    return {
      ok: false,
      error: 'أدخل رابط Google Maps أو الإحداثيات مثل: 31.1107, 30.9388',
    };
  }

  const urlMatch = normalized.match(/https?:\/\/[^\s"'<>]+/i);
  const candidate = urlMatch ? urlMatch[0] : normalized;
  const decodedCandidate = safeDecodeUrl(candidate);
  const variants = candidate === decodedCandidate ? [candidate] : [decodedCandidate, candidate];

  for (const text of variants) {
    // 1. Exact Google Maps pin marker (!3dLAT!4dLNG) — prefer last occurrence
    const pinMatches = Array.from(
      text.matchAll(/!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/g)
    );
    if (pinMatches.length > 0) {
      const lastPin = pinMatches[pinMatches.length - 1];
      const parsed = tryBuildCoords(lastPin[1], lastPin[2], 'google_maps_pin');
      if (parsed) return parsed;
    }

    // 2. Query parameters: q=, query=, ll=, center=, sll=, destination=, origin=
    const queryParamMatch = text.match(
      /[?&#](?:q|query|ll|center|sll|destination|origin)=(?:loc:)?\s*\+?(-?\d{1,3}(?:\.\d+)?)\s*(?:,|%2C|\+|\s)\s*\+?(-?\d{1,3}(?:\.\d+)?)/i
    );
    if (queryParamMatch) {
      const parsed = tryBuildCoords(queryParamMatch[1], queryParamMatch[2], 'google_maps_url');
      if (parsed) return parsed;
    }

    // 3. Google Maps viewport/place @lat,lng
    const atMatch = text.match(
      /@\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)(?:[,/?#zZ\s]|$)/
    );
    if (atMatch) {
      const parsed = tryBuildCoords(atMatch[1], atMatch[2], 'google_maps_url');
      if (parsed) return parsed;
    }

    // 4. Google Maps path coordinates: /maps/search/lat,lng or /maps/place/lat,lng or /maps/dir/.../lat,lng
    const pathMatch = text.match(
      /\/maps\/(?:search|place|dir)\/(?:[^/]*\/)*\+?(-?\d{1,3}(?:\.\d+)?)\s*,\s*\+?(-?\d{1,3}(?:\.\d+)?)(?:[/?#,\s]|$)/i
    );
    if (pathMatch) {
      const parsed = tryBuildCoords(pathMatch[1], pathMatch[2], 'google_maps_url');
      if (parsed) return parsed;
    }

    // 5. geo: URI
    const geoMatch = text.match(/geo:\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/i);
    if (geoMatch) {
      const parsed = tryBuildCoords(geoMatch[1], geoMatch[2], 'coordinates');
      if (parsed) return parsed;
    }
  }

  // 6. Direct `lat, lng` (with decimal points to avoid matching phone or street numbers)
  const commaCoordMatch = normalized.match(
    /(?:^|[\s(])\+?\s*(-?\d{1,2}\.\d+)\s*[,;]\s*\+?\s*(-?\d{1,3}\.\d+)(?:$|[\s)])/
  );
  if (commaCoordMatch) {
    const parsed = tryBuildCoords(commaCoordMatch[1], commaCoordMatch[2], 'coordinates');
    if (parsed) return parsed;
  }

  const spaceCoordMatch = normalized.match(
    /(?:^|[\s(])\+?\s*(-?\d{1,2}\.\d{2,})\s+\+?\s*(-?\d{1,3}\.\d{2,})(?:$|[\s)])/
  );
  if (spaceCoordMatch) {
    const parsed = tryBuildCoords(spaceCoordMatch[1], spaceCoordMatch[2], 'coordinates');
    if (parsed) return parsed;
  }

  // 7. Short Google Maps URLs (goo.gl/maps or maps.app.goo.gl)
  const shortMatch = normalized.match(
    /(?:https?:\/\/)?(?:www\.)?(?:goo\.gl\/maps|maps\.app\.goo\.gl)\/[^\s"'<>]+/i
  );
  if (shortMatch) {
    const rawShort = shortMatch[0];
    const shortUrl = /^https?:\/\//i.test(rawShort) ? rawShort : `https://${rawShort}`;
    return {
      ok: false,
      isShortLink: true,
      shortUrl,
      error:
        'الرابط المختصر (goo.gl) لا يحتوي على الإحداثيات مباشرة — افتحه في Google Maps وانسخ الرابط الكامل من المتصفح أو انسخ الإحداثيات (مثل: 31.1107, 30.9388).',
    };
  }

  return {
    ok: false,
    error:
      'تعذّر قراءة الإحداثيات — الصق رابط Google Maps كامل أو إحداثيات بصيغة: 31.1107, 30.9388',
  };
}

/**
 * Attempts direct coordinate extraction first; if given a short `goo.gl/maps` / `maps.app.goo.gl`
 * URL, briefly tries following redirect in case CORS permits it, otherwise guides user clearly.
 */
export async function resolveGoogleMapsLocationInput(
  rawInput: string,
  fetchImpl: typeof fetch | undefined = typeof fetch !== 'undefined' ? fetch : undefined
): Promise<GoogleMapsParseResult> {
  const direct = parseGoogleMapsLocationInput(rawInput);
  if (direct.ok || !direct.isShortLink || !direct.shortUrl || !fetchImpl) {
    return direct;
  }

  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 2500) : null;
    const res = await fetchImpl(direct.shortUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller?.signal,
    });
    if (timer) clearTimeout(timer);
    if (res?.url && res.url !== direct.shortUrl) {
      const expanded = parseGoogleMapsLocationInput(res.url);
      if (expanded.ok) return expanded;
    }
  } catch {
    // Expected in browser due to CORS on goo.gl / maps.app.goo.gl short links
  }

  return direct;
}
