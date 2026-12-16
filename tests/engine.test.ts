import test from 'node:test';
import assert from 'node:assert/strict';
import { NotificationDispatcher } from '../src/notifications/dispatcher.ts';
import { runNotificationAndGateSuite } from '../src/notifications/selfTest.ts';
import {
  ClientPresence,
  FallbackLogEntry,
  NotificationPayload,
  RenderedNotification,
} from '../src/notifications/types.ts';

test('Twsila Notification Engine & Registration Gate Core Suite', async (t) => {
  const results = await runNotificationAndGateSuite();
  for (const res of results) {
    await t.test(res.name, () => {
      assert.equal(res.passed, true, res.detail);
    });
  }
});

test('Timer-driven integration: 10s bid coalescing, 8s captain burst, 3s counter-offer debounce, and P0/P1 SMS escalation using mock timers', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const startNow = 1_700_100_000_000;
  t.mock.timers.setTime(startNow);

  const inApp: RenderedNotification[] = [];
  const pushes: Array<{ payload: NotificationPayload; rendered: RenderedNotification }> = [];
  const fallbacks: FallbackLogEntry[] = [];

  let presence: ClientPresence = {
    user_id: 'rider-1',
    active_route: null,
    app_state: 'background',
    locale: 'ar',
  };

  const dispatcher = new NotificationDispatcher({
    now: () => Date.now(),
    getPresence: () => presence,
    adapters: {
      sendInApp: (_p, r) => {
        inApp.push(r);
      },
      sendPush: (payload, rendered) => {
        pushes.push({ payload, rendered });
      },
      sendAdminAlert: () => {},
      sendSmsOrWhatsApp: () => {},
      onEscalationLogged: (entry) => fallbacks.push(entry),
    },
  });

  // 1. Rapid bidding coalescing (10s window, min_fare + count in Arabic)
  await dispatcher.dispatch({
    event_id: 'BID-1',
    trigger: 'ride.bid.received',
    service_type: 'ride',
    target_role: 'sender_rider',
    target_user_id: 'rider-1',
    state_version: 1,
    priority: 'P2',
    channels: ['in_app', 'push'],
    dedupe_key: 'bid-1',
    collapse_key: 'offers_ORD-50',
    ttl_seconds: 300,
    deep_link: 'twsila://order/ORD-50/offers',
    locale: 'ar',
    created_at: new Date().toISOString(),
    variables: { order_id: 'ORD-50', fare: 55, captain_name: 'أحمد' },
    metadata: { order_id: 'ORD-50', fare: 55 },
  });

  await dispatcher.dispatch({
    event_id: 'BID-2',
    trigger: 'ride.bid.received',
    service_type: 'ride',
    target_role: 'sender_rider',
    target_user_id: 'rider-1',
    state_version: 1,
    priority: 'P2',
    channels: ['in_app', 'push'],
    dedupe_key: 'bid-2',
    collapse_key: 'offers_ORD-50',
    ttl_seconds: 300,
    deep_link: 'twsila://order/ORD-50/offers',
    locale: 'ar',
    created_at: new Date().toISOString(),
    variables: { order_id: 'ORD-50', fare: 40, captain_name: 'محمود' },
    metadata: { order_id: 'ORD-50', fare: 40 },
  });

  const tickAndFlush = async (ms: number) => {
    t.mock.timers.tick(ms);
    await Promise.resolve();
    await Promise.resolve();
  };

  assert.equal(pushes.length, 0, 'Push must wait 10s before coalesced emission');
  await tickAndFlush(10_000);
  assert.equal(pushes.length, 1, 'Expected single coalesced push after 10s');
  assert.match(pushes[0].rendered.body, /لديك 2 عروض جديدة بدءاً من 40 ج\.م/);

  // 2. Counter-offer 3s debounce settles on final fare (65 EGP)
  const beforeCounterPushes = pushes.length;
  await dispatcher.dispatch({
    event_id: 'CNT-1',
    trigger: 'ride.bid.counter_updated',
    service_type: 'ride',
    target_role: 'sender_rider',
    target_user_id: 'rider-1',
    state_version: 1,
    priority: 'P2',
    channels: ['in_app', 'push'],
    dedupe_key: 'cnt-1',
    ttl_seconds: 300,
    deep_link: 'twsila://order/ORD-50/offers',
    locale: 'ar',
    created_at: new Date().toISOString(),
    variables: { order_id: 'ORD-50', actor_id: 'rider-1', fare: 50 },
    metadata: { order_id: 'ORD-50', actor_id: 'rider-1', fare: 50 },
  });
  await tickAndFlush(1_500);
  await dispatcher.dispatch({
    event_id: 'CNT-2',
    trigger: 'ride.bid.counter_updated',
    service_type: 'ride',
    target_role: 'sender_rider',
    target_user_id: 'rider-1',
    state_version: 1,
    priority: 'P2',
    channels: ['in_app', 'push'],
    dedupe_key: 'cnt-2',
    ttl_seconds: 300,
    deep_link: 'twsila://order/ORD-50/offers',
    locale: 'ar',
    created_at: new Date().toISOString(),
    variables: { order_id: 'ORD-50', actor_id: 'rider-1', fare: 65 },
    metadata: { order_id: 'ORD-50', actor_id: 'rider-1', fare: 65 },
  });
  await tickAndFlush(2_000);
  assert.equal(pushes.length, beforeCounterPushes, 'Debounce timer should still be pending at 2s');
  await tickAndFlush(1_100);
  assert.equal(pushes.length, beforeCounterPushes + 1, 'Debounced counter offer should emit once');
  assert.match(pushes[pushes.length - 1].rendered.body, /65/);

  // 3. Captain 8s burst coalescing
  const beforeBurstPushes = pushes.length;
  for (let i = 1; i <= 4; i++) {
    await dispatcher.dispatch({
      event_id: `CAP-M-${i}`,
      trigger: 'captain.request.matched',
      service_type: 'ride',
      target_role: 'captain',
      target_user_id: 'drv-1',
      state_version: 1,
      priority: 'P1',
      channels: ['in_app', 'push'],
      dedupe_key: `cap-m-${i}`,
      ttl_seconds: 180,
      deep_link: `twsila://driver/requests/ORD-${i}`,
      locale: 'ar',
      created_at: new Date().toISOString(),
      variables: { order_id: `ORD-${i}`, zone_name: 'دسوق', fare: 30, distance_km: 3, service_label: 'مشوار', cod_indicator: 'كاش' },
      metadata: { order_id: `ORD-${i}`, zone_name: 'دسوق' },
    });
  }
  assert.equal(pushes.length, beforeBurstPushes + 1, 'Only immediate first match push before 8s flush');
  await tickAndFlush(8_000);
  assert.equal(pushes.length, beforeBurstPushes + 2, 'Expected batched burst summary after 8s');
  assert.match(pushes[pushes.length - 1].rendered.body, /3 طلبات جديدة قريبة في دسوق/);

  // 4. Unacked P0 escalates to WhatsApp at 15s; unacked offline P1 escalates to SMS at 30s
  presence = { user_id: 'owner', active_route: null, app_state: 'offline', locale: 'ar' };
  await dispatcher.dispatch({
    event_id: 'SOS-LIVE-1',
    trigger: 'admin.sos.triggered',
    service_type: 'ride',
    target_role: 'admin',
    target_user_id: 'owner',
    state_version: 1,
    priority: 'P0',
    channels: ['in_app', 'push', 'admin_alert'],
    dedupe_key: 'sos-live-1',
    ttl_seconds: 86400,
    deep_link: 'twsila://admin/sos/INC-77',
    locale: 'ar',
    created_at: new Date().toISOString(),
    variables: { incident_id: 'INC-77', order_id: 'ORD-50', passenger_name: 'سارة', captain_name: 'أحمد', plate_number: '123' },
    metadata: { incident_id: 'INC-77' },
  });

  await dispatcher.dispatch({
    event_id: 'OTP-LIVE-1',
    trigger: 'delivery.otp_required',
    service_type: 'delivery',
    target_role: 'recipient',
    target_user_id: 'rec-99',
    state_version: 2,
    priority: 'P1',
    channels: ['in_app', 'push'],
    dedupe_key: 'otp-live-1',
    ttl_seconds: 1800,
    deep_link: 'twsila://delivery/PKG-99/verify',
    locale: 'ar',
    created_at: new Date().toISOString(),
    variables: { order_id: 'PKG-99', captain_name: 'مصطفى', otp_code: '4829', dropoff_area: 'سخا', cod_amount: 350 },
    metadata: { order_id: 'PKG-99' },
  });

  await tickAndFlush(15_000);
  assert.equal(fallbacks.length, 1, 'P0 must escalate at 15s');
  assert.equal(fallbacks[0].eventId, 'SOS-LIVE-1');
  assert.equal(fallbacks[0].channel, 'whatsapp');

  await tickAndFlush(15_000);
  assert.equal(fallbacks.length, 2, 'Designated offline P1 must escalate at 30s');
  assert.equal(fallbacks[1].eventId, 'OTP-LIVE-1');
  assert.equal(fallbacks[1].channel, 'sms');

  dispatcher.dispose();
});

test('Kafr El-Sheikh Smart Search fuzzy Arabic matching & strict Motorcycle < Tuk-Tuk < Car fare ordering', async () => {
  const {
    searchLocalKfsPlaces,
    calculateKfsPlacesDistance,
    calculateTieredInDriveFare,
    reverseGeocodeKfs,
    fetchOsrmRoute,
    isWithinKafrElSheikh,
  } = await import('../src/data/kfsPlaces.ts');

  const uniMatches = searchLocalKfsPlaces('جامعه كفر الشيخ');
  assert.ok(uniMatches.some((p) => p.id === 'kfs_uni'), 'Expected جامعة كفر الشيخ match with ه/ة normalization');

  const baltimMatches = searchLocalKfsPlaces('مصيف بلطم');
  assert.ok(baltimMatches.some((p) => p.id === 'baltim_resort'), 'Expected مصيف بلطيم fuzzy match');

  const sidiMatches = searchLocalKfsPlaces('سيدى سالم');
  assert.ok(sidiMatches.some((p) => p.id === 'sidi_salem_city'), 'Expected سيدي سالم match with ى/ي normalization');

  const requiredVillages = [
    ['تقسيم 4', 'kfs_taqseem4'],
    ['محلة دياى', 'desouk_mahalet_diyay'],
    ['برمبال', 'metobas_birimbal'],
    ['منيه المرشد', 'metobas_meniet_morshed'],
    ['السحايت', 'kfs_sahayt'],
    ['كفر المرازقه', 'qellin_kafr_marazqa'],
    ['ابشان', 'biela_abshan'],
    ['القنطره', 'kfs_qantara'],
    ['ميت علوان', 'kfs_meet_alwan'],
  ] as const;

  for (const [query, expectedId] of requiredVillages) {
    const matches = searchLocalKfsPlaces(query);
    assert.ok(
      matches.some((m) => m.id === expectedId),
      `Expected local dataset match for ${query} (${expectedId})`
    );
  }

  for (const km of [2.0, 5.5, 16.0, 32.0]) {
    const moto = calculateTieredInDriveFare(km, 'motorcycle');
    const toktok = calculateTieredInDriveFare(km, 'toktok');
    const car = calculateTieredInDriveFare(km, 'car');
    assert.ok(moto < toktok && toktok < car, `Expected moto (${moto}) < toktok (${toktok}) < car (${car}) at ${km}km`);
  }

  const est = calculateKfsPlacesDistance(uniMatches[0], baltimMatches[0]);
  assert.ok(est.distanceKm > 25 && est.estimatedMinutes >= 30);

  assert.equal(isWithinKafrElSheikh(31.1107, 30.9388), true);
  assert.equal(isWithinKafrElSheikh(30.0444, 31.2357), false); // Cairo outside KFS

  // Verify reverseGeocodeKfs and fetchOsrmRoute produce clean Arabic & Haversine fallback when network unavailable
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error('offline test mock');
  }) as typeof fetch;

  try {
    const arimounGps = await reverseGeocodeKfs(31.138, 30.902, 'gps');
    assert.ok(/[\u0600-\u06FF]/.test(arimounGps.name), 'Expected clean Arabic label');
    assert.ok(!/unnamed/i.test(arimounGps.name), 'Must never emit Unnamed Road');
    assert.ok(!/31\.138/.test(arimounGps.name), 'Must never leak raw coordinates');

    // Al-Hamoul village GPS accuracy (must resolve to Hamoul village, NEVER Kafr El Sheikh city or admin boilerplate)
    const hamoulArabGps = await reverseGeocodeKfs(31.2985, 31.138, 'gps');
    assert.equal(hamoulArabGps.centerId, 'hamoul');
    assert.equal(hamoulArabGps.name, 'حامول العرب');
    assert.ok(!/مركز|محافظة|مصر/.test(hamoulArabGps.name));

    const fallbackRoute = await fetchOsrmRoute(uniMatches[0], baltimMatches[0]);
    assert.equal(fallbackRoute.source, 'haversine');
    assert.equal(fallbackRoute.distanceKm, est.distanceKm);
    assert.equal(fallbackRoute.geometry.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Free-text manual location resolution & Al-Hamoul comprehensive village coverage', async () => {
  const {
    searchLocalKfsPlaces,
    resolveCustomTypedLocation,
    calculateKfsPlacesDistance,
    calculateTieredInDriveFare,
  } = await import('../src/data/kfsPlaces.ts');

  const hamoulVillages = [
    ['حامول العرب', 'hamoul_arab'],
    ['الزعفران', 'hamoul_zaafaran'],
    ['تيرة', 'hamoul_tira'],
    ['المناوفة', 'hamoul_manawfa'],
    ['البنائين', 'hamoul_banain'],
    ['الكفر الشرقي', 'hamoul_kafr_sharqi'],
    ['كوم الحجر', 'hamoul_kom_hagar'],
    ['الأبعادية', 'hamoul_abadia'],
    ['السحايت', 'hamoul_sahayt'],
    ['التفتيش', 'hamoul_taftish'],
    ['أبو سكين', 'hamoul_abu_sekeen'],
    ['الخاشعة', 'hamoul_khashaa'],
  ] as const;

  for (const [query, expectedId] of hamoulVillages) {
    const hits = searchLocalKfsPlaces(query, 5);
    assert.ok(
      hits.some((h) => h.id === expectedId),
      `Expected Al-Hamoul village ${query} (${expectedId}) in dataset`
    );
  }

  // 1. Custom combined entry: "الحامول - حامول العرب"
  const customHamoulArab = resolveCustomTypedLocation('الحامول - حامول العرب');
  assert.ok(customHamoulArab);
  assert.equal(customHamoulArab.centerId, 'hamoul');
  assert.equal(customHamoulArab.name, 'الحامول - حامول العرب');
  assert.equal(customHamoulArab.isCustomAddress, true);
  assert.ok(Math.abs(customHamoulArab.lat - 31.2985) < 0.001);

  // 2. Shared village name scoped by center: "الحامول - السحايت" resolves to hamoul, not kfs_city
  const customHamoulSahayt = resolveCustomTypedLocation('الحامول - السحايت');
  assert.ok(customHamoulSahayt);
  assert.equal(customHamoulSahayt.centerId, 'hamoul');

  // 3. Unknown street inside known center: "الحامول - شارع المحطة الجديد"
  const unknownStreetInHamoul = resolveCustomTypedLocation('الحامول - شارع المحطة الجديد');
  assert.ok(unknownStreetInHamoul);
  assert.equal(unknownStreetInHamoul.centerId, 'hamoul');
  assert.equal(unknownStreetInHamoul.isCustomAddress, true);

  // 4. Completely arbitrary custom endpoints still resolve and unlock minimum base fare (15-30 EGP)
  const arbPickup = resolveCustomTypedLocation('أمام مخبز النور');
  const arbDropoff = resolveCustomTypedLocation('أول كوبري الترعة', { anchor: arbPickup });
  assert.ok(arbPickup && arbDropoff);
  const est = calculateKfsPlacesDistance(arbPickup, arbDropoff);
  assert.equal(est.distanceKm, 1.5);
  assert.equal(calculateTieredInDriveFare(est.distanceKm, 'motorcycle'), 15);
  assert.equal(calculateTieredInDriveFare(est.distanceKm, 'toktok'), 20);
  assert.equal(calculateTieredInDriveFare(est.distanceKm, 'car'), 30);
});

test('Kafr El Sheikh 10-Center SVG Vector Engine & Strict Captain Proximity Dispatch', async () => {
  const {
    KFS_ADMIN_CENTERS_VECTOR,
    KFS_VECTOR_ZONES,
    getZonesByCenterId,
    evaluateCaptainProximity,
  } = await import('../src/data/kfsVectorZones.ts');

  // 1. All 10 real administrative centers present with non-empty village/zone lists
  assert.equal(KFS_ADMIN_CENTERS_VECTOR.length, 10);
  const expectedCenterIds = [
    'kfs_city',
    'desouk',
    'hamoul',
    'baltim',
    'biela',
    'sidi_salem',
    'qellin',
    'fouah',
    'metobas',
    'riyadh',
  ];
  for (const cid of expectedCenterIds) {
    assert.ok(
      KFS_ADMIN_CENTERS_VECTOR.some((c) => c.center_id === cid),
      `Missing center ${cid} in KFS_ADMIN_CENTERS_VECTOR`
    );
    assert.ok(
      getZonesByCenterId(cid).length >= 2,
      `Expected populated villages/zones for center ${cid}`
    );
  }
  assert.ok(KFS_VECTOR_ZONES.length >= 45);

  const hamoulOrder = {
    id: 'REQ-H1',
    passengerName: 'راكب الحامول',
    passengerRating: 5,
    tripScope: 'internal' as const,
    pickupCenterId: 'hamoul',
    pickupDistrict: 'تيرة',
    pickupLandmark: 'أمام الوحدة الصحية',
    pickupZoneId: 'hamoul_tira',
    pickupLat: 31.224,
    pickupLng: 31.186,
    dropoffCenterId: 'hamoul',
    dropoffDistrict: 'مدينة الحامول',
    dropoffLandmark: 'الموقف',
    vehicleType: 'toktok' as const,
    distanceKm: 10.5,
    estimatedMinutes: 18,
    fairPrice: 35,
    offeredFare: 35,
    notes: '',
    status: 'bidding' as const,
    createdAt: 'الآن',
    isFromPassengerMode: true,
    chatMessages: [],
  };

  const hamoulCaptain = {
    id: 'drv-hamoul',
    name: 'كابتن الحامول',
    phone: '01091234561',
    centerName: 'الحامول',
    vehicleType: 'toktok' as const,
    carModel: 'توكتوك بجاج',
    plateNumber: 'ك ف ح 318',
    carColor: 'أصفر',
    rating: 4.9,
    ratingCount: 100,
    completedTrips: 200,
    walletBalance: 100,
    status: 'active' as const,
    isOnline: true,
    current_zone_id: 'hamoul_arab',
    currentZoneName: 'حامول العرب',
    currentLat: 31.2985,
    currentLng: 31.138,
  };

  const desoukCaptain = {
    ...hamoulCaptain,
    id: 'drv-desouk',
    centerName: 'دسوق',
    current_zone_id: 'desouk_ibrahim',
    currentZoneName: 'ميدان سيدي إبراهيم الدسوقي',
    currentLat: 31.131,
    currentLng: 30.646,
  };

  // Same-center captain (حامول العرب -> تيرة) is ALWAYS eligible
  const sameCenterMatch = evaluateCaptainProximity(hamoulCaptain, hamoulOrder, 10);
  assert.equal(sameCenterMatch.sameCenter, true);
  assert.equal(sameCenterMatch.eligible, true);
  assert.ok(sameCenterMatch.distanceKm > 0);

  // Far captain (دسوق -> تيرة بالحامول > 45 km) is strictly excluded at 5/10/15 km
  const farMatch = evaluateCaptainProximity(desoukCaptain, hamoulOrder, 15);
  assert.equal(farMatch.sameCenter, false);
  assert.equal(farMatch.eligible, false);
  assert.ok(farMatch.distanceKm > 30);

  // Cross-center border proximity respects Admin radius (5 vs 15 km):
  // KFS City center (31.1107, 30.9388) to Al-Riyad center (31.2335, 30.9468) is ~13.7 km
  const riyadhOrder = {
    ...hamoulOrder,
    id: 'REQ-R1',
    pickupCenterId: 'riyadh',
    pickupDistrict: 'الرياض',
    pickupZoneId: 'riyadh_city',
    pickupLat: 31.2335,
    pickupLng: 30.9468,
  };
  const kfsCaptain = {
    ...hamoulCaptain,
    id: 'drv-kfs',
    centerName: 'مدينة كفر الشيخ (العاصمة)',
    current_zone_id: 'kfs_city_center',
    currentZoneName: 'كفر الشيخ (وسط المدينة)',
    currentLat: 31.1107,
    currentLng: 30.9388,
  };

  assert.equal(evaluateCaptainProximity(kfsCaptain, riyadhOrder, 10).eligible, false);
  assert.equal(evaluateCaptainProximity(kfsCaptain, riyadhOrder, 15).eligible, true);
});

test('Supabase config resolution trims env values, supports PUBLISHABLE || ANON fallback, and rejects sb_secret_ keys', async () => {
  const { resolveSupabaseConfig } = await import('../src/lib/supabaseConfig.ts');

  const withPublishable = resolveSupabaseConfig({
    VITE_SUPABASE_URL: '  https://demo-project.supabase.co  ',
    VITE_SUPABASE_PUBLISHABLE_KEY: '  sb_publishable_1234567890abcdef  ',
  });
  assert.equal(withPublishable.isConfigured, true);
  assert.equal(withPublishable.url, 'https://demo-project.supabase.co');
  assert.equal(withPublishable.key, 'sb_publishable_1234567890abcdef');
  assert.equal(withPublishable.configError, null);

  const withAnonFallback = resolveSupabaseConfig({
    VITE_SUPABASE_URL: 'https://demo-project.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: '   ',
    VITE_SUPABASE_ANON_KEY: '  eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9_valid_anon_key  ',
  });
  assert.equal(withAnonFallback.isConfigured, true);
  assert.equal(
    withAnonFallback.key,
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9_valid_anon_key'
  );
  assert.equal(withAnonFallback.configError, null);

  const rejectedSecret = resolveSupabaseConfig({
    VITE_SUPABASE_URL: 'https://demo-project.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_forbidden_server_key_123456',
  });
  assert.equal(rejectedSecret.isConfigured, false);
  assert.equal(rejectedSecret.key, '');
  assert.match(rejectedSecret.configError || '', /sb_secret_/);

  const missingUrl = resolveSupabaseConfig({
    VITE_SUPABASE_URL: '',
    VITE_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9_valid_anon_key',
  });
  assert.equal(missingUrl.isConfigured, false);
  assert.match(missingUrl.configError || '', /VITE_SUPABASE_URL/);

  const { resolveSupabaseEnvWithDefaults } = await import('../src/lib/supabaseConfig.ts');
  const defaults = {
    url: 'https://hwedfwjupohdkizpopib.supabase.co',
    publishableKey: 'sb_publishable_cwv-_et8PcNFFU22gg1u0A_AyX_Viu7',
  };

  const envFirst = resolveSupabaseEnvWithDefaults(
    {
      VITE_SUPABASE_URL: 'https://custom.supabase.co/',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_custom_1234567890abcdef',
    },
    defaults
  );
  assert.equal(envFirst.isConfigured, true);
  assert.equal(envFirst.url, 'https://custom.supabase.co');
  assert.equal(envFirst.key, 'sb_publishable_custom_1234567890abcdef');
  assert.equal(envFirst.configError, null);

  const emptyEnvFallback = resolveSupabaseEnvWithDefaults(
    {
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_PUBLISHABLE_KEY: '',
    },
    defaults
  );
  assert.equal(emptyEnvFallback.isConfigured, true);
  assert.equal(emptyEnvFallback.url, defaults.url);
  assert.equal(emptyEnvFallback.key, defaults.publishableKey);
  assert.equal(emptyEnvFallback.configError, null);

  const partialUrlOnlyFallback = resolveSupabaseEnvWithDefaults(
    {
      VITE_SUPABASE_URL: 'https://hwedfwjupohdkizpopib.supabase.co/',
      VITE_SUPABASE_PUBLISHABLE_KEY: '',
    },
    defaults
  );
  assert.equal(partialUrlOnlyFallback.isConfigured, true);
  assert.equal(partialUrlOnlyFallback.url, defaults.url);
  assert.equal(partialUrlOnlyFallback.key, defaults.publishableKey);
  assert.equal(partialUrlOnlyFallback.configError, null);
});

test('Nominatim reverse geocoding formats concise Arabic locality + abbreviated street ("ش") without governorate/postal/sector/English noise', async () => {
  const { reverseGeocodeKfs, searchFreeLiveKfsPlaces } = await import('../src/data/kfsPlaces.ts');
  const originalFetch = globalThis.fetch;

  try {
    // Case 1: Locality first + "شارع" abbreviated to "ش", strips governorate/country/postal/sector
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          address: {
            road: 'شارع علي بن أبي طالب',
            hamlet: 'عزبة أبو شادي',
            village: 'حامول العرب',
            county: 'مركز الحامول',
            state: 'محافظة كفر الشيخ',
            postcode: '33711',
            country: 'مصر',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const res1 = await reverseGeocodeKfs(31.2985, 31.138, 'gps');
    assert.equal(res1.name, 'ش علي بن أبي طالب');
    assert.equal(res1.centerId, 'hamoul');
    assert.ok(!/محافظة|مصر|33711|مركز/.test(res1.name));

    // Case 2: Plus Code + random ezba + sector number -> village only, Arabic only
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          address: {
            neighbourhood: '7G84+9X',
            hamlet: 'عزبة الكفراوي',
            village: 'حامول العرب',
            state_district: 'القطاع الأول مركز الحامول',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const res2 = await reverseGeocodeKfs(31.2986, 31.1381, 'gps');
    assert.equal(res2.name, 'حامول العرب');
    assert.ok(!res2.name.includes('عزبة'));
    assert.ok(!res2.name.includes('+'));
    assert.ok(!/[A-Za-z]/.test(res2.name));

    // Case 3: English OSM strings must never leak to UI
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          address: {
            road: 'El Geish Street',
            city: 'Kafr El Sheikh',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const res3 = await reverseGeocodeKfs(31.2986, 31.1381, 'gps');
    assert.equal(res3.name, 'حامول العرب');
    assert.ok(!/[A-Za-z]/.test(res3.name));

    // Case 4: Bounded Kafr El-Sheikh Nominatim live search in Arabic
    let requestedUrl = '';
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      requestedUrl = String(input);
      return new Response(
        JSON.stringify([
          {
            place_id: 99123,
            lat: '31.2988',
            lon: '31.1384',
            name: 'شارع علي بن أبي طالب',
            address: {
              road: 'شارع علي بن أبي طالب',
              village: 'حامول العرب',
              county: 'مركز الحامول',
              state: 'محافظة كفر الشيخ',
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const searchHits = await searchFreeLiveKfsPlaces('علي بن ابي طالب');
    assert.match(requestedUrl, /nominatim\.openstreetmap\.org\/search/);
    assert.match(requestedUrl, /accept-language=ar/);
    assert.match(requestedUrl, /countrycodes=eg/);
    assert.match(requestedUrl, /bounded=1/);
    assert.match(requestedUrl, /viewbox=/);
    const liveHit = searchHits.find((h) => h.source === 'nominatim');
    assert.ok(liveHit, 'Expected live Nominatim Arabic suggestion');
    assert.equal(liveHit.name, 'ش علي بن أبي طالب');
    assert.equal(liveHit.subtitle, 'حامول العرب · مركز الحامول');
    assert.ok(!/محافظة|مصر/.test(liveHit.subtitle));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Auth security: PBKDF2 password hashing, verification, and session storage persistence', async () => {
  const {
    formatPbkdf2Record,
    verifyPasswordAgainstRecord,
    saveAuthSessionToStorage,
    loadAuthSessionFromStorage,
    clearAuthSessionStorage,
  } = await import('../src/lib/authSecurity.ts');

  const record = await formatPbkdf2Record('Pass@2026');
  assert.ok(record.salt.length >= 16);
  assert.ok(record.hash.length >= 32);
  assert.ok(record.encoded.startsWith('pbkdf2$'));

  assert.equal(
    await verifyPasswordAgainstRecord('Pass@2026', {
      passwordSalt: record.salt,
      passwordHash: record.hash,
    }),
    true
  );
  assert.equal(
    await verifyPasswordAgainstRecord('Pass@2026', {
      password: record.encoded,
    }),
    true
  );
  assert.equal(
    await verifyPasswordAgainstRecord('WrongPassword', {
      passwordSalt: record.salt,
      passwordHash: record.hash,
    }),
    false
  );
  assert.equal(
    await verifyPasswordAgainstRecord('', {
      passwordSalt: record.salt,
      passwordHash: record.hash,
    }),
    false
  );

  // Mock browser localStorage in Node test runner
  const store = new Map<string, string>();
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    },
  });

  try {
    const sampleSession = {
      isAuthenticated: true,
      role: 'admin' as const,
      accountId: 'STF-10',
      accountStatus: 'approved' as const,
      staff: {
        id: 'STF-10',
        name: 'أحمد عبدالحميد',
        codeOrEmail: '01022628521',
        permission: 'full_admin' as const,
        staffRole: 'admin' as const,
        createdAt: '2026-01-01',
        isOwner: true,
      },
    };
    saveAuthSessionToStorage(sampleSession);
    const loaded = loadAuthSessionFromStorage();
    assert.ok(loaded);
    assert.equal(loaded?.isAuthenticated, true);
    assert.equal(loaded?.staff?.staffRole, 'admin');
    clearAuthSessionStorage();
    assert.equal(loadAuthSessionFromStorage(), null);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: prevStorage,
    });
  }
});

test('Supabase mappers preserve staff roles (admin/operator/isActive) and transfer numbers in settings', async () => {
  const { mapRowToStaff, mapRowToSettings } = await import('../src/lib/supabaseSync.ts');

  const operatorRow = mapRowToStaff({
    id: 'stf-op-1',
    staff_code: '01099887766',
    phone: '01099887766',
    name: 'موظف تشغيل',
    role: 'operator',
    permission: 'orders_and_wallets',
    is_active: true,
    created_at: '2026-01-01T00:00:00.000Z',
  });
  assert.equal(operatorRow.role, 'operator');
  assert.equal(operatorRow.permission, 'orders_and_wallets');
  assert.equal(operatorRow.phone, '01099887766');
  assert.equal(operatorRow.isActive, true);

  const inactiveAdmin = mapRowToStaff({
    id: 'stf-adm-1',
    phone: '01011223344',
    name: 'مدير موقوف',
    role: 'admin',
    permission: 'full_admin',
    is_active: false,
  });
  assert.equal(inactiveAdmin.role, 'admin');
  assert.equal(inactiveAdmin.isActive, false);

  const mappedSettings = mapRowToSettings({
    revenue_model: 'percentage',
    commission_rate: 12,
    vodafone_cash_number: '01055556666',
    instapay_number: '01077778888',
  });
  assert.equal(mappedSettings.commissionRate, 12);
  assert.equal(mappedSettings.vodafoneCashNumber, '01055556666');
  assert.equal(mappedSettings.instapayNumber, '01077778888');
});

test('Supabase error classifier distinguishes transient timeouts/network jitters from fatal auth/RLS errors', async () => {
  const { isTransientSupabaseError, isDeterministicFatalSupabaseError } = await import(
    '../src/lib/supabaseSync.ts'
  );

  // Transient network/slowness errors MUST NOT flip UI to local fallback
  assert.equal(isTransientSupabaseError({ name: 'AbortError', message: 'signal is aborted' }), true);
  assert.equal(isTransientSupabaseError(new Error('Failed to fetch')), true);
  assert.equal(isTransientSupabaseError({ status: 503, message: 'Service Unavailable' }), true);
  assert.equal(isTransientSupabaseError({ status: 408, message: 'Request timed out' }), true);
  assert.equal(isDeterministicFatalSupabaseError(new Error('Failed to fetch')), false);

  // Fatal permission / auth key errors MUST be surfaced immediately
  assert.equal(
    isDeterministicFatalSupabaseError({ code: '42501', message: 'permission denied for table rides' }),
    true
  );
  assert.equal(
    isDeterministicFatalSupabaseError({ status: 401, message: 'Invalid API key' }),
    true
  );
  assert.equal(
    isTransientSupabaseError({ code: '42501', message: 'permission denied' }),
    false
  );
});

test('Plaintext first-login password verification succeeds and upgrades cleanly to salted PBKDF2', async () => {
  const { verifyPasswordAgainstRecord, formatPbkdf2Record } = await import(
    '../src/lib/authSecurity.ts'
  );

  // 1. First login against legacy plaintext password
  const legacyPlaintextRecord = { password: 'TwsilaFirstLogin#1' };
  assert.equal(
    await verifyPasswordAgainstRecord('TwsilaFirstLogin#1', legacyPlaintextRecord),
    true
  );
  assert.equal(
    await verifyPasswordAgainstRecord('WrongPass', legacyPlaintextRecord),
    false
  );

  // 2. Upgraded PBKDF2 record verifies with both salt/hash fields and encoded string
  const upgraded = await formatPbkdf2Record('TwsilaFirstLogin#1');
  assert.ok(upgraded.encoded.startsWith('pbkdf2$'));
  assert.equal(
    await verifyPasswordAgainstRecord('TwsilaFirstLogin#1', {
      passwordSalt: upgraded.salt,
      passwordHash: upgraded.hash,
    }),
    true
  );
  assert.equal(
    await verifyPasswordAgainstRecord('TwsilaFirstLogin#1', {
      password: upgraded.encoded,
    }),
    true
  );
});

test('Vehicle pricing customization, platform_settings row merging, and 10-minute ride timeout calculation', async () => {
  const { calculateTieredInDriveFare } = await import('../src/data/kfsPlaces.ts');
  const {
    RIDE_SEARCH_TIMEOUT_MS,
    isRideSearchExpired,
    mergePlatformSettingsRows,
  } = await import('../src/lib/supabaseSync.ts');

  const merged = mergePlatformSettingsRows([
    { id: 'default', revenue_model: 'percentage', commission_rate: 12 },
    { id: 'pricing_toktok', collection_phone: '25|5' },
    { id: 'pricing_motorcycle', collection_phone: '18|3' },
    { id: 'pricing_car', collection_phone: '40|6' },
    { id: 'pricing_delivery', collection_phone: '30|4' },
  ]);
  assert.ok(merged.settings);
  assert.equal(merged.settings?.commissionRate, 12);
  assert.deepEqual(merged.settings?.vehiclePricing?.toktok, { baseFare: 25, perKm: 5 });
  assert.deepEqual(merged.settings?.vehiclePricing?.motorcycle, { baseFare: 18, perKm: 3 });
  assert.deepEqual(merged.settings?.vehiclePricing?.car, { baseFare: 40, perKm: 6 });
  assert.deepEqual(merged.settings?.vehiclePricing?.delivery, { baseFare: 30, perKm: 4 });

  // Base fare at 1.5 km and 10 km tiered fare with custom pricing
  assert.equal(
    calculateTieredInDriveFare(1.5, 'toktok', {
      serviceType: 'ride',
      vehiclePricing: merged.settings?.vehiclePricing,
    }),
    25
  );
  assert.equal(
    calculateTieredInDriveFare(10, 'toktok', {
      serviceType: 'ride',
      vehiclePricing: merged.settings?.vehiclePricing,
    }),
    70
  );
  assert.equal(
    calculateTieredInDriveFare(10, 'motorcycle', {
      serviceType: 'delivery',
      vehiclePricing: merged.settings?.vehiclePricing,
    }),
    65
  );

  // 10-minute timeout anchored to DB created_at
  const nowMs = 1_750_000_000_000;
  const freshReq = {
    id: 'REQ-FRESH',
    passengerName: 'راكب',
    passengerRating: 5,
    tripScope: 'internal' as const,
    pickupCenterId: 'kfs_city',
    pickupDistrict: 'المركز',
    pickupLandmark: 'الميدان',
    dropoffCenterId: 'kfs_city',
    dropoffDistrict: 'الجامعة',
    dropoffLandmark: 'البوابة',
    vehicleType: 'toktok' as const,
    distanceKm: 4,
    estimatedMinutes: 10,
    fairPrice: 25,
    offeredFare: 25,
    notes: '',
    status: 'bidding' as const,
    createdAt: 'الآن',
    createdAtIso: new Date(nowMs - (RIDE_SEARCH_TIMEOUT_MS - 1_000)).toISOString(),
    chatMessages: [],
  };
  assert.equal(isRideSearchExpired(freshReq, nowMs), false);

  const expiredReq = {
    ...freshReq,
    id: 'REQ-EXP',
    createdAtIso: new Date(nowMs - (RIDE_SEARCH_TIMEOUT_MS + 1_000)).toISOString(),
  };
  assert.equal(isRideSearchExpired(expiredReq, nowMs), true);
  assert.equal(
    isRideSearchExpired({ ...expiredReq, status: 'driver_assigned' as const }, nowMs),
    false
  );
});

test('Order chat and support chat persistence via platform_settings rows preserves isolation and read receipts', async () => {
  const {
    isPlatformChatRowId,
    mergePlatformSettingsRows,
    parseOrderChatRowsFromSettings,
    parseSupportFromSettingsRows,
  } = await import('../src/lib/supabaseSync.ts');

  assert.equal(isPlatformChatRowId('ochat_r:REQ-1'), true);
  assert.equal(isPlatformChatRowId('ochat_c:REQ-1'), true);
  assert.equal(isPlatformChatRowId('sup_t:SUP-1'), true);
  assert.equal(isPlatformChatRowId('sup_mu:SUP-1'), true);
  assert.equal(isPlatformChatRowId('sup_ma:SUP-1'), true);
  assert.equal(isPlatformChatRowId('default'), false);
  assert.equal(isPlatformChatRowId('pricing_toktok'), false);

  const settingsAndChatRows = [
    { id: 'default', revenue_model: 'percentage', commission_rate: 15, collection_phone: '01022628521' },
    {
      id: 'ochat_r:REQ-100',
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'order_chat_side',
        orderId: 'REQ-100',
        side: 'rider',
        messages: [
          {
            id: 'M-R1',
            orderId: 'REQ-100',
            senderId: '01011111111',
            senderRole: 'rider',
            senderName: 'أحمد الراكب',
            messageText: 'أنا واقف عند الميدان',
            createdAt: '2026-05-01T10:00:00.000Z',
            isRead: false,
          },
        ],
        readIds: ['M-C1'],
        updatedAt: '2026-05-01T10:02:00.000Z',
      }),
    },
    {
      id: 'ochat_c:REQ-100',
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'order_chat_side',
        orderId: 'REQ-100',
        side: 'captain',
        messages: [
          {
            id: 'M-C1',
            orderId: 'REQ-100',
            senderId: 'DRV-1',
            senderRole: 'captain',
            senderName: 'كابتن محمود',
            messageText: 'وصلت خلال دقيقتين',
            createdAt: '2026-05-01T10:01:00.000Z',
            isRead: false,
          },
          {
            id: 'M-C2',
            orderId: 'REQ-100',
            senderId: 'DRV-1',
            senderRole: 'captain',
            senderName: 'كابتن محمود',
            messageText: 'أمام بوابة الجامعة',
            createdAt: '2026-05-01T10:03:00.000Z',
            isRead: false,
          },
        ],
        readIds: ['M-R1'],
        updatedAt: '2026-05-01T10:03:00.000Z',
      }),
    },
    {
      id: 'ochat_r:REQ-200',
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'order_chat_side',
        orderId: 'REQ-200',
        side: 'rider',
        messages: [
          {
            id: 'M-OTHER',
            orderId: 'REQ-200',
            senderId: '01099999999',
            senderRole: 'rider',
            senderName: 'راكب آخر',
            messageText: 'رحلة أخرى',
            createdAt: '2026-05-01T11:00:00.000Z',
            isRead: false,
          },
        ],
        readIds: [],
        updatedAt: '2026-05-01T11:00:00.000Z',
      }),
    },
    {
      id: 'sup_t:SUP-1',
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'support_thread',
        thread: {
          id: 'SUP-1',
          userId: '01011111111',
          userRole: 'rider',
          userName: 'أحمد الراكب',
          userPhone: '01011111111',
          subjectCategory: 'استفسار عن السعر أو الدفع',
          status: 'open',
          unreadForAdmin: 1,
          unreadForUser: 0,
          lastMessagePreview: 'محتاج مساعدة',
          lastMessageAt: '2026-05-01T12:00:00.000Z',
          createdAt: '2026-05-01T12:00:00.000Z',
        },
      }),
    },
    {
      id: 'sup_mu:SUP-1',
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'support_side',
        threadId: 'SUP-1',
        side: 'user',
        messages: [
          {
            id: 'SM-U1',
            threadId: 'SUP-1',
            senderId: '01011111111',
            senderRole: 'rider',
            senderName: 'أحمد الراكب',
            messageText: 'محتاج مساعدة',
            isRead: false,
            createdAt: '2026-05-01T12:00:00.000Z',
          },
        ],
        readIds: [],
        updatedAt: '2026-05-01T12:00:00.000Z',
      }),
    },
    {
      id: 'sup_ma:SUP-1',
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'support_side',
        threadId: 'SUP-1',
        side: 'admin',
        messages: [
          {
            id: 'SM-A1',
            threadId: 'SUP-1',
            senderId: 'ADMIN-1',
            senderRole: 'admin',
            senderName: 'إدارة Twsilh',
            messageText: 'أهلاً بك، جاري المراجعة',
            isRead: false,
            createdAt: '2026-05-01T12:01:00.000Z',
          },
        ],
        readIds: ['SM-U1'],
        updatedAt: '2026-05-01T12:01:00.000Z',
      }),
    },
  ];

  // Ensure mergePlatformSettingsRows ignores chat/support rows cleanly
  const mergedSettings = mergePlatformSettingsRows(settingsAndChatRows);
  assert.equal(mergedSettings.settings?.commissionRate, 15);
  assert.equal(mergedSettings.settings?.vodafoneCashNumber, '01022628521');

  // Verify order chat parsing, ride binding, and cross-side read tracking
  const orderMsgs = parseOrderChatRowsFromSettings(settingsAndChatRows);
  const req100Msgs = orderMsgs.filter((m) => m.orderId === 'REQ-100');
  const req200Msgs = orderMsgs.filter((m) => m.orderId === 'REQ-200');
  assert.equal(req100Msgs.length, 3);
  assert.equal(req200Msgs.length, 1);
  assert.equal(req100Msgs.find((m) => m.id === 'M-R1')?.isRead, true);
  assert.equal(req100Msgs.find((m) => m.id === 'M-C1')?.isRead, true);
  assert.equal(req100Msgs.find((m) => m.id === 'M-C2')?.isRead, false);

  // Verify support chat parsing & unread count computation
  const parsedSupport = parseSupportFromSettingsRows(settingsAndChatRows);
  assert.equal(parsedSupport.supportThreads.length, 1);
  assert.equal(parsedSupport.supportMessages.length, 2);
  assert.equal(parsedSupport.supportThreads[0].unreadForAdmin, 0);
  assert.equal(parsedSupport.supportThreads[0].unreadForUser, 1);
  assert.equal(parsedSupport.supportThreads[0].lastMessagePreview, 'أهلاً بك، جاري المراجعة');
  assert.equal(parsedSupport.supportMessages.find((m) => m.id === 'SM-U1')?.isRead, true);
  assert.equal(parsedSupport.supportMessages.find((m) => m.id === 'SM-A1')?.isRead, false);
});

test('Captain docs persistence via platform_settings preserves personal photo + ID front/back when optional vehicle fields are blank', async () => {
  const {
    isCaptainDocsRowId,
    isPlatformChatRowId,
    mergeCaptainDocsIntoDriver,
    mergePlatformSettingsRows,
    parseCaptainDocsFromSettingsRows,
  } = await import('../src/lib/supabaseSync.ts');

  assert.equal(isCaptainDocsRowId('cap_docs:01012345678'), true);
  assert.equal(isPlatformChatRowId('cap_docs:01012345678'), false);
  assert.equal(isCaptainDocsRowId('default'), false);

  const rows = [
    { id: 'default', revenue_model: 'percentage', commission_rate: 15 },
    {
      id: 'cap_docs:01012345678',
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'captain_docs',
        phone: '01012345678',
        avatarUrl: 'https://cdn.example/avatar.jpg',
        idFrontUrl: 'https://cdn.example/id-front.jpg',
        idBackUrl: 'https://cdn.example/id-back.jpg',
        idFrontFileName: 'front.jpg',
        idBackFileName: 'back.jpg',
        centerName: 'الحامول',
        updatedAt: '2026-06-01T10:00:00.000Z',
      }),
    },
  ];

  const mergedSettings = mergePlatformSettingsRows(rows);
  assert.equal(mergedSettings.settings?.commissionRate, 15);

  const docsMap = parseCaptainDocsFromSettingsRows(rows);
  assert.equal(docsMap.size, 1);

  const bareDriver = {
    id: 'DRV-TEST-1',
    name: 'كابتن تجريبي',
    phone: '01012345678',
    vehicleType: 'toktok' as const,
    carModel: '',
    plateNumber: '',
    carColor: '',
    rating: 5,
    ratingCount: 1,
    completedTrips: 0,
    walletBalance: 20,
    status: 'active' as const,
    isOnline: false,
    docStatus: 'pending_review' as const,
    isVerified: false,
  };

  const hydrated = mergeCaptainDocsIntoDriver(bareDriver, docsMap);
  assert.equal(hydrated.avatarUrl, 'https://cdn.example/avatar.jpg');
  assert.equal(hydrated.idFrontUrl, 'https://cdn.example/id-front.jpg');
  assert.equal(hydrated.idBackUrl, 'https://cdn.example/id-back.jpg');
  assert.equal(hydrated.idFrontFileName, 'front.jpg');
  assert.equal(hydrated.idBackFileName, 'back.jpg');
  assert.equal(hydrated.carModel, '');
  assert.equal(hydrated.plateNumber, '');
});

test('Cross-device captain live GPS (cap_loc:) and ride geo (ride_geo:) persist safely in platform_settings without schema changes', async () => {
  const {
    isCaptainLocationRowId,
    isRideGeoRowId,
    mapSettingsToRow,
    mergeCaptainLocationIntoDriver,
    mergePlatformSettingsRows,
    mergeRideGeoIntoRide,
    parseCaptainLocationsFromSettingsRows,
    parseRideGeoFromSettingsRows,
  } = await import('../src/lib/supabaseSync.ts');

  assert.equal(isCaptainLocationRowId('cap_loc:01012345678'), true);
  assert.equal(isCaptainLocationRowId('default'), false);
  assert.equal(isRideGeoRowId('ride_geo:REQ-100'), true);
  assert.equal(isRideGeoRowId('default'), false);

  const rows = [
    { id: 'default', revenue_model: 'percentage', commission_rate: 12 },
    {
      id: 'cap_loc:01012345678',
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'captain_loc',
        driverId: 'DRV-99',
        phone: '01012345678',
        lat: 31.3091,
        lng: 31.1482,
        centerId: 'hamoul',
        centerName: 'الحامول',
        zoneId: 'hamoul_city',
        zoneName: 'مدينة الحامول',
        updatedAt: '2026-06-01T12:05:00.000Z',
      }),
    },
    {
      id: 'ride_geo:REQ-99',
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'ride_geo',
        rideId: 'REQ-99',
        pickupLat: 31.3105,
        pickupLng: 31.1465,
        pickupZoneId: 'hamoul_city',
        dropoffLat: 31.1107,
        dropoffLng: 30.9388,
        dropoffZoneId: 'kfs_uni',
        updatedAt: '2026-06-01T12:00:00.000Z',
      }),
    },
  ];

  const mergedSettings = mergePlatformSettingsRows(rows);
  assert.equal(mergedSettings.settings?.commissionRate, 12);
  const safeRow = mapSettingsToRow(mergedSettings.settings!, 'cap_loc:01012345678');
  assert.equal(safeRow.id, 'default');
  const safeRideGeoRow = mapSettingsToRow(mergedSettings.settings!, 'ride_geo:REQ-99');
  assert.equal(safeRideGeoRow.id, 'default');

  const locMap = parseCaptainLocationsFromSettingsRows(rows);
  const drv = {
    id: 'DRV-99',
    name: 'كابتن حسام',
    phone: '01012345678',
    centerName: 'كفر الشيخ',
    vehicleType: 'toktok' as const,
    carModel: '',
    plateNumber: '',
    carColor: '',
    rating: 5,
    ratingCount: 1,
    completedTrips: 0,
    walletBalance: 50,
    status: 'active' as const,
    isOnline: true,
    currentLat: 31.1,
    currentLng: 30.9,
    locationUpdatedAt: '2026-06-01T12:00:00.000Z',
  };
  const updatedDrv = mergeCaptainLocationIntoDriver(drv, locMap);
  assert.equal(updatedDrv.currentLat, 31.3091);
  assert.equal(updatedDrv.currentLng, 31.1482);
  assert.equal(updatedDrv.currentZoneName, 'مدينة الحامول');

  // Older remote update must NOT overwrite newer local GPS timestamp
  const newerDrv = mergeCaptainLocationIntoDriver(
    { ...updatedDrv, currentLat: 31.32, locationUpdatedAt: '2026-06-01T12:10:00.000Z' },
    locMap
  );
  assert.equal(newerDrv.currentLat, 31.32);

  const geoMap = parseRideGeoFromSettingsRows(rows);
  const baseRide = {
    id: 'REQ-99',
    serviceType: 'ride' as const,
    passengerName: 'أحمد',
    passengerRating: 5,
    tripScope: 'intercity' as const,
    pickupCenterId: 'hamoul',
    pickupDistrict: 'الحامول',
    pickupLandmark: '',
    dropoffCenterId: 'kfs_city',
    dropoffDistrict: 'جامعة كفر الشيخ',
    dropoffLandmark: '',
    vehicleType: 'car' as const,
    distanceKm: 32,
    estimatedMinutes: 35,
    fairPrice: 90,
    offeredFare: 95,
    notes: '',
    status: 'driver_assigned' as const,
    createdAt: '2026-06-01 12:00',
  };
  const hydratedRide = mergeRideGeoIntoRide(baseRide, geoMap);
  assert.equal(hydratedRide.pickupLat, 31.3105);
  assert.equal(hydratedRide.pickupLng, 31.1465);
  assert.equal(hydratedRide.dropoffLat, 31.1107);
  assert.equal(hydratedRide.dropoffLng, 30.9388);
  assert.equal(hydratedRide.dropoffZoneId, 'kfs_uni');
});

test('Forgot password: PBKDF2 patch updates password only, preserves role/status, and rejects invalid phone without creating accounts', async () => {
  const { formatPbkdf2Record, verifyPasswordAgainstRecord } = await import('../src/lib/authSecurity.ts');
  const {
    buildAccountPasswordResetPatch,
    mapRowToUserAccount,
    syncResetAccountPasswordByPhone,
  } = await import('../src/lib/supabaseSync.ts');

  const oldSalted = await formatPbkdf2Record('OldPass@123');
  const existingAccountRow = {
    id: '00000000-0000-4000-8000-000000000111',
    name: 'كابتن كريم',
    phone: '01099887766',
    role: 'captain_pending',
    password: oldSalted.encoded,
    created_at: '2026-06-01T10:00:00.000Z',
  };

  const newSalted = await formatPbkdf2Record('NewPass@456');
  const patch = buildAccountPasswordResetPatch(newSalted.encoded);
  assert.deepEqual(Object.keys(patch), ['password']);
  assert.ok(patch.password.startsWith('pbkdf2$'));

  const updatedRow = { ...existingAccountRow, ...patch };
  const mappedAccount = mapRowToUserAccount(updatedRow);
  assert.equal(mappedAccount.role, 'captain');
  assert.equal(mappedAccount.status, 'pending_approval');
  assert.equal(mappedAccount.fullName, 'كابتن كريم');
  assert.equal(mappedAccount.phone, '01099887766');

  assert.equal(
    await verifyPasswordAgainstRecord('NewPass@456', {
      passwordSalt: mappedAccount.passwordSalt,
      passwordHash: mappedAccount.passwordHash,
    }),
    true
  );
  assert.equal(
    await verifyPasswordAgainstRecord('OldPass@123', {
      passwordSalt: mappedAccount.passwordSalt,
      passwordHash: mappedAccount.passwordHash,
    }),
    false
  );

  const invalidPhoneRes = await syncResetAccountPasswordByPhone('12345', 'NewPass@456');
  assert.equal(invalidPhoneRes.ok, false);
  assert.match(invalidPhoneRes.error || '', /11/);

  const shortPwdRes = await syncResetAccountPasswordByPhone('01099887766', '123');
  assert.equal(shortPwdRes.ok, false);
  assert.match(shortPwdRes.error || '', /6/);
});

test('WhatsApp OTP password recovery: 6-digit OTP generation, 10-min expiry, platform_settings isolation, and validation', async () => {
  const {
    PASSWORD_RESET_OTP_TTL_MS,
    generateNumericOtpCode,
    isPasswordResetExpired,
    isPasswordResetRowId,
    mapSettingsToRow,
    mergePlatformSettingsRows,
    parsePasswordResetRequestsFromSettingsRows,
    syncRequestPasswordResetOtp,
    syncVerifyPasswordResetOtp,
    syncCompletePasswordResetWithOtp,
  } = await import('../src/lib/supabaseSync.ts');

  assert.equal(PASSWORD_RESET_OTP_TTL_MS, 10 * 60 * 1000);
  const otp = generateNumericOtpCode(6);
  assert.match(otp, /^\d{6}$/);

  assert.equal(isPasswordResetRowId('pwd_reset:01012345678'), true);
  assert.equal(isPasswordResetRowId('default'), false);

  const nowMs = Date.parse('2026-06-01T12:00:00.000Z');
  const validExpiresAt = new Date(nowMs + 10 * 60 * 1000).toISOString();
  const expiredAt = new Date(nowMs - 1000).toISOString();

  const rows = [
    { id: 'default', revenue_model: 'commission', commission_percent: 10 },
    {
      id: 'pwd_reset:01012345678',
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'pwd_reset',
        phone: '01012345678',
        fullName: 'محمود الراكب',
        role: 'rider',
        otpCode: '482910',
        createdAt: new Date(nowMs).toISOString(),
        expiresAt: validExpiresAt,
        consumed: false,
      }),
    },
    {
      id: 'pwd_reset:01099998888',
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'pwd_reset',
        phone: '01099998888',
        fullName: 'كابتن منتهي الصلاحية',
        role: 'captain',
        otpCode: '112233',
        createdAt: new Date(nowMs - 20 * 60 * 1000).toISOString(),
        expiresAt: expiredAt,
        consumed: false,
      }),
    },
    {
      id: 'pwd_reset:01077776666',
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'pwd_reset',
        phone: '01077776666',
        fullName: 'مستخدم مستخدم الكود',
        role: 'rider',
        otpCode: '554433',
        createdAt: new Date(nowMs).toISOString(),
        expiresAt: validExpiresAt,
        consumed: true,
      }),
    },
  ];

  const merged = mergePlatformSettingsRows(rows);
  assert.equal(merged.settings?.commissionRate, 10);
  const safeRow = mapSettingsToRow(merged.settings!, 'pwd_reset:01012345678');
  assert.equal(safeRow.id, 'default');

  const activeRequests = parsePasswordResetRequestsFromSettingsRows(rows, nowMs);
  assert.equal(activeRequests.length, 1);
  assert.equal(activeRequests[0].phone, '01012345678');
  assert.equal(activeRequests[0].otpCode, '482910');
  assert.equal(activeRequests[0].role, 'rider');

  // At 10 minutes + 1ms it must be treated as expired
  assert.equal(isPasswordResetExpired(activeRequests[0], nowMs + 10 * 60 * 1000 + 1), true);
  assert.equal(parsePasswordResetRequestsFromSettingsRows(rows, nowMs + 10 * 60 * 1000 + 1).length, 0);

  // Validation guards
  const badPhoneReq = await syncRequestPasswordResetOtp('1234');
  assert.equal(badPhoneReq.ok, false);
  const badOtpVerify = await syncVerifyPasswordResetOtp('01012345678', 'abc');
  assert.equal(badOtpVerify.ok, false);
  const shortPwdComplete = await syncCompletePasswordResetWithOtp('01012345678', '482910', '123');
  assert.equal(shortPwdComplete.ok, false);
});

test('Terms & Conditions consent persists via platform_settings without schema changes and merges onto RegisteredAccount', async () => {
  const {
    TAWSELA_TERMS_VERSION,
    isTermsConsentRowId,
    mapSettingsToRow,
    mergePlatformSettingsRows,
    mergeTermsConsentIntoAccount,
    parseTermsConsentFromSettingsRows,
    syncUpsertTermsConsent,
  } = await import('../src/lib/supabaseSync.ts');

  assert.equal(isTermsConsentRowId('terms_consent:01012345678'), true);
  assert.equal(isTermsConsentRowId('default'), false);

  const acceptedAt = '2026-06-01T14:30:00.000Z';
  const rows = [
    { id: 'default', revenue_model: 'commission', commission_percent: 10 },
    {
      id: 'terms_consent:01012345678',
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'terms_consent',
        phone: '01012345678',
        role: 'captain',
        fullName: 'كابتن كريم',
        termsAccepted: true,
        termsAcceptedAt: acceptedAt,
        termsVersion: TAWSELA_TERMS_VERSION,
      }),
    },
  ];

  const mergedSettings = mergePlatformSettingsRows(rows);
  assert.equal(mergedSettings.settings?.commissionRate, 10);
  const safeRow = mapSettingsToRow(mergedSettings.settings!, 'terms_consent:01012345678');
  assert.equal(safeRow.id, 'default');

  const consentMap = parseTermsConsentFromSettingsRows(rows);
  assert.equal(consentMap.size, 1);

  const baseAcc = {
    id: 'ACC-1',
    role: 'captain' as const,
    status: 'approved' as const,
    fullName: 'كابتن كريم',
    phone: '01012345678',
    passwordSalt: 's',
    passwordHash: 'h',
    createdAt: '2026-06-01',
    updatedAt: '2026-06-01',
  };
  const hydratedAcc = mergeTermsConsentIntoAccount(baseAcc, consentMap);
  assert.equal(hydratedAcc.termsAccepted, true);
  assert.equal(hydratedAcc.termsAcceptedAt, acceptedAt);
  assert.equal(hydratedAcc.termsVersion, TAWSELA_TERMS_VERSION);

  const localRes = await syncUpsertTermsConsent({
    phone: '01012345678',
    role: 'captain',
    fullName: 'كابتن كريم',
    acceptedAt,
  });
  assert.equal(localRes.acceptedAt, acceptedAt);
  assert.equal(localRes.version, TAWSELA_TERMS_VERSION);
});

test('Mutual trip reviews (trip_rev:), complaint fallback (cmp_fb:), and ride phone privacy default persist via existing schema', async () => {
  const {
    RIDER_COMPLAINT_FB_PREFIX,
    TRIP_REVIEW_PREFIX,
    isRiderComplaintFallbackRowId,
    isTripReviewRowId,
    mapRowToRide,
    mapSettingsToRow,
    mergePlatformSettingsRows,
    mergeRideGeoIntoRide,
    parseRideGeoFromSettingsRows,
    parseRiderComplaintsFromSettingsRows,
    parseTripReviewsFromSettingsRows,
  } = await import('../src/lib/supabaseSync.ts');

  assert.equal(isTripReviewRowId(`${TRIP_REVIEW_PREFIX}REQ-701`), true);
  assert.equal(isTripReviewRowId('default'), false);
  assert.equal(isRiderComplaintFallbackRowId(`${RIDER_COMPLAINT_FB_PREFIX}CMP-1`), true);
  assert.equal(isRiderComplaintFallbackRowId('default'), false);

  const rows = [
    { id: 'default', revenue_model: 'commission', commission_percent: 12 },
    {
      id: `${TRIP_REVIEW_PREFIX}REQ-701`,
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'trip_review',
        review: {
          id: 'REQ-701',
          orderId: 'REQ-701',
          tripCode: 'TRP-701',
          riderName: 'سلمى',
          riderPhone: '01055554444',
          captainId: 'DRV-10',
          captainName: 'كابتن علي',
          riderToCaptainStars: 5,
          riderToCaptainNote: 'ممتاز وسريع',
          riderToCaptainAt: '2026-06-01T15:00:00.000Z',
          captainToRiderStars: 4,
          captainToRiderNote: 'راكبة محترمة',
          captainToRiderAt: '2026-06-01T15:01:00.000Z',
          updatedAt: '2026-06-01T15:01:00.000Z',
        },
      }),
    },
    {
      id: `${RIDER_COMPLAINT_FB_PREFIX}CMP-1`,
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'rider_complaint_fb',
        complaint: {
          id: 'CMP-1',
          orderId: 'REQ-701',
          captainId: 'DRV-10',
          captainName: 'كابتن علي',
          riderName: 'سلمى',
          category: 'تقييم منخفض / ملاحظة راكب (2/5)',
          details: 'تأخر في الوصول',
          status: 'pending',
          createdAt: '2026-06-01T15:02:00.000Z',
        },
      }),
    },
    {
      id: 'ride_geo:REQ-701',
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'ride_geo',
        rideId: 'REQ-701',
        pickupLat: 31.11,
        pickupLng: 30.94,
        hidePhoneNumber: true,
        updatedAt: '2026-06-01T14:50:00.000Z',
      }),
    },
  ];

  // Must not corrupt default platform settings row
  const merged = mergePlatformSettingsRows(rows);
  assert.equal(merged.settings?.commissionRate, 12);
  assert.equal(mapSettingsToRow(merged.settings!, `${TRIP_REVIEW_PREFIX}REQ-701`).id, 'default');
  assert.equal(mapSettingsToRow(merged.settings!, `${RIDER_COMPLAINT_FB_PREFIX}CMP-1`).id, 'default');

  const reviews = parseTripReviewsFromSettingsRows(rows);
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0].orderId, 'REQ-701');
  assert.equal(reviews[0].riderToCaptainStars, 5);
  assert.equal(reviews[0].captainToRiderStars, 4);
  assert.equal(reviews[0].riderToCaptainNote, 'ممتاز وسريع');

  const complaints = parseRiderComplaintsFromSettingsRows(rows);
  assert.equal(complaints.length, 1);
  assert.equal(complaints[0].id, 'CMP-1');
  assert.equal(complaints[0].captainId, 'DRV-10');

  // Default hidePhoneNumber on rides without explicit flag must be false so direct call/WhatsApp work immediately
  const mappedRideRes = mapRowToRide({
    id: 'REQ-701',
    passenger_name: 'سلمى',
    passenger_phone: '01055554444',
    pickup_location: 'كفر الشيخ',
    dropoff_location: 'سخا',
    status: 'driver_assigned',
  });
  assert.equal(mappedRideRes.ride.hidePhoneNumber, false);

  const geoMap = parseRideGeoFromSettingsRows(rows);
  const withGeo = mergeRideGeoIntoRide(mappedRideRes.ride, geoMap);
  assert.equal(withGeo.hidePhoneNumber, true);
});

test('Extended platform_settings (app_config_ext) preserves InstaPay, radius, subscription, and pricing without schema changes, and formats Supabase error details', async () => {
  const {
    PLATFORM_EXTENDED_CONFIG_ROW_ID,
    formatSupabaseErrorReason,
    isPlatformExtendedConfigRowId,
    mapSettingsToRow,
    mergePlatformSettingsRows,
  } = await import('../src/lib/supabaseSync.ts');

  assert.equal(isPlatformExtendedConfigRowId(PLATFORM_EXTENDED_CONFIG_ROW_ID), true);
  assert.equal(isPlatformExtendedConfigRowId('default'), false);

  const nowIso = '2026-06-01T16:00:00.000Z';
  const rows = [
    {
      id: 'default',
      revenue_model: 'subscription',
      commission_percent: 15,
      welcome_bonus: 35,
      min_wallet_limit: -25,
      collection_phone: '01011112222',
      updated_at: nowIso,
    },
    {
      id: PLATFORM_EXTENDED_CONFIG_ROW_ID,
      collection_phone: JSON.stringify({
        v: 1,
        kind: 'platform_ext_config',
        revenueModel: 'subscription',
        commissionRate: 15,
        minWalletLimit: -25,
        welcomeBonus: 35,
        subscriptionCadence: 'monthly',
        subscriptionDailyFee: 30,
        subscriptionMonthlyFee: 450,
        captainMatchRadiusKm: 15,
        vodafoneCashNumber: '01011112222',
        instapayNumber: 'ahmed.tawseela@instapay',
        unjustifiedCancelPenaltyPoints: 12,
        complaintPenaltyPoints: 20,
        penaltySuspendThreshold: 60,
        complaintSuspendCountThreshold: 4,
        brandLogoUrl: 'https://example.com/logo.png',
        gsheetWebhookUrl: 'https://script.google.com/macros/s/test/exec',
        updatedAt: nowIso,
      }),
    },
    { id: 'pricing_toktok', collection_phone: '22|4.5' },
    { id: 'pricing_car', collection_phone: '45|7' },
  ];

  const merged = mergePlatformSettingsRows(rows);
  assert.ok(merged.settings);
  assert.equal(merged.settings?.revenueModel, 'subscription');
  assert.equal(merged.settings?.commissionRate, 15);
  assert.equal(merged.settings?.welcomeBonus, 35);
  assert.equal(merged.settings?.minWalletLimit, -25);
  assert.equal(merged.settings?.vodafoneCashNumber, '01011112222');
  assert.equal(merged.settings?.instapayNumber, 'ahmed.tawseela@instapay');
  assert.equal(merged.settings?.captainMatchRadiusKm, 15);
  assert.equal(merged.settings?.subscriptionCadence, 'monthly');
  assert.equal(merged.settings?.subscriptionDailyFee, 30);
  assert.equal(merged.settings?.subscriptionMonthlyFee, 450);
  assert.equal(merged.settings?.unjustifiedCancelPenaltyPoints, 12);
  assert.equal(merged.settings?.complaintPenaltyPoints, 20);
  assert.equal(merged.settings?.penaltySuspendThreshold, 60);
  assert.equal(merged.settings?.complaintSuspendCountThreshold, 4);
  assert.equal(merged.settings?.brandLogoUrl, 'https://example.com/logo.png');
  assert.equal(
    merged.settings?.gsheetWebhookUrl,
    'https://script.google.com/macros/s/test/exec'
  );
  assert.deepEqual(merged.settings?.vehiclePricing?.toktok, { baseFare: 22, perKm: 4.5 });
  assert.deepEqual(merged.settings?.vehiclePricing?.car, { baseFare: 45, perKm: 7 });

  assert.equal(
    mapSettingsToRow(merged.settings!, PLATFORM_EXTENDED_CONFIG_ROW_ID).id,
    'default'
  );

  const formattedErr = formatSupabaseErrorReason({
    code: 'PGRST204',
    message: "Could not find the 'instapay_number' column",
    details: 'Schema cache mismatch on platform_settings',
  });
  assert.match(formattedErr, /instapay_number/);
  assert.match(formattedErr, /Schema cache mismatch/);
});

test('Admin RPC platform_settings payload builder merges existing row columns without nullifying and sessionStorage secret helpers work', async () => {
  const {
    ADMIN_SETTINGS_SECRET_STORAGE_KEY,
    PLATFORM_EXTENDED_CONFIG_ROW_ID,
    buildAdminPlatformSettingsPayloadRows,
    clearStoredAdminSettingsSecret,
    getStoredAdminSettingsSecret,
    mergePlatformSettingsRows,
    setStoredAdminSettingsSecret,
  } = await import('../src/lib/supabaseSync.ts');
  const { DEFAULT_VEHICLE_PRICING } = await import('../src/data/seedData.ts');

  const existingRows = [
    {
      id: 'default',
      revenue_model: 'commission',
      commission_percent: 10,
      welcome_bonus: 25,
      min_wallet_limit: 0,
      collection_phone: '01022628521',
      vodafone_cash_number: '01022628521',
      instapay_number: '01022628521',
      created_at: '2026-01-01T00:00:00.000Z',
      custom_meta_col: 'keep-me',
    },
    {
      id: PLATFORM_EXTENDED_CONFIG_ROW_ID,
      revenue_model: 'commission',
      commission_percent: 0,
      welcome_bonus: 0,
      min_wallet_limit: 0,
      collection_phone: '{}',
      created_at: '2026-01-01T00:00:00.000Z',
      extra_ext_flag: true,
    },
    {
      id: 'pricing_car',
      revenue_model: 'commission',
      commission_percent: 0,
      welcome_bonus: 0,
      min_wallet_limit: 0,
      collection_phone: '35|6',
      created_at: '2026-01-01T00:00:00.000Z',
    },
  ];

  const built = buildAdminPlatformSettingsPayloadRows(
    {
      revenueModel: 'percentage',
      commissionRate: 14,
      minWalletLimit: -30,
      welcomeBonus: 40,
      subscriptionCadence: 'daily',
      subscriptionDailyFee: 30,
      subscriptionMonthlyFee: 450,
      captainMatchRadiusKm: 15,
      vodafoneCashNumber: '01099998888',
      instapayNumber: 'taw@instapay',
      vehiclePricing: {
        ...DEFAULT_VEHICLE_PRICING,
        car: { baseFare: 50, perKm: 8 },
      },
    },
    existingRows,
    { rowId: 'default', nowIso: '2026-12-16T12:00:00.000Z' }
  );

  assert.equal(built.rowsToSave.length, 6);
  const ids = built.rowsToSave.map((r) => r.id);
  assert.deepEqual(ids, [
    'default',
    'app_config_ext',
    'pricing_toktok',
    'pricing_motorcycle',
    'pricing_car',
    'pricing_delivery',
  ]);

  const mainRow = built.rowsToSave.find((r) => r.id === 'default')!;
  assert.equal(mainRow.created_at, '2026-01-01T00:00:00.000Z');
  assert.equal(mainRow.custom_meta_col, 'keep-me');
  assert.equal(mainRow.commission_percent, 14);
  assert.equal(mainRow.instapay_number, 'taw@instapay');
  assert.equal(mainRow.vodafone_cash_number, '01099998888');

  const extRow = built.rowsToSave.find((r) => r.id === 'app_config_ext')!;
  assert.equal(extRow.created_at, '2026-01-01T00:00:00.000Z');
  assert.equal(extRow.extra_ext_flag, true);

  const carRow = built.rowsToSave.find((r) => r.id === 'pricing_car')!;
  assert.equal(carRow.created_at, '2026-01-01T00:00:00.000Z');
  assert.equal(carRow.collection_phone, '50|8');

  const remerged = mergePlatformSettingsRows(built.rowsToSave);
  assert.equal(remerged.settings?.commissionRate, 14);
  assert.equal(remerged.settings?.instapayNumber, 'taw@instapay');
  assert.equal(remerged.settings?.captainMatchRadiusKm, 15);
  assert.deepEqual(remerged.settings?.vehiclePricing?.car, { baseFare: 50, perKm: 8 });

  const mem = new Map<string, string>();
  (globalThis as unknown as { window?: unknown }).window = {
    sessionStorage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
      removeItem: (k: string) => {
        mem.delete(k);
      },
    },
  };
  setStoredAdminSettingsSecret('  secret-123  ');
  assert.equal(mem.get(ADMIN_SETTINGS_SECRET_STORAGE_KEY), 'secret-123');
  assert.equal(getStoredAdminSettingsSecret(), 'secret-123');
  clearStoredAdminSettingsSecret();
  assert.equal(getStoredAdminSettingsSecret(), '');
});

test('Security invariants: zero direct browser writes/deletes on platform_settings and wallet_transactions, zero DELETE on protected tables, and strict 13-table usage', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');

  const srcRoot = path.resolve(process.cwd(), 'src');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        files.push(full);
      }
    }
  };
  walk(srcRoot);

  const allowedTables = new Set([
    'accounts',
    'drivers',
    'riders',
    'staff',
    'rides',
    'ride_offers',
    'wallet_transactions',
    'platform_settings',
    'support_threads',
    'support_messages',
    'order_messages',
    'captain_penalty_logs',
    'rider_complaints',
  ]);

  const discoveredTables = new Set<string>();
  const directProtectedWrites: string[] = [];
  const directDeletes: string[] = [];

  for (const file of files) {
    const raw = fs.readFileSync(file, 'utf8');
    // Ignore SQL migration reference string constant at bottom of supabaseSync.ts
    const sqlBoundary = raw.indexOf('export const SUPABASE_PRODUCTION_RLS_SQL');
    const code = sqlBoundary >= 0 ? raw.slice(0, sqlBoundary) : raw;

    for (const match of code.matchAll(/\.from\(\s*['"]([a-z0-9_]+)['"]\s*\)/g)) {
      discoveredTables.add(match[1]);
    }

    const protectedWriteRe =
      /\.from\(\s*['"](platform_settings|wallet_transactions)['"]\s*\)\s*\.(insert|update|upsert|delete)\s*\(/g;
    for (const match of code.matchAll(protectedWriteRe)) {
      directProtectedWrites.push(`${path.basename(file)}: ${match[1]}.${match[2]}()`);
    }

    const anyTableDeleteRe = /\.from\(\s*['"]([a-z0-9_]+)['"]\s*\)[\s\S]{0,160}?\.delete\s*\(/g;
    for (const match of code.matchAll(anyTableDeleteRe)) {
      directDeletes.push(`${path.basename(file)}: ${match[1]}.delete()`);
    }

    assert.equal(
      /sb_secret_|service_role/.test(code.replace(/isForbiddenSecretKey|VITE_SUPABASE_PUBLISHABLE_KEY|service_role|sb_secret_/g, '')),
      false
    );
  }

  assert.deepEqual(directProtectedWrites, [], 'No direct client writes allowed on platform_settings or wallet_transactions');
  assert.deepEqual(directDeletes, [], 'No direct DELETE calls allowed against Supabase tables from browser');

  for (const tbl of discoveredTables) {
    assert.equal(
      allowedTables.has(tbl),
      true,
      `Unexpected Supabase table queried in src: ${tbl}`
    );
  }

  const { syncUpsertTransaction } = await import('../src/lib/supabaseSync.ts');
  const txSaveRes = await syncUpsertTransaction({
    id: 'TX-TEST-1',
    driverId: 'DRV-1',
    driverName: 'كابتن تجريبي',
    type: 'topup',
    amount: 50,
    balanceAfter: 100,
    description: 'اختبار أمان المحفظة',
    createdAt: '2026-12-16 12:00',
  });
  assert.equal(txSaveRes.ok, true);
});

