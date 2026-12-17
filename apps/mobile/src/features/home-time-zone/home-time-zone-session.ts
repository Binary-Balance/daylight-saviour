import {
  getAustralianZone,
  normalizeAustralianZoneId,
} from '@daylight-saviour/domain';
import type {
  HomeTimeZoneErrorCode,
  HomeTimeZoneNoticeCode,
} from '@daylight-saviour/copy';

import type { StatusViewModel } from '../status/status-view-model';
import { createStatusViewModel } from '../status/status-view-model';
import type { TimeZoneDataPackSnapshot } from '../time-zone-data/time-zone-data-manager';
import type { HomeTimeZoneAdapters } from './home-time-zone-adapters';

export type HomeTimeZoneSessionSnapshot =
  | { readonly kind: 'loading' }
  | { readonly kind: 'load-error' }
  | {
      readonly currentTime: Pick<
        Extract<StatusViewModel, { readonly availability: 'ready' }>,
        'abbreviation' | 'clock'
      > | null;
      readonly friendlyZoneLabel: string;
      readonly kind: 'confirm';
      readonly saveError: HomeTimeZoneErrorCode | null;
      readonly saving: boolean;
      readonly zoneId: string;
    }
  | {
      readonly canCancel: boolean;
      readonly kind: 'choose';
      readonly notice: HomeTimeZoneNoticeCode | null;
      readonly saveError: HomeTimeZoneErrorCode | null;
      readonly saving: boolean;
    }
  | {
      readonly dataPackSnapshot: TimeZoneDataPackSnapshot;
      readonly kind: 'ready';
      readonly openingAcknowledgedEventAt: string | null;
      readonly secondaryCopyOpening: number;
      readonly uses24hourClock: boolean;
      readonly zoneId: string;
    };

export type HomeTimeZoneSessionEvent =
  | { readonly type: 'retry-load' }
  | { readonly type: 'choose-zone' }
  | { readonly type: 'cancel-selection' }
  | { readonly type: 'select-zone'; readonly zoneId: string }
  | { readonly type: 'acknowledge-aftermath'; readonly eventAt: string }
  | { readonly type: 'manual-refresh' }
  | { readonly type: 'permission-dialog' }
  | { readonly type: 'foreground' };

export interface HomeTimeZoneSession {
  readonly dispatch: (event: HomeTimeZoneSessionEvent) => void;
  readonly getSnapshot: () => HomeTimeZoneSessionSnapshot;
  readonly start: () => () => void;
  readonly subscribe: (listener: () => void) => () => void;
}

interface HomeTimeZoneSessionOptions {
  readonly adapters: HomeTimeZoneAdapters;
  readonly now?: () => Date;
}

type FlowState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'load-error' }
  | {
      readonly kind: 'confirm';
      readonly saveError: HomeTimeZoneErrorCode | null;
      readonly saving: boolean;
      readonly zoneId: string;
    }
  | {
      readonly kind: 'choose';
      readonly notice: HomeTimeZoneNoticeCode | null;
      readonly returnAcknowledgedEventAt: string | null;
      readonly returnZoneId: string | null;
      readonly saveError: HomeTimeZoneErrorCode | null;
      readonly saving: boolean;
    }
  | {
      readonly acknowledgedEventAt: string | null;
      readonly kind: 'ready';
      // Lags acknowledgedEventAt so an Aftermath that has just been
      // acknowledged stays on screen. It catches up when the app returns from
      // the background or the chooser closes, which is when Aftermath ends.
      readonly openingAcknowledgedEventAt: string | null;
      readonly zoneId: string;
    };

// The data pack manager reports its own outcome in its snapshot, an
// acknowledgement that is not saved only repeats one factual aftermath opening,
// and an opening number that is not saved only risks repeating a secondary line
// after a restart, so none of these failures needs handling.
function ignoreFailure() {}

export function createHomeTimeZoneSession({
  adapters,
  now = () => new Date(),
}: HomeTimeZoneSessionOptions): HomeTimeZoneSession {
  let active = false;
  let generation = 0;
  let flow: FlowState = { kind: 'loading' };
  let dataPackSnapshot = adapters.timeZoneDataPacks.getSnapshot();
  // Kept outside the flow so a change reaches whichever state is current when
  // a pending restoration or save finishes, not the one that began it.
  let uses24hourClock = false;
  let secondaryCopyOpening = adapters.secondaryCopyOpenings.start;
  // AppState cannot tell a return from a permission dialog from a return to
  // the app, so the next return after one is not a new opening. Set before
  // the dialog and consumed by the return, so it holds whether the return or
  // the permission result arrives first.
  let returningFromPermissionDialog = false;
  let stopDataPackSubscription: (() => void) | null = null;
  const subscriptions = new Set<{ readonly listener: () => void }>();

  function materialize(): HomeTimeZoneSessionSnapshot {
    if (flow.kind === 'loading' || flow.kind === 'load-error') return flow;

    if (flow.kind === 'confirm') {
      const zone = getAustralianZone(flow.zoneId)!;
      const report = createStatusViewModel(
        dataPackSnapshot.pack,
        dataPackSnapshot.freshness,
        flow.zoneId,
        now(),
        uses24hourClock,
        secondaryCopyOpening,
      );
      return {
        currentTime:
          report.availability === 'ready'
            ? { abbreviation: report.abbreviation, clock: report.clock }
            : null,
        friendlyZoneLabel: zone.friendlyLabel,
        kind: 'confirm',
        saveError: flow.saveError,
        saving: flow.saving,
        zoneId: flow.zoneId,
      };
    }

    if (flow.kind === 'choose') {
      return {
        canCancel: flow.returnZoneId !== null,
        kind: 'choose',
        notice: flow.notice,
        saveError: flow.saveError,
        saving: flow.saving,
      };
    }

    return {
      dataPackSnapshot,
      kind: 'ready',
      openingAcknowledgedEventAt: flow.openingAcknowledgedEventAt,
      secondaryCopyOpening,
      uses24hourClock,
      zoneId: flow.zoneId,
    };
  }

  let snapshot = materialize();

  function publish() {
    snapshot = materialize();
    for (const subscription of [...subscriptions]) subscription.listener();
  }

  function setFlow(next: FlowState) {
    flow = next;
    publish();
  }

  function current(expectedGeneration: number) {
    return active && generation === expectedGeneration;
  }

  // Shows the report for a saved zone, whether restored or newly selected.
  async function openReport(zoneId: string, expectedGeneration: number) {
    let acknowledgedEventAt: string | null = null;
    try {
      acknowledgedEventAt =
        await adapters.aftermathAcknowledgements.load(zoneId);
    } catch {
      // Noncritical acknowledgement failure may repeat one factual aftermath
      // opening but cannot block the report.
    }
    if (!current(expectedGeneration)) return;
    setFlow({
      acknowledgedEventAt,
      kind: 'ready',
      openingAcknowledgedEventAt: acknowledgedEventAt,
      zoneId,
    });
  }

  async function restore(expectedGeneration: number) {
    try {
      const saved = await adapters.storage.load();
      if (!current(expectedGeneration)) return;
      const localization = adapters.localization.read();
      adoptHourCycle(localization.uses24hourClock);
      const lastOpening = await adapters.secondaryCopyOpenings
        .load()
        .catch(() => null);
      if (!current(expectedGeneration)) return;
      advanceSecondaryCopy(lastOpening ?? adapters.secondaryCopyOpenings.start);

      if (saved !== null) {
        if (normalizeAustralianZoneId(saved) === saved) {
          await openReport(saved, expectedGeneration);
        } else {
          setFlow({
            kind: 'choose',
            notice: 'saved-zone-invalid',
            returnAcknowledgedEventAt: null,
            returnZoneId: null,
            saveError: null,
            saving: false,
          });
        }
        return;
      }

      const suggested = localization.timeZone;
      const canonical =
        suggested === null ? null : normalizeAustralianZoneId(suggested);
      if (canonical === null) {
        setFlow({
          kind: 'choose',
          notice: 'device-zone-outside-coverage',
          returnAcknowledgedEventAt: null,
          returnZoneId: null,
          saveError: null,
          saving: false,
        });
      } else {
        setFlow({
          kind: 'confirm',
          saveError: null,
          saving: false,
          zoneId: canonical,
        });
      }
    } catch {
      if (current(expectedGeneration)) setFlow({ kind: 'load-error' });
    }
  }

  function selectZone(zoneId: string) {
    if ((flow.kind !== 'confirm' && flow.kind !== 'choose') || flow.saving) {
      return;
    }
    const zone = getAustralianZone(zoneId);
    if (zone === null || zone.id !== zoneId) return;

    const selectionFlow = flow;
    const expectedGeneration = generation;
    setFlow({ ...selectionFlow, saveError: null, saving: true });
    void (async () => {
      try {
        await adapters.storage.save(zone.id);
        if (!current(expectedGeneration)) return;
        await openReport(zone.id, expectedGeneration);
      } catch {
        if (!current(expectedGeneration)) return;
        setFlow({ ...selectionFlow, saveError: 'save-failed', saving: false });
      }
    })();
  }

  function acknowledgeAftermath(eventAt: string) {
    let zoneId: string | null = null;
    if (flow.kind === 'ready') {
      if (flow.acknowledgedEventAt === eventAt) return;
      zoneId = flow.zoneId;
      setFlow({ ...flow, acknowledgedEventAt: eventAt });
    } else if (flow.kind === 'choose' && flow.returnZoneId !== null) {
      if (flow.returnAcknowledgedEventAt === eventAt) return;
      zoneId = flow.returnZoneId;
      setFlow({ ...flow, returnAcknowledgedEventAt: eventAt });
    }
    if (zoneId !== null) {
      void adapters.aftermathAcknowledgements
        .save(zoneId, eventAt)
        .catch(ignoreFailure);
    }
  }

  // Each opening shows the next secondary line.
  function advanceSecondaryCopy(lastOpening: number) {
    secondaryCopyOpening = lastOpening + 1;
    void adapters.secondaryCopyOpenings
      .save(secondaryCopyOpening)
      .catch(ignoreFailure);
  }

  function startOpening() {
    // Restoring reads the stored opening number and moves it on itself. A return
    // before then would save over the stored number with the starting one.
    if (flow.kind === 'loading' || flow.kind === 'load-error') return;
    advanceSecondaryCopy(secondaryCopyOpening);
    if (flow.kind === 'ready') {
      setFlow({
        ...flow,
        openingAcknowledgedEventAt: flow.acknowledgedEventAt,
      });
    }
  }

  // A device that reports no preference keeps the last one known, which is
  // 12-hour until the device says otherwise.
  function adoptHourCycle(reported: boolean | null) {
    uses24hourClock = reported ?? uses24hourClock;
  }

  // The device setting can change while the app is in the background. A failed
  // read keeps the last value: it must not stop the pack refresh that follows.
  function refreshHourCycle() {
    const previous = uses24hourClock;
    try {
      adoptHourCycle(adapters.localization.read().uses24hourClock);
    } catch {
      return;
    }
    if (uses24hourClock !== previous) publish();
  }

  function dispatch(event: HomeTimeZoneSessionEvent) {
    if (!active) return;

    switch (event.type) {
      case 'retry-load':
        if (flow.kind !== 'load-error') return;
        setFlow({ kind: 'loading' });
        void restore(generation);
        return;
      case 'choose-zone':
        if (flow.kind === 'ready') {
          setFlow({
            kind: 'choose',
            notice: null,
            returnAcknowledgedEventAt: flow.acknowledgedEventAt,
            returnZoneId: flow.zoneId,
            saveError: null,
            saving: false,
          });
          return;
        }
        if (flow.kind === 'confirm' && !flow.saving) {
          setFlow({
            kind: 'choose',
            notice: null,
            returnAcknowledgedEventAt: null,
            returnZoneId: null,
            saveError: flow.saveError,
            saving: false,
          });
        }
        return;
      case 'cancel-selection':
        if (
          flow.kind !== 'choose' ||
          flow.saving ||
          flow.returnZoneId === null
        ) {
          return;
        }
        setFlow({
          acknowledgedEventAt: flow.returnAcknowledgedEventAt,
          kind: 'ready',
          openingAcknowledgedEventAt: flow.returnAcknowledgedEventAt,
          zoneId: flow.returnZoneId,
        });
        return;
      case 'select-zone':
        selectZone(event.zoneId);
        return;
      case 'acknowledge-aftermath':
        acknowledgeAftermath(event.eventAt);
        return;
      case 'manual-refresh':
        void adapters.timeZoneDataPacks.refresh('manual').catch(ignoreFailure);
        return;
      case 'permission-dialog':
        returningFromPermissionDialog = true;
        return;
      case 'foreground':
        if (returningFromPermissionDialog) {
          returningFromPermissionDialog = false;
        } else {
          startOpening();
        }
        refreshHourCycle();
        void adapters.timeZoneDataPacks
          .refresh('foreground')
          .catch(ignoreFailure);
    }
  }

  function onDataPackChange() {
    const next = adapters.timeZoneDataPacks.getSnapshot();
    if (next === dataPackSnapshot) return;
    dataPackSnapshot = next;
    if (flow.kind === 'confirm' || flow.kind === 'ready') publish();
  }

  function stop() {
    if (!active) return;
    active = false;
    generation += 1;
    stopDataPackSubscription?.();
    stopDataPackSubscription = null;
  }

  function start() {
    if (active) return stop;
    active = true;
    generation += 1;
    if (flow.kind !== 'loading') setFlow({ kind: 'loading' });
    dataPackSnapshot = adapters.timeZoneDataPacks.getSnapshot();
    stopDataPackSubscription =
      adapters.timeZoneDataPacks.subscribe(onDataPackChange);
    void adapters.timeZoneDataPacks.initialize().catch(ignoreFailure);
    void restore(generation);
    return stop;
  }

  function subscribe(listener: () => void) {
    const subscription = { listener };
    subscriptions.add(subscription);
    let subscribed = true;
    return () => {
      if (!subscribed) return;
      subscribed = false;
      subscriptions.delete(subscription);
    };
  }

  return {
    dispatch,
    getSnapshot: () => snapshot,
    start,
    subscribe,
  };
}
