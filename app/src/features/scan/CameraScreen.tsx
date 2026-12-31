import { type BarcodeScanningResult, CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { answers, byBarcode, byFront, glance, saysBrand, sureOnFront, type Glance, type Recognised } from '../products/identify';
import { canFocusCamera, canReadLabels, cancelReading, forgetPhoto } from '../../../modules/label-ocr';
import { Icon } from '../../components/Icon';
import { BARCODES, barcodeOn } from './barcode';
import { camera as look, usePaper } from './look';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { reached } from '../../api/reach';
import { t } from '../../i18n';
import { changeSettings, getSettings, useSettings } from '../../state/settings';
import { lacksList, withList } from '../products/findList';
import { readUnknown } from '../products/readUnknown';
import { PackPicture } from '../pantry/Pack';
import { FocusRing } from './FocusRing';
import { MainAction, Notice, QuietAction, RoundButton } from './parts';
import { PermissionScreen } from './PermissionScreen';
import { nextSample } from './samples';
import { FRONT_LETTERS, scanFront, scanLabel, scanTable, type TableValue } from './scanLabel';
import { ScanLine } from './ScanLine';
import { strings } from './strings';
import type { LabelNutrient, PackId, Photo, ScanResult } from './types';
import { useLens } from './useLens';

type Problem = 'no_value' | 'not_listed' | 'unreadable' | 'no_ingredients' | 'failed' | 'unavailable' | 'other';
/** A photo for the language model. */
interface Question {
  photo: string;
  code: string | null;
  /** It shows no ingredient list. */
  front: boolean;
  problem: Problem;
  /** Products it might be, for when the language model gives no answer. */
  maybe?: readonly Recognised[];
  library?: boolean;
}

type Phase = { is: 'aiming' } | { is: 'reading'; photo: string | null }
  /** `name`: the product is known, only its ingredients are not. */
  | { is: 'problem'; problem: Problem; photo: string | null; name?: string | null }
  /** `retry` goes on with the same photo. */
  | { is: 'offline'; photo: string; retry: () => void }
  /** `asked`: the language model read this photo already. */
  | { is: 'which'; found: readonly Recognised[]; photo: string; asked: boolean; library: boolean }
  /** May the language model read this one? `problem` is what is said when the answer is no. */
  | ({ is: 'consent' } & Question);

/** The pack in the hand can change, so a barcode counts for the photo only this long after it was last seen. */
const PACK_MS = 45_000;
/** The pack of the last result is often still in front of the camera; it counts again once it was out of sight this long. */
const GONE_MS = 1_500;
/** The camera reads by itself: a short wait for the hand to settle, then one photo after another, until this many. */
const SETTLE_MS = 350;
const AUTO_PHOTOS = 40;

/** This many photos in a row with print but no ingredients and no known name: then the language model reads one. */
const MISSES = 3;
const UNKNOWN_READS = 3;
/** A pack passed over on the shelf needs no search for its ingredients; one that is held still does. */
const HELD_MS = 400;
const PRINT_LETTERS = 6;
/** Small print without a heading we know is no front: there the model needs the close-ups. */
const isFront = (result: ScanResult) => result.kind === 'no_ingredients' && (result.print ?? 0) <= FRONT_LETTERS;
const letters = (text: string) => text.match(/\p{L}/gu)?.length ?? 0;

const pause = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

const PROBLEMS = {
  unreadable: { icon: 'eye', title: strings.blurryTitle, body: strings.blurryBody },
  other: { icon: 'turn', title: strings.otherTitle, body: strings.otherBody },
  no_ingredients: { icon: 'turn', title: strings.otherSideTitle, body: strings.otherSideBody },
  not_listed: { icon: 'turn', title: strings.notListedTitle, body: strings.notListedBody },
  no_value: { icon: 'turn', title: strings.noValueTitle, body: strings.noValueBody },
  failed: { icon: 'eye', title: strings.failedTitle, body: strings.failedBody },
  unavailable: { icon: 'keyboard', title: strings.unavailableTitle, body: strings.unavailableBody },
} as const;

interface CameraScreenProps {
  /** Only a label that was read; every other outcome is handled on this screen. */
  onScanned: (result: ScanResult) => void;
  /** A product known from its barcode or its front, before the ingredients are photographed. */
  onRecognised?: (product: Recognised) => void;
  /** The pack of the product just looked at. Its barcode does not open it again: here for a second photo, or still in view. */
  last?: { barcode: string; again: boolean; pack?: PackId };
  onWrite: () => void;
  onClose: () => void;
  /** Products looked at before this one; seeing the number is what tells people the last one is not lost. */
  kept?: number;
  /** Looks for this number in the nutrition table instead of reading the ingredients. */
  table?: { field: LabelNutrient; onRead: (found: TableValue) => void };
}

export function CameraScreen({ onScanned, onRecognised, last, onWrite, onClose, kept = 0, table }: CameraScreenProps) {
  const [permission, requestPermission, refreshPermission] = useCameraPermissions();
  const [phase, setPhase] = useState<Phase>(
    canReadLabels ? { is: 'aiming' } : { is: 'problem', problem: 'unavailable', photo: null },
  );
  const { autoRead, front: knowsFronts, light: lightAtStart } = useSettings();
  const [light, setLight] = useState(lightAtStart);
  const [ready, setReady] = useState(false);
  const [broken, setBroken] = useState(false);
  /** The photo on this screen; deleted unless it goes on to the results. */
  const held = useRef<string | null>(null);
  const cameraRef = useRef<CameraView>(null);
  /** Changes with every start and cancel, so an answer that comes too late is dropped. */
  const attempt = useRef(0);
  /** What the screen shows now, for an answer that comes later. */
  const phaseRef = useRef(phase.is);
  phaseRef.current = phase.is;
  /** A ref, not state: a second tap can come before the screen is drawn again. */
  const capturing = useRef(false);
  /** While the photo library is open. */
  const picking = useRef(false);
  const libraryVisit = useRef(0);
  const taking = useRef<Promise<unknown>>(Promise.resolve());
  /** Part of a label was read: the next photo decides. */
  const part = useRef<(ScanResult & { kind: 'label' }) | null>(null);
  const [steady, setSteady] = useState(false);
  const [idle, setIdle] = useState(false);
  const lastSeen = useRef(Infinity);
  /** What the last barcode or front said. `product` is null while it is looked up, or when nobody knows it. */
  const [pack, showPack] = useState<{ id: PackId; product: Recognised | null; asked: boolean } | null>(null);
  /** The same, for the readings that run while the screen is drawn again. */
  const packRef = useRef(pack);
  const packVersion = useRef(0);
  const setPack = (next: typeof pack) => {
    const before = packRef.current?.id;
    const after = next?.id;
    if (before?.barcode !== after?.barcode || (!before?.barcode && before?.name !== after?.name)) {
      // The list and the barcode often stand side by side: the first barcode belongs to the photo being read, a second one does not.
      if (before) packVersion.current++;
      clearPart();
      setIdle(false);
    }
    packRef.current = next;
    showPack(next);
  };
  /** Small print is next: a table, or the ingredients of a product that is known. A front or a barcode is large. */
  const lens = useLens({ ready, close: Boolean(table || last?.again || pack?.asked), pack: pack?.id.barcode ?? null });
  const [finder, setFinder] = useState({ width: 0, height: 0 });
  /** The language model is reading a pack nobody knows. */
  const [asking, setAsking] = useState(false);
  /** The ingredients of the pack are being looked for. */
  const [seeking, setSeeking] = useState(false);
  /** Products the user said it is not. They are not proposed again until the camera is opened anew. */
  const refused = useRef(new Set<string>());
  const wanted = (found: readonly Recognised[]) => found.filter(({ barcode }) => !refused.current.has(barcode));
  /** One was just turned down, so the next photo goes to the language model without waiting for more tries. */
  const hurry = useRef(false);
  const seenAt = useRef(0);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);
  const lastCode = useRef<string | null>(null);
  /** The last code the camera itself saw. */
  const scanned = useRef<string | null>(null);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshPermission();
    });
    return () => subscription.remove();
  }, [refreshPermission]);

  useEffect(() => () => {
    stopReading();
    drop();
  }, []);

  function drop() {
    if (held.current) forgetPhoto(held.current);
    held.current = null;
  }

  function clearPart() {
    if (!part.current) return;
    forgetPhoto(part.current.label.photo.uri);
    part.current = null;
    setSteady(false);
  }

  function seeBarcode({ data }: Pick<BarcodeScanningResult, 'data'>) {
    if (!open.current || table || picking.current || phase.is !== 'aiming' || !/^\d{8,14}$/.test(data)) return;
    const now = Date.now();
    seenAt.current = now;
    if (data === lastCode.current) return;
    const stillThere = data === last?.barcode && (last.again || lastSeen.current === Infinity || now - lastSeen.current < GONE_MS);
    if (stillThere && !last.again) {
      lastSeen.current = now;
      return;
    }
    lastCode.current = data;
    scanned.current = data;
    setPack({ id: { barcode: data, name: null }, product: null, asked: false });
    const visit = libraryVisit.current;
    const current = () => open.current && libraryVisit.current === visit && lastCode.current === data;
    void byBarcode(data).then(async (product) => {
      if (!current()) return;
      const answered = product !== null && !stillThere && onRecognised !== undefined && await answers(product);
      if (!current()) return;
      if (answered && phaseRef.current === 'aiming') choose(product);
      else setPack({ id: { barcode: data, name: product?.name ?? null, picture: product?.picture }, product, asked: true });
    });
  }

  async function chooseOffered(product: Recognised) {
    if (picking.current) return;
    if (product.found) return choose(product);
    // Tapped before its record arrived; the screen may be closed, or show another pack, by the time it does.
    const visit = libraryVisit.current;
    const full = await byBarcode(product.barcode) ?? product;
    if (open.current && libraryVisit.current === visit && packRef.current?.id.barcode === product.barcode) choose(full);
  }

  function choose(product: Recognised) {
    if (product.found && onRecognised) {
      stopReading();
      drop();
      return onRecognised(product);
    }
    lastCode.current = product.barcode;
    seenAt.current = Date.now();
    setPack({ id: { barcode: product.barcode, name: product.name, picture: product.picture }, product, asked: true });
    // From the library: there is no camera to go back to.
    if (!permission?.granted) return setPhase({ is: 'problem', problem: 'other', photo: held.current, name: product.name });
    return aim();
  }

  /** One photo at a time: the camera refuses a second one while the first is being taken. */
  function take(quiet: boolean) {
    const next = taking.current.catch(() => undefined)
      .then(lens.settle)
      .then(() => cameraRef.current?.takePictureAsync({ quality: 0.9, shutterSound: !quiet }) ?? null);
    taking.current = next;
    return next;
  }

  /** Nobody knows this pack, and the phone could not read it either. `problem` is what to say when nothing helps. */
  async function askAbout(question: Question, allowed = getSettings().readUnknown) {
    const { photo, code, front, problem, maybe = [], library = false } = question;
    const known = sameProduct(library);
    const pack = code && code !== known?.barcode ? null : known;
    // Its name is known, and a front holds nothing else.
    if (front && pack?.name) return setPhase({ is: 'problem', problem, photo });
    const without = (): Phase => (maybe.length > 0 ? { is: 'which', found: maybe, photo, asked: true, library } : { is: 'problem', problem, photo });
    if (!onRecognised || (allowed === 'no' || allowed === 'off')) return setPhase(without());
    if (allowed === 'ask') return setPhase({ is: 'consent', ...question });
    const mine = attempt.current;
    const cancelled = () => !open.current || attempt.current !== mine;
    setPhase({ is: 'reading', photo });
    setAsking(true);
    const read = await readUnknown(photo, { barcode: code, front, not: refused.current, cancelled });
    if (cancelled()) return;
    const found = named(read, pack);
    setAsking(false);
    if (found.length > 1) return setPhase({ is: 'which', found, photo, asked: true, library });
    if (found.length === 0) {
      return setPhase(reached() || maybe.length > 0 ? without() : { is: 'offline', photo, retry: () => void askAbout(question, 'yes') });
    }
    setReady(false);
    choose(found[0]);
  }

  function allow(yes: boolean) {
    if (phase.is !== 'consent') return;
    // "No" to one photo of the library does not take back what was allowed for the camera.
    if (yes || getSettings().readUnknown === 'ask') changeSettings({ readUnknown: yes ? 'yes' : 'no' });
    void askAbout(phase, yes ? 'yes' : 'no');
  }

  /** The library also holds messages and people, and a finger slips: there every photo is asked about. */
  function mayAsk(library: boolean) {
    const choice = getSettings().readUnknown;
    return library && choice === 'yes' ? 'ask' : choice;
  }

  function refuse(products: readonly Recognised[]) {
    for (const { barcode } of products) if (barcode) refused.current.add(barcode);
  }

  /**
   * The front named these products. One the phone is not sure of is often the wrong one (of 240 real packs the right one was
   * missing among them 33 times), so where it may, the language model looks before the user has to choose.
   */
  async function propose(found: readonly Recognised[], photo: string, library: boolean) {
    if (found.some(({ sure }) => sure) || mayAsk(library) !== 'yes') return setPhase({ is: 'which', found, photo, asked: false, library });
    await askAbout({ photo, code: null, front: true, problem: 'no_ingredients', maybe: found });
  }

  /** None of the products is the one in the hand: whoever has not looked yet is next, and then the ingredients. */
  function noneOfThem() {
    if (phase.is !== 'which') return;
    refuse(phase.found);
    const { photo, library } = phase;
    if (phase.asked) return setPhase({ is: 'problem', problem: 'other', photo });
    void askAbout({ photo, code: null, front: true, problem: 'other', library }, mayAsk(library));
  }

  function notThisPack() {
    const now = packRef.current;
    if (!now) return;
    // A code that was scanned is no guess, only the pack was put away; it counts again when it is scanned again.
    if (now.product && now.id.barcode !== scanned.current) refuse([now.product]);
    if (now.id.barcode !== scanned.current) lastCode.current = null;
    hurry.current = !now.asked;
    setPack(null);
  }

  /** Its name is known and nothing else: the ingredients are looked for while the camera goes on, and the pack can be turned meanwhile. */
  const unlisted = onRecognised && !last?.again && pack?.product && lacksList(pack.product) ? pack.product : null;
  useEffect(() => {
    if (!unlisted) return undefined;
    let on = true;
    const start = setTimeout(async () => {
      if (!open.current || picking.current) return;
      const visit = libraryVisit.current;
      setSeeking(true);
      const full = await withList(unlisted);
      if (!on || !open.current) return;
      setSeeking(false);
      if (libraryVisit.current !== visit) return;
      const now = packRef.current;
      if (!full || now?.product !== unlisted) return;
      seenAt.current = Date.now();
      // Someone who chose this product is waiting for it; one that was only offered stays an offer.
      if (now.asked && (phaseRef.current === 'aiming' || phaseRef.current === 'problem')) choose(full);
      else setPack({ id: { ...now.id, picture: full.picture }, product: full, asked: now.asked });
    }, HELD_MS);
    return () => {
      on = false;
      clearTimeout(start);
      setSeeking(false);
    };
  }, [unlisted]);

  const packNow = () => (packRef.current && Date.now() - seenAt.current < PACK_MS ? packRef.current.id : null);

  /** The product in the hand, when it is known: from a barcode or a name on the front, or because its result asked for the back. */
  const sameProduct = (library = false) => (library ? null : packNow()) ?? (last?.again ? last.pack ?? null : null);

  /** What was read on the back belongs to the product we already know: the back seldom says its name. */
  function named(found: Recognised[], pack = sameProduct()): Recognised[] {
    if (!pack?.name) return found;
    const { name } = pack;
    return found.map((product) => {
      const picture = pack.picture ?? product.picture;
      const record = product.found?.in === 'record' ? { in: 'record' as const, record: { ...product.found.record, name, photo: picture ?? null } } : product.found;
      return { ...product, name, picture, found: record };
    });
  }

  function handOver(result: ScanResult & { kind: 'label' }, seen: PackId | null = null, library = false) {
    const known = seen ?? (library ? null : packNow());
    onScanned(known ? { ...result, label: { ...result.label, pack: known } } : result);
  }

  // Nobody has to press anything: while the camera is open it photographs and reads until a label is there.
  const watching = autoRead && !idle && phase.is === 'aiming' && ready && Boolean(permission?.granted);
  useEffect(() => {
    if (!watching) return undefined;
    let on = true;
    let front = '';

    let same = 0;
    let photos = 0;
    let misses = 0;
    let unknownReads = 0;
    let tiny = false;
    // A product offered by its front gives way to the next pack; one known by its barcode stays.
    const offering = () => knowsFronts && onRecognised !== undefined && !last?.again && (!packRef.current || (!packRef.current.asked && packRef.current.product !== null));

    /** Shows the product whose name stands on the front. Only offered: a name is no proof of which product it is. */
    async function offer(words: string, current: () => boolean): Promise<boolean> {
      if (!current() || !offering()) return false;
      // Still the same front: no need to look for ingredients on it, but now and then it is worth a full look.
      const again = () => packRef.current !== null && ++same % 4 !== 0;
      if (words === front) return again();
      front = words;
      const named = sureOnFront(words);
      const sure = named && wanted([named]).length === 0 ? null : named;
      const product = sure === undefined ? wanted(await byFront(words))[0] : sure;
      if (!current() || !product || !offering()) return false;
      if (packRef.current?.id.barcode === product.barcode) return again();
      same = 0;
      // Someone is going along a shelf: the camera keeps reading.
      photos = 0;
      const show = (found: Recognised) => setPack({ id: { barcode: found.barcode, name: found.name, picture: found.picture }, product: found, asked: false });
      show(product);
      if (sure && !sure.found) {
        const visit = libraryVisit.current;
        void byBarcode(sure.barcode).then((full) => { if (on && libraryVisit.current === visit && full && packRef.current?.product === sure) show(full); });
      }
      return true;
    }

    /** True when the camera has to stop for a question. */
    async function readNewPack(photo: string, front: boolean, current: () => boolean): Promise<boolean> {
      const seen = packRef.current;
      if (front && sameProduct()?.name) return false;
      // A pack that is offered, or whose record answers, needs no other reader.
      if (!onRecognised || (seen && (!seen.asked || seen.product?.found))) return false;
      if ((++misses < MISSES && !hurry.current) || unknownReads >= UNKNOWN_READS) return false;
      const allowed = getSettings().readUnknown;
      if (allowed === 'no' || allowed === 'off') return false;
      const code = packNow()?.barcode || null;
      hurry.current = false;
      if (allowed === 'ask') {
        held.current = photo;
        setPhase({ is: 'consent', problem: 'no_ingredients', photo, code, front });
        return true;
      }
      misses = 0;
      unknownReads++;
      const mine = attempt.current;
      setAsking(true);
      const read = await readUnknown(photo, { barcode: code, front, not: refused.current, cancelled: () => !current() });
      if (!open.current || attempt.current !== mine) return false;
      setAsking(false);
      if (!current() || packRef.current !== seen) return false;
      const found = named(read);
      const [product] = found;
      if (!product) return false;
      if (found.length > 1) {
        held.current = photo;
        setPhase({ is: 'which', found, photo, asked: true, library: false });
        return true;
      }
      photos = 0;
      seenAt.current = Date.now();
      setPack({ id: { barcode: product.barcode, name: product.name, picture: product.picture }, product, asked: !product.found });
      return false;
    }

    async function look(photo: string, current: () => boolean): Promise<boolean> {
      if (table) {
        const found = await scanTable(photo, table.field);
        forgetPhoto(photo);
        if (!current() || !found) return false;
        table.onRead(found);
        return true;
      }
      const words = offering() ? await scanFront(photo) : null;
      const offeredFront = words && await offer(words, current);
      if (offeredFront || !current()) {
        forgetPhoto(photo);
        return false;
      }
      const result = await scanLabel(photo);
      if (!current() || result.kind !== 'label') {
        tiny = result.kind !== 'label' && result.tiny === true;
        const offered = result.kind === 'no_ingredients' && await offer(result.text, current);
        if (offered) misses = 0;
        const stopped = current() && !offered && result.kind === 'no_ingredients' && letters(result.text) >= PRINT_LETTERS && await readNewPack(photo, isFront(result), current);
        if (!stopped) forgetPhoto(photo);
        return stopped;
      }
      // A line may be missing. One more photo often has it; after that the result screen says so.
      const previous = part.current;
      if (!result.label.complete && !previous) {
        part.current = result;
        setSteady(true);
        return false;
      }
      const best = !result.label.complete && previous && previous.label.ingredientsText.length > result.label.ingredientsText.length ? previous : result;
      const other = best === result ? previous : result;
      part.current = null;
      if (other) forgetPhoto(other.label.photo.uri);
      handOver(best);
      return true;
    }

    async function watch() {
      for (let failures = 0; on && photos < AUTO_PHOTOS && failures < 3;) {
        await pause(SETTLE_MS);
        if (!on || !open.current) return;
        if (picking.current || capturing.current || AppState.currentState === 'background' || AppState.currentState === 'inactive') continue;
        photos++;
        const mine = attempt.current;
        const version = packVersion.current;
        const current = () => on && open.current && mine === attempt.current && version === packVersion.current;
        let photo: string | undefined;
        try {
          photo = (await take(true))?.uri;
          if (!photo) continue;
          if (!current()) forgetPhoto(photo);
          else {
            tiny = false;
            const done = await look(photo, current);
            if (on && mine === attempt.current) lens.note(done || part.current !== null || packRef.current?.asked === false, tiny);
            if (done) return;
          }
          failures = 0;
        } catch {
          // Stopped for the shutter or the library, or this one photo failed: the next one tries again.
          if (photo) forgetPhoto(photo);
          failures++;
        }
      }
      if (on && open.current) {
        clearPart();
        setIdle(true);
      }
    }

    void watch();
    return () => {
      on = false;
      setSteady(false);
      clearPart();
    };
  }, [watching]);

  /** `from` gives the photo, or null when the user changed their mind. */
  async function read(from: () => Promise<string | Photo | null>, library = false) {
    stopReading();
    setAsking(false);
    const mine = attempt.current;
    const current = () => attempt.current === mine;
    let photo: string | null = null;
    try {
      const chosen = await from();
      const allowed = mayAsk(library);
      photo = typeof chosen === 'string' ? chosen : chosen?.uri ?? null;
      if (!current()) return void (photo && forgetPhoto(photo));
      if (!photo) return setPhase({ is: 'aiming' });
      held.current = photo;
      setLight(false);
      setPhase({ is: 'reading', photo });
      if (table) {
        const found = await scanTable(photo, table.field);
        if (!current()) return;
        if (!found) return setPhase({ is: 'problem', problem: 'no_value', photo });
        // Only the number is needed, so the photo goes at once.
        drop();
        return table.onRead(found);
      }
      const code = onRecognised ? await barcodeOn(photo) : null;
      const looksAtFront = onRecognised && knowsFronts && !last?.again;
      const front = looksAtFront && !code ? await scanFront(photo) : null;
      const known = front ? wanted(await byFront(front)) : [];
      if (!current()) return;
      if (known.length > 0) return await propose(known, photo, library);
      const result = await scanLabel(photo);
      // The barcode counts also on a photo: it names a label that was read, and answers for one that was not.
      const product = code ? await byBarcode(code) : null;
      if (!current()) return;
      if (code && result.kind !== 'label') {
        // Without an answer nobody can say that it is not listed.
        if (!product && !reached()) return setPhase({ is: 'offline', photo, retry: () => void read(async () => photo, library) });
        if (!product) return void await askAbout({ photo, code, front: isFront(result), problem: 'not_listed', library }, allowed);
        setReady(false);
        return void choose(product);
      }
      if (result.kind === 'no_ingredients' && looksAtFront) {
        const found = wanted(await byFront(result.text));
        if (!current()) return;
        if (found.length > 0) return await propose(found, photo, library);
      }
      if (result.kind === 'label') {
        held.current = null;
        handOver(result, code ? { barcode: code, name: product?.name ?? null, picture: product?.picture } : null, library);
      } else if (result.kind === 'unreadable' || letters(result.text) >= PRINT_LETTERS) {
        await askAbout({ photo, code: library ? null : packNow()?.barcode || null, front: isFront(result), problem: result.kind, library }, allowed);
      } else setPhase({ is: 'problem', problem: result.kind, photo });
    } catch (error) {
      if (__DEV__) console.warn('scan failed', error instanceof Error ? error.name : 'UnknownError');
      if (current()) setPhase({ is: 'problem', problem: 'failed', photo });
    }
  }

  function capture() {
    if (!ready || capturing.current) return;
    capturing.current = true;
    setPhase({ is: 'reading', photo: null });
    void read(async () => {
      try {
        return await take(false);
      } finally {
        capturing.current = false;
      }
    });
  }

  function pick() {
    if (picking.current) return;
    libraryVisit.current++;
    clearPart();
    if (packRef.current && !packRef.current.asked && !packRef.current.product) lastCode.current = null;
    void read(async () => {
      picking.current = true;
      try {
        const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
        return picked.canceled ? null : picked.assets[0] ?? null;
      } finally {
        picking.current = false;
      }
    }, true);
  }

  function stopReading() {
    attempt.current++;
    cancelReading();
  }

  function close() {
    open.current = false;
    stopReading();
    onClose();
  }

  function aim() {
    stopReading();
    drop();
    setAsking(false);
    setIdle(false);
    if (phase.is === 'problem' || phase.is === 'offline' || phase.is === 'which' || phase.is === 'consent' || (phase.is === 'reading' && phase.photo)) {
      setReady(false);
    }
    setPhase({ is: 'aiming' });
  }

  const photo = phase.is === 'aiming' ? null : phase.photo;
  const stopped = phase.is === 'problem' || phase.is === 'offline' || phase.is === 'which' || phase.is === 'consent';
  const hint = asking ? strings.unknownReading : phase.is === 'reading' ? strings.reading : broken ? strings.noCamera : idle ? strings.idle : table ? strings.aimTable
    : steady ? strings.steady : lens.move ? strings[lens.move] : pack?.asked ? (pack.id.name ? (seeking ? strings.packSeeking : strings.packKnown)(pack.id.name) : strings.packNew) : last?.again ? strings.aimAgain : strings.aim;
  const heard = permission?.granted ? hint : null;
  useEffect(() => {
    // A live region is read on Android only, and whoever cannot see the picture needs these words the most.
    if (Platform.OS === 'ios' && heard) AccessibilityInfo.announceForAccessibility(heard);
  }, [heard]);

  // A photo from the library needs no camera, so its progress and problems are shown without the permission too.
  if (phase.is === 'aiming' && !permission?.granted) {
    return (
      <PermissionScreen
        denied={permission?.canAskAgain === false}
        onAllow={() => void requestPermission()}
        onSettings={() => void Linking.openSettings()}
        onWrite={onWrite}
        onPick={pick}
        onClose={close}
      />
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.finder}>
        {permission?.granted && !stopped && !photo && (
          <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" enableTorch={light} animateShutter={false}
            barcodeScannerSettings={{ barcodeTypes: BARCODES }} onBarcodeScanned={seeBarcode}
            onCameraReady={() => setReady(true)} onMountError={() => { setReady(false); setBroken(true); }}
          />
        )}
        {photo && (
          <Image source={{ uri: photo }} resizeMode="contain" blurRadius={stopped ? 12 : 0} style={StyleSheet.absoluteFill} />
        )}
        {phase.is === 'aiming' && <Corners />}
        {phase.is === 'aiming' && ready && canFocusCamera && (
          <Pressable testID="focus" accessible={false} style={StyleSheet.absoluteFill}
            onLayout={({ nativeEvent }) => setFinder(nativeEvent.layout)}
            onPress={({ nativeEvent: { locationX, locationY } }) => {
              if (finder.width > 0 && finder.height > 0) {
                setIdle(false);
                lens.focusAt(locationX / finder.width, locationY / finder.height);
              }
            }}
          />
        )}
        {phase.is === 'aiming' && lens.spot && <FocusRing key={lens.spot.key} x={lens.spot.x} y={lens.spot.y} />}
        {phase.is === 'aiming' && ready && canFocusCamera && (
          <Pressable accessibilityRole="button" accessibilityLabel={strings.zoom} accessibilityState={{ selected: lens.zoomed }} hitSlop={6}
            onPress={lens.toggleZoom} style={({ pressed }) => [styles.zoom, lens.zoomed && styles.zoomed, pressed && { opacity: 0.6 }]}
          >
            <Text maxFontSizeMultiplier={1.4} style={[styles.zoomText, lens.zoomed && { color: look.ink }]}>{lens.zoomed ? '2×' : '1×'}</Text>
          </Pressable>
        )}
        {phase.is === 'reading' && photo && <ScanLine />}
      </View>

      <View style={[styles.top, { paddingTop: insets.top + 6 }]}>
        <RoundButton icon="close" label={strings.close} onPress={close} />
        {phase.is === 'aiming' && kept > 0 && (
          <Pressable accessibilityRole="button" accessibilityLabel={strings.keptLabel(kept)} onPress={close} style={({ pressed }) => [styles.kept, pressed && { opacity: 0.6 }]}>
            <Text maxFontSizeMultiplier={1.4} style={styles.keptText}>{strings.kept(kept)}</Text>
          </Pressable>
        )}
        {phase.is === 'aiming' && (
          <RoundButton icon="light" label={strings.light} selected={light} onPress={() => setLight(!light)} />
        )}
      </View>

      {!stopped && (
        <View style={[styles.panel, { paddingBottom: insets.bottom + 16 }]}>
          {phase.is === 'aiming' && pack?.product && (!pack.asked || pack.product.found) && onRecognised && <View style={styles.card}><ProductRow key={pack.id.barcode} product={pack.product} seeking={seeking} onPress={(product) => void chooseOffered(product)} /></View>}
          <Text accessibilityLiveRegion="polite" style={styles.hint}>{hint}</Text>
          {phase.is === 'aiming' && pack && (pack.asked || pack.product) && !asking && <QuietAction label={strings.notThis} onPress={notThisPack} onPhoto />}
          {phase.is === 'reading' ? (
            <View style={styles.controls}><QuietAction label={strings.cancel} onPress={aim} onPhoto /></View>
          ) : (
            <View style={styles.controls}>
              <RoundButton icon="gallery" label={strings.gallery} onPress={pick} size={52} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={strings.capture}
                accessibilityState={{ disabled: !ready }}
                onPress={capture}
                style={({ pressed }) => [styles.shutter, pressed && styles.shutterPressed]}
              >
                <View style={styles.shutterInside} />
              </Pressable>
              <RoundButton icon="keyboard" label={strings.write} onPress={onWrite} size={52} />
            </View>
          )}
          {__DEV__ && phase.is === 'aiming' && <QuietAction label={strings.sample} onPress={() => void read(nextSample)} onPhoto />}
        </View>
      )}

      {phase.is === 'which' && (
        <Notice icon="eye" title={strings.whichTitle(phase.found.length)} body={strings.whichBody}>
          {phase.found.map((product) => <ProductRow key={product.barcode} product={product} onPress={choose} />)}
          <QuietAction label={strings.none} onPress={noneOfThem} />
        </Notice>
      )}

      {phase.is === 'consent' && (
        <Notice icon="eye" title={strings.unknownTitle} body={strings.unknownBody}>
          <MainAction label={strings.unknownYes} onPress={() => allow(true)} />
          <QuietAction label={strings.unknownNo} onPress={() => allow(false)} />
        </Notice>
      )}

      {phase.is === 'offline' && (
        <Notice icon="eye" title={strings.offlineTitle} body={strings.offlineBody}>
          <MainAction label={strings.retry} onPress={phase.retry} />
          <QuietAction label={strings.again} onPress={aim} />
        </Notice>
      )}

      {phase.is === 'problem' && (
        <Notice {...PROBLEMS[phase.problem]} {...(phase.name && { title: phase.name })}>
          {phase.problem !== 'unavailable' && (permission?.granted
            ? <MainAction label={strings.again} onPress={aim} /> : <MainAction label={strings.gallery} onPress={pick} />)}
          <QuietAction label={strings.write} onPress={onWrite} />
        </Notice>
      )}
    </View>
  );
}

const line = ({ who, outcome, why }: Glance) => [who, t(`outcome.${outcome}`), why].filter(Boolean).join(' · ');

/** A product by name, with what a tap shows. */
function ProductRow({ product, seeking = false, onPress }: { product: Recognised; seeking?: boolean; onPress: (product: Recognised) => void }) {
  const paper = usePaper();
  const [seen, setSeen] = useState<Glance | null>(null);
  // The product is there at once; what it says about the people at home follows.
  useEffect(() => {
    let shown = true;
    void glance(product).then((found) => { if (shown) setSeen(found); });
    return () => { shown = false; };
  }, [product]);
  const { name, brand, found } = product;
  const more = seeking ? strings.packSeekingNote : product.read ? strings.packRead : found && (found.in === 'record' ? strings.packRecord : strings.packSeen);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name ?? strings.packUnnamed, brand, seen ? line(seen) : more].filter(Boolean).join('. ')}
      onPress={() => onPress(product)}
      style={({ pressed }) => [styles.row, { backgroundColor: paper.paper, borderColor: paper.muted }, pressed && { opacity: 0.7 }]}
    >
      <PackPicture name="" uri={product.picture ?? null} size={72} />
      <View style={{ flex: 1, gap: 3 }}>
        {brand && !saysBrand(name ?? '', brand) && <Text numberOfLines={1} style={[styles.rowNote, { color: paper.muted }]}>{brand}</Text>}
        <Text numberOfLines={2} style={[styles.rowName, { color: paper.text }]}>{name ?? strings.packUnnamed}</Text>
        {seen ? (
          <View style={styles.seen}>
            <OutcomeIcon outcome={seen.outcome} size={22} />
            <Text numberOfLines={2} style={[styles.rowNote, styles.seenText, { color: paper.text }]}>{line(seen)}</Text>
          </View>
        ) : more && (
          <View style={styles.seen}>
            {seeking && <ActivityIndicator size="small" color={paper.accent} />}
            <Text numberOfLines={1} style={[styles.rowNote, { color: paper.muted }]}>{more}</Text>
          </View>
        )}
      </View>
      <Icon name="forward" size={20} color={paper.accent} />
    </Pressable>
  );
}

function Corners() {
  return (
    <View pointerEvents="none" style={styles.frame}>
      <View style={[styles.corner, styles.topLeft]} />
      <View style={[styles.corner, styles.topRight]} />
      <View style={[styles.corner, styles.bottomLeft]} />
      <View style={[styles.corner, styles.bottomRight]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: look.night },
  finder: { flex: 1, overflow: 'hidden' },
  top: { position: 'absolute', left: 14, right: 14, top: 0, flexDirection: 'row', justifyContent: 'space-between' },
  kept: { minHeight: 44, minWidth: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: look.overPhoto },
  keptText: { color: look.white, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  zoom: { position: 'absolute', bottom: 40, alignSelf: 'center', minWidth: 48, height: 44, borderRadius: 22, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: look.overPhoto },
  zoomed: { backgroundColor: look.yellow },
  zoomText: { color: look.white, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  panel: { backgroundColor: look.night, borderTopLeftRadius: 28, borderTopRightRadius: 28, marginTop: -28, paddingTop: 16, gap: 14 },
  hint: { color: look.white, fontSize: 19, lineHeight: 25, fontWeight: '700', textAlign: 'center', paddingHorizontal: 20 },
  card: { paddingHorizontal: 16 },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 12, marginBottom: 8 },
  rowName: { fontSize: 18, lineHeight: 23, fontWeight: '700' },
  seen: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  seenText: { flex: 1, fontWeight: '700' },
  rowNote: { fontSize: 15, lineHeight: 20 },
  controls: { minHeight: 88, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly' },
  shutter: { width: 88, height: 88, borderRadius: 44, borderWidth: 4, borderColor: look.white, padding: 5 },
  shutterPressed: { transform: [{ scale: 0.95 }] },
  shutterInside: { flex: 1, borderRadius: 40, backgroundColor: look.white },
  frame: { position: 'absolute', left: 26, right: 26, top: '28%', height: '38%' },
  corner: { position: 'absolute', width: 34, height: 34, borderColor: look.white },
  topLeft: { left: 0, top: 0, borderLeftWidth: 4, borderTopWidth: 4, borderTopLeftRadius: 12 },
  topRight: { right: 0, top: 0, borderRightWidth: 4, borderTopWidth: 4, borderTopRightRadius: 12 },
  bottomLeft: { left: 0, bottom: 0, borderLeftWidth: 4, borderBottomWidth: 4, borderBottomLeftRadius: 12 },
  bottomRight: { right: 0, bottom: 0, borderRightWidth: 4, borderBottomWidth: 4, borderBottomRightRadius: 12 },
});
