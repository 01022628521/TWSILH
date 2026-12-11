import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { DriverMode } from './components/DriverMode';
import { PassengerMode } from './components/PassengerMode';
import { TopRoleBar } from './components/TopRoleBar';
import {
  calculateKfsFairPrice,
  estimateKfsRoute,
  getCenterById,
  isDriverWalletBlocked,
} from './data/kfsLocations';
import {
  INITIAL_COMPLETED_TRIPS,
  INITIAL_DRIVERS,
  INITIAL_OPEN_REQUESTS,
  INITIAL_SETTINGS,
  INITIAL_TRANSACTIONS,
} from './data/seedData';
import { SupabaseRealtimeStatus, supabase } from './lib/supabase';
import {
  RowRecord,
  SupabaseSchemaHints,
  fetchAllSupabaseState,
  mapRowToDriver,
  mapRowToOffer,
  mapRowToRide,
  mapRowToSettings,
  mapRowToTx,
  seedEmptySupabaseTables,
  syncUpsertDriver,
  syncUpsertOffers,
  syncUpsertRide,
  syncUpsertSettings,
  syncUpsertTransaction,
} from './lib/supabaseSync';
import {
  AppRole,
  CompletedTrip,
  Driver,
  DriverOffer,
  PlatformSettings,
  RideRequest,
  TopUpMethod,
  TripReceipt,
  TripScope,
  TripStatus,
  VehicleType,
  WalletTransaction,
} from './types';

function upsertById<T extends { id: string }>(list: T[], item: T, prepend = true): T[] {
  const exists = list.some((entry) => entry.id === item.id);
  if (exists) {
    return list.map((entry) => (entry.id === item.id ? item : entry));
  }
  return prepend ? [item, ...list] : [...list, item];
}

const STORAGE_KEY = 'tawseela_kfs_state_v2';

interface PersistedState {
  drivers: Driver[];
  completedTrips: CompletedTrip[];
  transactions: WalletTransaction[];
  settings: PlatformSettings;
  openRequests: RideRequest[];
  passengerActiveRequest: RideRequest | null;
  passengerOffers: DriverOffer[];
  selectedDriverId: string;
}

function getFormattedNow(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function getShortTime(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed && Array.isArray(parsed.drivers) && parsed.settings) {
        return {
          ...parsed,
          settings: {
            ...INITIAL_SETTINGS,
            ...parsed.settings,
          },
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    drivers: INITIAL_DRIVERS,
    completedTrips: INITIAL_COMPLETED_TRIPS,
    transactions: INITIAL_TRANSACTIONS,
    settings: INITIAL_SETTINGS,
    openRequests: INITIAL_OPEN_REQUESTS,
    passengerActiveRequest: null,
    passengerOffers: [],
    selectedDriverId: INITIAL_DRIVERS[0].id,
  };
}

export default function App() {
  const [activeRole, setActiveRole] = useState<AppRole>('passenger');
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [lastReceipt, setLastReceipt] = useState<TripReceipt | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] =
    useState<SupabaseRealtimeStatus>('connecting');
  const [supabasePermissionDenied, setSupabasePermissionDenied] = useState(false);

  const completingIdsRef = useRef<Set<string>>(new Set());
  const schemaHintsRef = useRef<SupabaseSchemaHints>({
    driversCamel: false,
    ridesCamel: false,
    offersCamel: false,
    txCamel: false,
    settingsCamel: false,
    settingsRowId: 'platform_config',
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const hydrateFromSupabase = useCallback(async () => {
    const res = await fetchAllSupabaseState();
    schemaHintsRef.current = res.schemaHints;
    setSupabasePermissionDenied(res.permissionDenied);

    if (!res.ok) {
      return;
    }

    const isEmptyDb =
      res.drivers.length === 0 &&
      res.openRequests.length === 0 &&
      res.completedTrips.length === 0 &&
      !res.passengerActiveRequest &&
      res.transactions.length === 0 &&
      !res.settings;

    if (isEmptyDb) {
      await seedEmptySupabaseTables(res.schemaHints);
      return;
    }

    setState((prev) => {
      const nextDrivers = res.drivers.length > 0 ? res.drivers : prev.drivers;
      const validDriverId = nextDrivers.some((d) => d.id === prev.selectedDriverId)
        ? prev.selectedDriverId
        : nextDrivers[0]?.id || prev.selectedDriverId;

      return {
        ...prev,
        drivers: nextDrivers,
        openRequests: res.openRequests,
        passengerActiveRequest: res.passengerActiveRequest,
        completedTrips: res.completedTrips,
        passengerOffers: res.offers,
        transactions: res.transactions,
        settings: res.settings ?? prev.settings,
        selectedDriverId: validDriverId,
      };
    });
  }, []);

  useEffect(() => {
    if (!supabase) {
      setRealtimeStatus('error');
      return;
    }

    const client = supabase;
    void hydrateFromSupabase();

    const channel = client
      .channel('kfs-realtime-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'drivers' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = String((payload.old as RowRecord)?.id || '');
            if (!oldId) return;
            setState((prev) => ({
              ...prev,
              drivers: prev.drivers.filter((d) => d.id !== oldId),
            }));
            return;
          }
          const incoming = mapRowToDriver(payload.new as RowRecord);
          setState((prev) => ({
            ...prev,
            drivers: upsertById(prev.drivers, incoming, true),
          }));
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rides' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = String((payload.old as RowRecord)?.id || '');
            if (!oldId) return;
            setState((prev) => ({
              ...prev,
              openRequests: prev.openRequests.filter((r) => r.id !== oldId),
              passengerActiveRequest:
                prev.passengerActiveRequest?.id === oldId
                  ? null
                  : prev.passengerActiveRequest,
            }));
            return;
          }
          const { ride, completedTrip } = mapRowToRide(payload.new as RowRecord);
          setState((prev) => {
            if (ride.status === 'completed') {
              return {
                ...prev,
                openRequests: prev.openRequests.filter((r) => r.id !== ride.id),
                passengerActiveRequest:
                  prev.passengerActiveRequest?.id === ride.id
                    ? ride
                    : prev.passengerActiveRequest,
                completedTrips: completedTrip
                  ? upsertById(prev.completedTrips, completedTrip, true)
                  : prev.completedTrips,
              };
            }
            if (ride.status === 'cancelled') {
              return {
                ...prev,
                openRequests: prev.openRequests.filter((r) => r.id !== ride.id),
                passengerActiveRequest:
                  prev.passengerActiveRequest?.id === ride.id
                    ? null
                    : prev.passengerActiveRequest,
              };
            }
            const isPassengerRow =
              prev.passengerActiveRequest?.id === ride.id ||
              (ride.isFromPassengerMode && !prev.passengerActiveRequest);
            if (isPassengerRow) {
              return {
                ...prev,
                passengerActiveRequest: ride,
              };
            }
            return {
              ...prev,
              openRequests: upsertById(prev.openRequests, ride, true),
            };
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ride_offers' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = String((payload.old as RowRecord)?.id || '');
            if (!oldId) return;
            setState((prev) => ({
              ...prev,
              passengerOffers: prev.passengerOffers.filter((o) => o.id !== oldId),
            }));
            return;
          }
          const incoming = mapRowToOffer(payload.new as RowRecord);
          setState((prev) => ({
            ...prev,
            passengerOffers: upsertById(prev.passengerOffers, incoming, true),
          }));
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'wallet_transactions' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = String((payload.old as RowRecord)?.id || '');
            if (!oldId) return;
            setState((prev) => ({
              ...prev,
              transactions: prev.transactions.filter((t) => t.id !== oldId),
            }));
            return;
          }
          const incoming = mapRowToTx(payload.new as RowRecord);
          setState((prev) => ({
            ...prev,
            transactions: upsertById(prev.transactions, incoming, true),
          }));
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'platform_settings' },
        (payload) => {
          if (payload.eventType === 'DELETE') return;
          const incoming = mapRowToSettings(payload.new as RowRecord);
          setState((prev) => ({
            ...prev,
            settings: incoming,
          }));
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('connected');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeStatus('error');
        }
      });

    return () => {
      void client.removeChannel(channel);
    };
  }, [hydrateFromSupabase]);

  const handleResetDemo = () => {
    const fresh: PersistedState = {
      drivers: INITIAL_DRIVERS,
      completedTrips: INITIAL_COMPLETED_TRIPS,
      transactions: INITIAL_TRANSACTIONS,
      settings: INITIAL_SETTINGS,
      openRequests: INITIAL_OPEN_REQUESTS,
      passengerActiveRequest: null,
      passengerOffers: [],
      selectedDriverId: INITIAL_DRIVERS[0].id,
    };
    setState(fresh);
    setLastReceipt(null);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    void seedEmptySupabaseTables(schemaHintsRef.current);
    showToast('تمت إعادة ضبط بيانات محافظة كفر الشيخ بنجاح');
  };

  // Build simulated driver offers tailored to Kafr El-Sheikh vehicles (Toktok / Motorcycle / Car)
  const buildSimulatedOffers = (
    request: RideRequest,
    availableDrivers: Driver[],
    minWalletLimit: number
  ): DriverOffer[] => {
    const eligible = availableDrivers.filter(
      (d) =>
        d.status === 'active' &&
        d.isOnline &&
        !isDriverWalletBlocked(d.walletBalance, minWalletLimit)
    );

    const poolByVehicle: Record<
      VehicleType,
      { name: string; model: string; plate: string; color: string; rating: number; trips: number }[]
    > = {
      toktok: [
        {
          name: 'حمادة صبحي',
          model: 'توكتوك بجاج RE 2024',
          plate: 'ك ف ش 841',
          color: 'أسود / أصفر',
          rating: 4.9,
          trips: 612,
        },
        {
          name: 'سعيد عبد الله',
          model: 'توكتوك TVS كينج',
          plate: 'ك ف ش 319',
          color: 'أصفر',
          rating: 4.8,
          trips: 428,
        },
        {
          name: 'إبراهيم الشهاوي',
          model: 'توكتوك بجاج 2022',
          plate: 'ك ف ش 507',
          color: 'أسود',
          rating: 4.7,
          trips: 295,
        },
      ],
      motorcycle: [
        {
          name: 'أشرف المغازي',
          model: 'هوجان F250',
          plate: 'ل هـ س 612',
          color: 'أحمر',
          rating: 4.9,
          trips: 480,
        },
        {
          name: 'وليد الدسوقي',
          model: 'بجاج بوكسر 150',
          plate: 'ل هـ م 204',
          color: 'أسود',
          rating: 4.8,
          trips: 315,
        },
        {
          name: 'علاء رزق',
          model: 'دايون 4',
          plate: 'ل هـ أ 893',
          color: 'أزرق',
          rating: 4.7,
          trips: 220,
        },
      ],
      car: [
        {
          name: 'طارق عبد الحميد',
          model: 'هيونداي أكسنت RB 2022',
          plate: 'ل ط أ 519',
          color: 'فضي',
          rating: 4.9,
          trips: 382,
        },
        {
          name: 'إسلام نبيل',
          model: 'نيسان صني 2023',
          plate: 'ل م ي 248',
          color: 'أبيض',
          rating: 4.8,
          trips: 274,
        },
        {
          name: 'محمد صلاح الدين',
          model: 'شيفروليه أفيو 2021',
          plate: 'ل ب د 693',
          color: 'رمادي',
          rating: 4.7,
          trips: 195,
        },
      ],
    };

    const selectedPool = poolByVehicle[request.vehicleType];
    const matchingReal = eligible.find((d) => d.vehicleType === request.vehicleType);

    return selectedPool.map((sim, idx) => {
      const fareDelta =
        idx === 0
          ? 0
          : idx === 1
          ? 5
          : request.offeredFare < request.fairPrice
          ? 10
          : 5;

      return {
        id: `OFF-${Date.now()}-${idx}`,
        requestId: request.id,
        driverId: idx === 0 && matchingReal ? matchingReal.id : `sim-${request.vehicleType}-${idx}`,
        driverName: idx === 0 && matchingReal ? matchingReal.name : sim.name,
        carModel: idx === 0 && matchingReal ? matchingReal.carModel : sim.model,
        plateNumber: idx === 0 && matchingReal ? matchingReal.plateNumber : sim.plate,
        carColor: idx === 0 && matchingReal ? matchingReal.carColor : sim.color,
        rating: idx === 0 && matchingReal ? matchingReal.rating : sim.rating,
        totalTrips: idx === 0 && matchingReal ? matchingReal.completedTrips : sim.trips,
        etaMinutes: idx === 0 ? 3 : idx === 1 ? 5 : 7,
        proposedFare: Math.max(10, request.offeredFare + fareDelta),
        isPassengerPrice: fareDelta === 0,
        status: 'pending',
        createdAt: getShortTime(),
        source: 'simulated',
      };
    });
  };

  // PASSENGER ACTIONS
  const handleCreatePassengerRequest = (payload: {
    tripScope: TripScope;
    pickupCenterId: string;
    pickupDistrict: string;
    pickupLandmark: string;
    dropoffCenterId: string;
    dropoffDistrict: string;
    dropoffLandmark: string;
    vehicleType: VehicleType;
    offeredFare: number;
    notes: string;
  }) => {
    const est = estimateKfsRoute({
      tripScope: payload.tripScope,
      pickupCenterId: payload.pickupCenterId,
      pickupDistrict: payload.pickupDistrict,
      dropoffCenterId: payload.dropoffCenterId,
      dropoffDistrict: payload.dropoffDistrict,
    });
    const fair = calculateKfsFairPrice(est.distanceKm, payload.vehicleType, payload.tripScope);

    const sanitizedFare = Math.max(10, Math.round(Number(payload.offeredFare) || 0));

    const newReq: RideRequest = {
      id: `REQ-${Math.floor(100 + Math.random() * 899)}`,
      passengerName: 'أنت (الراكب)',
      passengerRating: 4.9,
      tripScope: payload.tripScope,
      pickupCenterId: payload.pickupCenterId,
      pickupDistrict: payload.pickupDistrict,
      pickupLandmark: payload.pickupLandmark,
      dropoffCenterId: payload.dropoffCenterId,
      dropoffDistrict: payload.dropoffDistrict,
      dropoffLandmark: payload.dropoffLandmark,
      vehicleType: payload.vehicleType,
      distanceKm: est.distanceKm,
      estimatedMinutes: est.estimatedMinutes,
      fairPrice: fair,
      offeredFare: sanitizedFare,
      notes: payload.notes,
      status: 'bidding',
      createdAt: 'الآن',
      isFromPassengerMode: true,
      chatMessages: [],
    };

    const simOffers = buildSimulatedOffers(
      newReq,
      state.drivers,
      state.settings.minWalletLimit
    );

    setState((prev) => ({
      ...prev,
      passengerActiveRequest: newReq,
      passengerOffers: simOffers,
    }));
    void syncUpsertRide(newReq, undefined, schemaHintsRef.current.ridesCamel);
    void syncUpsertOffers(simOffers, schemaHintsRef.current.offersCamel);
    showToast('تم إرسال طلبك للكباتن القريبين في كفر الشيخ');
  };

  const handleUpdatePassengerFare = (newFare: number) => {
    const sanitized = Math.max(10, Math.round(Number(newFare) || 0));
    const current = state.passengerActiveRequest;
    if (current && current.status === 'bidding') {
      void syncUpsertRide(
        { ...current, offeredFare: sanitized },
        undefined,
        schemaHintsRef.current.ridesCamel
      );
    }
    setState((prev) => {
      if (!prev.passengerActiveRequest || prev.passengerActiveRequest.status !== 'bidding') {
        return prev;
      }
      return {
        ...prev,
        passengerActiveRequest: {
          ...prev.passengerActiveRequest,
          offeredFare: sanitized,
        },
      };
    });
  };

  const handleCancelPassengerRequest = () => {
    const current = state.passengerActiveRequest;
    if (current) {
      void syncUpsertRide(
        { ...current, status: 'cancelled' },
        undefined,
        schemaHintsRef.current.ridesCamel
      );
    }
    setState((prev) => ({
      ...prev,
      passengerActiveRequest: null,
      passengerOffers: [],
    }));
    showToast('تم إلغاء طلب المشوار');
  };

  const handleSkipRating = () => {
    setState((prev) => ({
      ...prev,
      passengerActiveRequest: null,
      passengerOffers: [],
    }));
  };

  const handleAcceptOffer = (offer: DriverOffer) => {
    const safeProposedFare = Math.max(10, Number(offer.proposedFare) || 0);
    const currentReq = state.passengerActiveRequest;
    if (
      currentReq &&
      currentReq.status === 'bidding' &&
      offer.requestId === currentReq.id
    ) {
      const updatedOffers: DriverOffer[] = state.passengerOffers.map((o) => ({
        ...o,
        status: o.id === offer.id ? 'accepted' : 'rejected',
      }));
      const updatedReq: RideRequest = {
        ...currentReq,
        status: 'driver_assigned',
        assignedDriverId: offer.driverId,
        assignedOffer: { ...offer, status: 'accepted', proposedFare: safeProposedFare },
        finalFare: safeProposedFare,
      };
      void syncUpsertRide(updatedReq, undefined, schemaHintsRef.current.ridesCamel);
      void syncUpsertOffers(updatedOffers, schemaHintsRef.current.offersCamel);
    }
    setState((prev) => {
      if (
        !prev.passengerActiveRequest ||
        prev.passengerActiveRequest.status !== 'bidding' ||
        offer.requestId !== prev.passengerActiveRequest.id
      ) {
        return prev;
      }
      const updatedOffers: DriverOffer[] = prev.passengerOffers.map((o) => ({
        ...o,
        status: o.id === offer.id ? 'accepted' : 'rejected',
      }));
      const updatedReq: RideRequest = {
        ...prev.passengerActiveRequest,
        status: 'driver_assigned',
        assignedDriverId: offer.driverId,
        assignedOffer: { ...offer, status: 'accepted', proposedFare: safeProposedFare },
        finalFare: safeProposedFare,
      };
      return {
        ...prev,
        passengerActiveRequest: updatedReq,
        passengerOffers: updatedOffers,
      };
    });
    showToast(`تم قبول عرض كابتن ${offer.driverName} — الكابتن في الطريق إليك`);
  };

  const handleDeclineOffer = (offerId: string) => {
    const target = state.passengerOffers.find((o) => o.id === offerId);
    if (target) {
      void syncUpsertOffers(
        [{ ...target, status: 'rejected' }],
        schemaHintsRef.current.offersCamel
      );
    }
    setState((prev) => ({
      ...prev,
      passengerOffers: prev.passengerOffers.map((o) =>
        o.id === offerId ? { ...o, status: 'rejected' } : o
      ),
    }));
  };

  // COMPLETE TRIP & AUTOMATIC COMMISSION DEDUCTION ENGINE
  const finalizeTripAndDeductCommission = (
    prev: PersistedState,
    tripToFinish: RideRequest
  ): {
    nextState: PersistedState;
    receipt: TripReceipt | null;
    finishedTrip?: RideRequest;
    completedTripRecord?: CompletedTrip;
    updatedDriverRecord?: Driver;
    newTxRecord?: WalletTransaction;
  } => {
    // Hard guard against double-completion / double-deduction
    if (tripToFinish.status === 'completed' || tripToFinish.status === 'cancelled') {
      return { nextState: prev, receipt: null };
    }

    const rawFare =
      tripToFinish.finalFare ??
      tripToFinish.assignedOffer?.proposedFare ??
      tripToFinish.offeredFare;
    const finalFare = Math.max(0, Math.round((Number(rawFare) || 0) * 100) / 100);

    const assignedDriverId =
      tripToFinish.assignedDriverId || tripToFinish.assignedOffer?.driverId;
    const realDriver = prev.drivers.find((d) => d.id === assignedDriverId);

    const { revenueModel } = prev.settings;
    const safeRate = Math.max(0, Number(prev.settings.commissionRate) || 0);
    const commissionAmount =
      revenueModel === 'percentage'
        ? Math.round(((finalFare * safeRate) / 100) * 100) / 100
        : 0;
    const driverNetProfit = Math.round((finalFare - commissionAmount) * 100) / 100;

    const pickupC = getCenterById(tripToFinish.pickupCenterId);
    const dropoffC = getCenterById(tripToFinish.dropoffCenterId);
    const tripCode = `TR-${Math.floor(2042 + prev.completedTrips.length)}`;
    const nowStr = getFormattedNow();

    const newCompletedTrip: CompletedTrip = {
      id: tripCode,
      dateTime: nowStr,
      tripScope: tripToFinish.tripScope,
      pickupLabel: `${pickupC.name} · ${tripToFinish.pickupDistrict}`,
      pickupLandmark: tripToFinish.pickupLandmark,
      dropoffLabel: `${dropoffC.name} · ${tripToFinish.dropoffDistrict}`,
      dropoffLandmark: tripToFinish.dropoffLandmark,
      distanceKm: tripToFinish.distanceKm,
      vehicleType: tripToFinish.vehicleType,
      passengerName: tripToFinish.passengerName,
      driverId: realDriver ? realDriver.id : assignedDriverId || 'sim-driver',
      driverName: realDriver
        ? realDriver.name
        : tripToFinish.assignedOffer?.driverName || 'كابتن الشريك',
      finalFare,
      revenueModel,
      commissionRate: revenueModel === 'percentage' ? safeRate : 0,
      platformProfit: commissionAmount,
      driverNetProfit,
      paymentMethod: 'كاش',
    };

    let updatedDrivers = prev.drivers;
    let updatedTransactions = prev.transactions;
    let receipt: TripReceipt | null = null;
    let updatedDriverRecord: Driver | undefined;
    let newTxRecord: WalletTransaction | undefined;

    if (realDriver) {
      const prevBal = Number(realDriver.walletBalance) || 0;
      const newBal = Math.round((prevBal - commissionAmount) * 100) / 100;

      updatedDriverRecord = {
        ...realDriver,
        walletBalance: newBal,
        completedTrips: realDriver.completedTrips + 1,
      };

      updatedDrivers = prev.drivers.map((d) =>
        d.id === realDriver.id ? updatedDriverRecord! : d
      );

      if (commissionAmount > 0) {
        newTxRecord = {
          id: `TX-${9006 + prev.transactions.length}`,
          dateTime: nowStr,
          driverId: realDriver.id,
          driverName: realDriver.name,
          type: 'commission_deduction',
          label: `خصم عمولة مشوار #${tripCode}`,
          amount: -commissionAmount,
          balanceAfter: newBal,
          methodOrRef: tripCode,
          note: `عمولة ${safeRate}% من أجرة ${finalFare} ج.م`,
        };
        updatedTransactions = [newTxRecord, ...prev.transactions];
      }

      receipt = {
        tripId: tripCode,
        totalCashCollected: finalFare,
        commissionDeducted: commissionAmount,
        commissionRate: revenueModel === 'percentage' ? safeRate : 0,
        revenueModel,
        driverNetProfit,
        previousBalance: prevBal,
        newWalletBalance: newBal,
        pickupLabel: `${pickupC.name} (${tripToFinish.pickupDistrict})`,
        dropoffLabel: `${dropoffC.name} (${tripToFinish.dropoffDistrict})`,
      };
    }

    const finishedTrip: RideRequest = {
      ...tripToFinish,
      status: 'completed',
      finalFare,
    };

    const isPassengerActive = prev.passengerActiveRequest?.id === tripToFinish.id;

    return {
      nextState: {
        ...prev,
        drivers: updatedDrivers,
        completedTrips: [newCompletedTrip, ...prev.completedTrips],
        transactions: updatedTransactions,
        passengerActiveRequest: isPassengerActive
          ? finishedTrip
          : prev.passengerActiveRequest,
        openRequests: prev.openRequests.map((r) =>
          r.id === tripToFinish.id ? finishedTrip : r
        ),
      },
      receipt,
      finishedTrip,
      completedTripRecord: newCompletedTrip,
      updatedDriverRecord,
      newTxRecord,
    };
  };

  const handleUpdateTripStatus = (requestId: string, nextStatus: TripStatus) => {
    const target =
      state.passengerActiveRequest?.id === requestId
        ? state.passengerActiveRequest
        : state.openRequests.find((r) => r.id === requestId);

    if (!target || target.status === 'completed' || target.status === 'cancelled') {
      return;
    }

    if (nextStatus === 'completed') {
      if (completingIdsRef.current.has(requestId)) {
        return;
      }
      completingIdsRef.current.add(requestId);
      const {
        nextState,
        receipt,
        finishedTrip,
        completedTripRecord,
        updatedDriverRecord,
        newTxRecord,
      } = finalizeTripAndDeductCommission(state, target);
      setState(nextState);
      if (receipt) {
        setLastReceipt(receipt);
      }
      if (finishedTrip) {
        void syncUpsertRide(
          finishedTrip,
          completedTripRecord,
          schemaHintsRef.current.ridesCamel
        );
      }
      if (updatedDriverRecord) {
        void syncUpsertDriver(updatedDriverRecord, schemaHintsRef.current.driversCamel);
      }
      if (newTxRecord) {
        void syncUpsertTransaction(newTxRecord, schemaHintsRef.current.txCamel);
      }
      showToast(
        state.settings.revenueModel === 'percentage'
          ? 'تم إنهاء المشوار وخصم العمولة من المحفظة تلقائياً'
          : 'تم إنهاء المشوار وتسجيله (نظام الاشتراك الثابت — 0 ج.م عمولة)'
      );
      setTimeout(() => {
        completingIdsRef.current.delete(requestId);
      }, 1000);
      return;
    }

    const updatedRide: RideRequest = { ...target, status: nextStatus };
    void syncUpsertRide(updatedRide, undefined, schemaHintsRef.current.ridesCamel);

    setState((prev) => {
      const prevTarget =
        prev.passengerActiveRequest?.id === requestId
          ? prev.passengerActiveRequest
          : prev.openRequests.find((r) => r.id === requestId);
      if (!prevTarget) return prev;

      const updated: RideRequest = { ...prevTarget, status: nextStatus };
      return {
        ...prev,
        passengerActiveRequest:
          prev.passengerActiveRequest?.id === requestId
            ? updated
            : prev.passengerActiveRequest,
        openRequests: prev.openRequests.map((r) => (r.id === requestId ? updated : r)),
      };
    });

    if (nextStatus === 'arrived') {
      showToast('تم تحديث الحالة: الكابتن وصل نقطة الانطلاق');
    } else if (nextStatus === 'in_progress') {
      showToast('تم بدء المشوار');
    }
  };

  const handleSendChat = (
    requestId: string,
    text: string,
    sender: 'passenger' | 'driver'
  ) => {
    const currentTarget =
      state.passengerActiveRequest?.id === requestId
        ? state.passengerActiveRequest
        : state.openRequests.find((r) => r.id === requestId);
    if (currentTarget) {
      const senderName =
        sender === 'passenger'
          ? currentTarget.passengerName
          : currentTarget.assignedOffer?.driverName || 'الكابتن';
      const msg = {
        id: `MSG-${Date.now()}`,
        sender,
        senderName,
        text,
        timestamp: getShortTime(),
      };
      const updated = {
        ...currentTarget,
        chatMessages: [...currentTarget.chatMessages, msg],
      };
      void syncUpsertRide(updated, undefined, schemaHintsRef.current.ridesCamel);

      setState((prev) => ({
        ...prev,
        passengerActiveRequest:
          prev.passengerActiveRequest?.id === requestId
            ? updated
            : prev.passengerActiveRequest,
        openRequests: prev.openRequests.map((r) => (r.id === requestId ? updated : r)),
      }));
    }
  };

  const handleSubmitRating = (stars: number, comment: string) => {
    const req = state.passengerActiveRequest;
    if (req) {
      const driverId = req.assignedDriverId;
      const targetDriver = driverId
        ? state.drivers.find((d) => d.id === driverId)
        : undefined;
      if (targetDriver) {
        const total = targetDriver.rating * targetDriver.ratingCount + stars;
        const count = targetDriver.ratingCount + 1;
        const ratedDriver: Driver = {
          ...targetDriver,
          rating: Math.round((total / count) * 10) / 10,
          ratingCount: count,
        };
        void syncUpsertDriver(ratedDriver, schemaHintsRef.current.driversCamel);
      }
      const matchedCompleted = state.completedTrips.find(
        (ct, idx) => idx === 0 && ct.passengerName === req.passengerName
      );
      void syncUpsertRide(
        { ...req, ratingSubmitted: stars, ratingComment: comment },
        matchedCompleted
          ? { ...matchedCompleted, passengerRating: stars, passengerComment: comment }
          : undefined,
        schemaHintsRef.current.ridesCamel
      );
    }

    setState((prev) => {
      const currReq = prev.passengerActiveRequest;
      if (!currReq) return prev;
      const driverId = currReq.assignedDriverId;

      const updatedDrivers = driverId
        ? prev.drivers.map((d) => {
            if (d.id !== driverId) return d;
            const total = d.rating * d.ratingCount + stars;
            const count = d.ratingCount + 1;
            return {
              ...d,
              rating: Math.round((total / count) * 10) / 10,
              ratingCount: count,
            };
          })
        : prev.drivers;

      const updatedCompleted = prev.completedTrips.map((ct, idx) =>
        idx === 0 && ct.passengerName === currReq.passengerName
          ? { ...ct, passengerRating: stars, passengerComment: comment }
          : ct
      );

      return {
        ...prev,
        drivers: updatedDrivers,
        completedTrips: updatedCompleted,
        passengerActiveRequest: null,
        passengerOffers: [],
      };
    });
    showToast('شكراً لتقييمك! نتمنى لك مشاوير آمنة في كفر الشيخ');
  };

  // DRIVER ACTIONS
  const handleToggleDriverOnline = (driverId: string) => {
    const target = state.drivers.find((d) => d.id === driverId);
    if (target) {
      void syncUpsertDriver(
        { ...target, isOnline: !target.isOnline },
        schemaHintsRef.current.driversCamel
      );
    }
    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) =>
        d.id === driverId ? { ...d, isOnline: !d.isOnline } : d
      ),
    }));
  };

  const handleRegisterDriver = (payload: {
    name: string;
    phone: string;
    centerName: string;
    vehicleType: VehicleType;
    carModel: string;
    plateNumber: string;
    carColor: string;
  }) => {
    const bonusAmount = Math.max(0, state.settings.welcomeBonus ?? 20);
    const newDriver: Driver = {
      id: `drv-${Date.now()}`,
      name: payload.name,
      phone: payload.phone,
      centerName: payload.centerName,
      vehicleType: payload.vehicleType,
      carModel: payload.carModel,
      plateNumber: payload.plateNumber,
      carColor: payload.carColor,
      rating: 5.0,
      ratingCount: 1,
      completedTrips: 0,
      walletBalance: bonusAmount,
      status: 'active',
      isOnline: true,
    };

    const welcomeTx: WalletTransaction | null =
      bonusAmount > 0
        ? {
            id: `TX-${9006 + state.transactions.length}`,
            dateTime: getFormattedNow(),
            driverId: newDriver.id,
            driverName: newDriver.name,
            type: 'welcome_bonus',
            label: 'رصيد ترحيبي مجاني عند التسجيل',
            amount: bonusAmount,
            balanceAfter: bonusAmount,
            methodOrRef: 'مكافأة تسجيل',
            note: `تفعيل حساب ${payload.centerName}`,
          }
        : null;

    setState((prev) => ({
      ...prev,
      drivers: [newDriver, ...prev.drivers],
      transactions: welcomeTx ? [welcomeTx, ...prev.transactions] : prev.transactions,
      selectedDriverId: newDriver.id,
    }));
    void syncUpsertDriver(newDriver, schemaHintsRef.current.driversCamel);
    if (welcomeTx) {
      void syncUpsertTransaction(welcomeTx, schemaHintsRef.current.txCamel);
    }
    showToast(
      bonusAmount > 0
        ? `تم تسجيل الكابتن ${payload.name} وإضافة ${bonusAmount} ج.م رصيد ترحيبي`
        : `تم تسجيل الكابتن ${payload.name} بنجاح`
    );
  };

  const createOfferFromDriver = (
    req: RideRequest,
    driver: Driver,
    fare: number
  ): DriverOffer => ({
    id: `OFF-LIVE-${Date.now()}`,
    requestId: req.id,
    driverId: driver.id,
    driverName: driver.name,
    carModel: driver.carModel,
    plateNumber: driver.plateNumber,
    carColor: driver.carColor,
    rating: driver.rating,
    totalTrips: driver.completedTrips,
    etaMinutes: 3,
    proposedFare: Math.max(10, Math.round(Number(fare) || 0)),
    isPassengerPrice: fare === req.offeredFare,
    status: 'pending',
    createdAt: getShortTime(),
    source: 'live_driver',
  });

  const handleDriverAcceptAtPassengerPrice = (req: RideRequest, driver: Driver) => {
    if (
      isDriverWalletBlocked(driver.walletBalance, state.settings.minWalletLimit) ||
      driver.status === 'suspended' ||
      req.status !== 'bidding' ||
      req.vehicleType !== driver.vehicleType
    ) {
      return;
    }

    const safeFare = Math.max(10, Math.round(Number(req.offeredFare) || 0));
    const offer = createOfferFromDriver(req, driver, safeFare);

    if (req.isFromPassengerMode) {
      setState((prev) => ({
        ...prev,
        passengerOffers: [
          offer,
          ...prev.passengerOffers.filter((o) => o.driverId !== driver.id),
        ],
      }));
      void syncUpsertOffers([offer], schemaHintsRef.current.offersCamel);
      showToast('تم إرسال قبولك بالسعر المقترح إلى واجهة الراكب');
    } else {
      const acceptedOffer: DriverOffer = { ...offer, status: 'accepted' };
      const updatedReq: RideRequest = {
        ...req,
        status: 'driver_assigned',
        assignedDriverId: driver.id,
        assignedOffer: acceptedOffer,
        finalFare: safeFare,
      };
      setState((prev) => ({
        ...prev,
        openRequests: prev.openRequests.map((r) =>
          r.id === req.id && r.status === 'bidding' ? updatedReq : r
        ),
      }));
      void syncUpsertRide(updatedReq, undefined, schemaHintsRef.current.ridesCamel);
      void syncUpsertOffers([acceptedOffer], schemaHintsRef.current.offersCamel);
      showToast(`تم قبول المشوار بسعر ${safeFare} ج.م — توجه لنقطة الانطلاق`);
    }
  };

  const handleDriverSendCounterOffer = (
    req: RideRequest,
    driver: Driver,
    proposedFare: number
  ) => {
    const safeFare = Math.round(Number(proposedFare) || 0);
    if (
      isDriverWalletBlocked(driver.walletBalance, state.settings.minWalletLimit) ||
      driver.status === 'suspended' ||
      req.status !== 'bidding' ||
      req.vehicleType !== driver.vehicleType ||
      !Number.isFinite(safeFare) ||
      safeFare < 10
    ) {
      return;
    }

    const offer = createOfferFromDriver(req, driver, safeFare);

    if (req.isFromPassengerMode) {
      setState((prev) => ({
        ...prev,
        passengerOffers: [
          offer,
          ...prev.passengerOffers.filter((o) => o.driverId !== driver.id),
        ],
      }));
      void syncUpsertOffers([offer], schemaHintsRef.current.offersCamel);
      showToast(`تم إرسال عرضك (${safeFare} ج.م) إلى واجهة الراكب`);
    } else {
      const acceptedOffer: DriverOffer = { ...offer, status: 'accepted' };
      const updatedReq: RideRequest = {
        ...req,
        status: 'driver_assigned',
        assignedDriverId: driver.id,
        assignedOffer: acceptedOffer,
        finalFare: safeFare,
      };
      setState((prev) => ({
        ...prev,
        openRequests: prev.openRequests.map((r) =>
          r.id === req.id && r.status === 'bidding' ? updatedReq : r
        ),
      }));
      void syncUpsertRide(updatedReq, undefined, schemaHintsRef.current.ridesCamel);
      void syncUpsertOffers([acceptedOffer], schemaHintsRef.current.offersCamel);
      showToast(`وافق الراكب ${req.passengerName} على عرضك (${safeFare} ج.م)`);
    }
  };

  // ADMIN ACTIONS
  const handleSaveSettings = (next: PlatformSettings) => {
    setState((prev) => ({
      ...prev,
      settings: next,
    }));
    void syncUpsertSettings(
      next,
      schemaHintsRef.current.settingsRowId,
      schemaHintsRef.current.settingsCamel
    );
  };

  const handleTopUpDriver = (
    driverId: string,
    amount: number,
    method: TopUpMethod,
    note: string
  ) => {
    const numericAmount = Math.round(Number(amount) * 100) / 100;
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      showToast('يجب أن يكون مبلغ الشحن أكبر من 0 ج.م');
      return;
    }

    const target = state.drivers.find((d) => d.id === driverId);
    if (!target) return;
    const newBalance =
      Math.round((Number(target.walletBalance) + numericAmount) * 100) / 100;
    const updatedDriver: Driver = { ...target, walletBalance: newBalance };
    const newTx: WalletTransaction = {
      id: `TX-${9006 + state.transactions.length}`,
      dateTime: getFormattedNow(),
      driverId: target.id,
      driverName: target.name,
      type: 'wallet_topup',
      label: `شحن محفظة — ${method}`,
      amount: numericAmount,
      balanceAfter: newBalance,
      methodOrRef: method,
      note: note || 'تمت التسوية بواسطة الإدارة',
    };

    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === driverId ? updatedDriver : d)),
      transactions: [newTx, ...prev.transactions],
    }));
    void syncUpsertDriver(updatedDriver, schemaHintsRef.current.driversCamel);
    void syncUpsertTransaction(newTx, schemaHintsRef.current.txCamel);
    showToast(`تم شحن رصيد المحفظة (+${numericAmount} ج.م) وتحديث السجل المالي`);
  };

  const handleReplenishRequests = () => {
    const stamp = Date.now();
    const freshSeeded: RideRequest[] = INITIAL_OPEN_REQUESTS.map((r, idx) => ({
      ...r,
      id: `REQ-${Math.floor(510 + (stamp % 300) + idx)}`,
      status: 'bidding',
      createdAt: 'الآن',
      chatMessages: [],
    }));
    setState((prev) => ({
      ...prev,
      openRequests: [
        ...prev.openRequests.filter((r) => r.status !== 'completed'),
        ...freshSeeded,
      ],
    }));
    void Promise.all(
      freshSeeded.map((r) =>
        syncUpsertRide(r, undefined, schemaHintsRef.current.ridesCamel)
      )
    );
    showToast('تم جلب طلبات مشاوير جديدة في كفر الشيخ');
  };

  const handleToggleDriverStatus = (driverId: string) => {
    const target = state.drivers.find((d) => d.id === driverId);
    if (target) {
      const updatedDriver: Driver = {
        ...target,
        status: target.status === 'active' ? 'suspended' : 'active',
      };
      void syncUpsertDriver(updatedDriver, schemaHintsRef.current.driversCamel);
    }
    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) =>
        d.id === driverId
          ? { ...d, status: d.status === 'active' ? 'suspended' : 'active' }
          : d
      ),
    }));
  };

  const handleChargeSubscription = (driverId: string) => {
    const target = state.drivers.find((d) => d.id === driverId);
    if (!target) return;
    const fee =
      state.settings.subscriptionCadence === 'daily'
        ? state.settings.subscriptionDailyFee
        : state.settings.subscriptionMonthlyFee;
    const cadenceLabel =
      state.settings.subscriptionCadence === 'daily' ? 'يومي' : 'شهري';
    const newBal = Math.round((target.walletBalance - fee) * 100) / 100;
    const updatedDriver: Driver = { ...target, walletBalance: newBal };
    const newTx: WalletTransaction = {
      id: `TX-${9006 + state.transactions.length}`,
      dateTime: getFormattedNow(),
      driverId: target.id,
      driverName: target.name,
      type: 'subscription_fee',
      label: `رسوم اشتراك ${cadenceLabel}`,
      amount: -fee,
      balanceAfter: newBal,
      methodOrRef: `اشتراك ${cadenceLabel}`,
      note: `تفعيل باقة الاشتراك ال${cadenceLabel}`,
    };

    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === driverId ? updatedDriver : d)),
      transactions: [newTx, ...prev.transactions],
    }));
    void syncUpsertDriver(updatedDriver, schemaHintsRef.current.driversCamel);
    void syncUpsertTransaction(newTx, schemaHintsRef.current.txCamel);
    showToast('تم تحصيل رسوم الاشتراك الثابت وتسجيلها في الإيرادات');
  };

  const activeDriverTrip = useMemo(() => {
    if (
      state.passengerActiveRequest &&
      state.passengerActiveRequest.assignedDriverId === state.selectedDriverId &&
      ['driver_assigned', 'arrived', 'in_progress'].includes(
        state.passengerActiveRequest.status
      )
    ) {
      return state.passengerActiveRequest;
    }
    return (
      state.openRequests.find(
        (r) =>
          r.assignedDriverId === state.selectedDriverId &&
          ['driver_assigned', 'arrived', 'in_progress'].includes(r.status)
      ) || null
    );
  }, [state.passengerActiveRequest, state.openRequests, state.selectedDriverId]);

  const selectedDriver = useMemo(
    () => state.drivers.find((d) => d.id === state.selectedDriverId) || state.drivers[0],
    [state.drivers, state.selectedDriverId]
  );

  // Strict vehicle-type matching: Toktok sees only Toktok, Motorcycle sees only Motorcycle, Car sees only Car
  const driverFeedRequests = useMemo(() => {
    const list: RideRequest[] = [];
    if (
      state.passengerActiveRequest &&
      state.passengerActiveRequest.status === 'bidding' &&
      state.passengerActiveRequest.vehicleType === selectedDriver.vehicleType
    ) {
      list.push(state.passengerActiveRequest);
    }
    for (const req of state.openRequests) {
      if (req.status === 'bidding' && req.vehicleType === selectedDriver.vehicleType) {
        list.push(req);
      }
    }
    return list;
  }, [state.passengerActiveRequest, state.openRequests, selectedDriver.vehicleType]);

  const pendingPassengerOffers = useMemo(
    () => state.passengerOffers.filter((o) => o.status === 'pending'),
    [state.passengerOffers]
  );

  const submittedOfferRequestIds = useMemo(() => {
    return pendingPassengerOffers
      .filter((o) => o.driverId === state.selectedDriverId && o.source === 'live_driver')
      .map((o) => o.requestId);
  }, [pendingPassengerOffers, state.selectedDriverId]);

  const activeTripsCount =
    (state.passengerActiveRequest &&
    ['driver_assigned', 'arrived', 'in_progress'].includes(
      state.passengerActiveRequest.status
    )
      ? 1
      : 0) +
    state.openRequests.filter((r) =>
      ['driver_assigned', 'arrived', 'in_progress'].includes(r.status)
    ).length;

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <TopRoleBar
        activeRole={activeRole}
        onSelectRole={setActiveRole}
        onResetDemo={handleResetDemo}
        hasLivePassengerRequest={Boolean(
          state.passengerActiveRequest && state.passengerActiveRequest.status === 'bidding'
        )}
        liveOffersCount={pendingPassengerOffers.length}
        realtimeStatus={realtimeStatus}
      />

      {toastMsg && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold shadow-xl border border-slate-700 whitespace-nowrap">
          {toastMsg}
        </div>
      )}

      <main className="flex-1">
        {activeRole === 'passenger' && (
          <PassengerMode
            activeRequest={state.passengerActiveRequest}
            offers={pendingPassengerOffers}
            drivers={state.drivers}
            settings={state.settings}
            onCreateRequest={handleCreatePassengerRequest}
            onUpdateOfferedFare={handleUpdatePassengerFare}
            onCancelRequest={handleCancelPassengerRequest}
            onAcceptOffer={handleAcceptOffer}
            onDeclineOffer={handleDeclineOffer}
            onAdvanceTripStatus={(nextStatus) =>
              state.passengerActiveRequest &&
              handleUpdateTripStatus(state.passengerActiveRequest.id, nextStatus)
            }
            onSendChat={(text, sender) =>
              state.passengerActiveRequest &&
              handleSendChat(state.passengerActiveRequest.id, text, sender)
            }
            onSubmitRating={handleSubmitRating}
            onSkipRating={handleSkipRating}
            onSwitchToDriver={() => setActiveRole('driver')}
          />
        )}

        {activeRole === 'driver' && (
          <DriverMode
            drivers={state.drivers}
            selectedDriverId={state.selectedDriverId}
            onSelectDriverId={(id) => {
              setLastReceipt(null);
              setState((prev) => ({ ...prev, selectedDriverId: id }));
            }}
            onToggleOnline={handleToggleDriverOnline}
            onRegisterDriver={handleRegisterDriver}
            openRequests={driverFeedRequests}
            activeDriverTrip={activeDriverTrip}
            settings={state.settings}
            transactions={state.transactions}
            lastReceipt={lastReceipt}
            onClearReceipt={() => setLastReceipt(null)}
            onAcceptAtPassengerPrice={handleDriverAcceptAtPassengerPrice}
            onSendCounterOffer={handleDriverSendCounterOffer}
            onUpdateTripStatus={handleUpdateTripStatus}
            onSendChat={handleSendChat}
            onSwitchToAdmin={() => setActiveRole('admin')}
            onSwitchToPassenger={() => setActiveRole('passenger')}
            onReplenishRequests={handleReplenishRequests}
            submittedOfferRequestIds={submittedOfferRequestIds}
          />
        )}

        {activeRole === 'admin' && (
          <AdminDashboard
            drivers={state.drivers}
            completedTrips={state.completedTrips}
            activeTripsCount={activeTripsCount}
            transactions={state.transactions}
            settings={state.settings}
            onSaveSettings={handleSaveSettings}
            onTopUpDriver={handleTopUpDriver}
            onToggleDriverStatus={handleToggleDriverStatus}
            onChargeSubscription={handleChargeSubscription}
            onRegisterDriver={handleRegisterDriver}
            supabasePermissionDenied={supabasePermissionDenied}
            onRetrySupabaseSync={() => {
              void hydrateFromSupabase();
              showToast('جاري إعادة مزامنة الجداول مع Supabase...');
            }}
          />
        )}
      </main>
    </div>
  );
}
