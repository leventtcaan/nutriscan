import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Text } from '../../components/Text';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { ApiError } from '../../api/errors';
import { displayName } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { ConditionImage } from '../../components/ConditionImage';
import { Icon } from '../../components/Icon';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { Panel } from '../../components/Panel';
import { PhotoStage } from '../../components/PhotoStage';
import { RoundButton, TopBar } from '../../components/Screen';
import { Sheet } from '../../components/Sheet';
import { t } from '../../i18n';
import { displaySentence } from '../../i18n/displayText';
import {
  getSession, type NutritionField, type Session, storedUnchanged, unreadLines, updateSession, useSession,
} from '../../state/session';
import { useSettings } from '../../state/settings';
import { rememberOpen, useTrip } from '../../state/trip';
import { askedConditions, dropUnsupported, readyPeople, unfinishedPeople } from '../../state/people';
import { fixed, spacing, touchTarget, typography, useInsets, useReducedMotion, useTheme } from '../../theme';
import { addNutrientLabel, buildAnalysisRequest, capitalize, nutrientLabel, NUTRITION_FIELDS } from '../review/reviewModel';
import { setFavourite } from '../history/actions';
import { NutritionCard } from '../nutrition/NutritionCard';
import { ringAllowed, ringValues, shownAmount } from '../nutrition/ring';
import { getPantry, usePantry } from '../pantry/pantry';
import { evaluator, outcomesOf, warnedMost } from '../pantry/evaluations';
import { daysSince, isOld } from '../pantry/pantryStore';
import { tripProduct } from '../pantry/tripProduct';
import { isWater } from '../products/water';
import { ingredientsBoxes, placeWords, resultWords } from './marks';
import { askWords, uncertainWords, useWordVersion } from './wordStore';
import { readFrom, withUnreadLines } from './outcomeExplanation';
import { Misread, unreadWords, useWords, WordMeanings } from './WordHelp';
import { Ingredients } from './Ingredients';
import { PeopleStrip } from './PeopleStrip';
import { ProductHead, RecordNotice } from './ProductHead';
import { adoptScan, locate, usePhotoLabel } from './photo';
import { answerFor, conditionNames, type ResultCard, resultNotice, type ResultsView, sortResults, viewFromAnalysis, viewFromAnalysisError } from './resultsModel';

export type Destination = { screen: 'text' } | { screen: 'value'; field: string } | { screen: 'profile' } | { screen: 'new' }
  | { screen: 'retake' } | { screen: 'family' } | { screen: 'reply' } | { screen: 'save' } | { screen: 'update' } | { screen: 'home' } | { screen: 'compare'; id: string } | { screen: 'why'; conditionId: string };

interface ResultsScreenProps {
  client?: ApiClient;
  onNavigate: (to: Destination) => void;
}

const noBoxes: never[] = [];

/** "Gluten" on the list and "gluten" in the warning under it are one word. */
const distinct = (words: readonly string[]) => [...new Map(words.map((word) => [word.toLocaleLowerCase('tr-TR'), word])).values()];

/** The one line under a condition's name: the label's own words when they decided the result, else the sentence. */
function shortLine(card: ResultCard): string {
  if (card.words.length === 0) return displaySentence(card.line.text);
  // "Süt · süt" says it twice.
  const words = distinct(card.words);
  const named = card.shortName.toLocaleLowerCase('tr-TR');
  const telling = words.filter((word) => word.toLocaleLowerCase('tr-TR') !== named);
  const [first, second, ...rest] = telling.length > 0 ? telling : words;
  return [first, second].filter(Boolean).join(', ') + (rest.length ? '…' : '');
}

function spoken(card: ResultCard, note?: string, who?: string | null): string {
  return [who && `${who}.`, `${card.accessibilityLabel}.`, note ?? displaySentence(card.line.text), card.limitNote, card.missingNutrition?.text, card.scopeNote]
    .filter(Boolean).join(' ');
}

/** Which product this is, when anything but its ingredients says so. */
function OpenProduct({ session: { record, stored, pack } }: { session: Session }) {
  if (stored?.name) return <KeptProduct id={stored.id} />;
  const name = record?.name || pack?.name || record?.brand;
  return name ? <ProductHead name={name} brand={record?.brand} picture={record?.photo ?? pack?.picture ?? null} /> : null;
}

function KeptProduct({ id }: { id: string }) {
  const product = usePantry().products.find((item) => item.id === id);
  return product ? <ProductHead name={product.name} picture={product.picture ?? getPantry().photoUri(product)} /> : null;
}

function Heart({ target, on, overPhoto = false }: { target: Parameters<typeof setFavourite>[0]; on: boolean; overPhoto?: boolean }) {
  const { colors } = useTheme();
  return (
    <RoundButton
      icon={on ? 'heart-full' : 'heart'}
      label={t(on ? 'results.unfavourite' : 'results.favourite')}
      overPhoto={overPhoto}
      color={on ? colors.accent : colors.text}
      onPress={() => setFavourite(target, !on)}
    />
  );
}

function KeptHeart({ id }: { id: string }) {
  const product = usePantry().products.find((item) => item.id === id);
  return product ? <Heart target={{ id }} on={product.shelf === 'buy'} /> : null;
}

interface CardProps {
  card: ResultCard;
  personName: string | null;
  /** Read out first when there are several people: the same condition can be on for more than one of them. */
  who?: string | null;
  /** Replaces the sentence while a reading waits for its "yes", or when the value is not on the label. */
  note?: string;
  onOpen: (conditionId: string) => void;
}

const ResultBanner = memo(function ResultBanner({ card, personName, who, note, onOpen }: CardProps) {
  const { colors } = useTheme();
  const { background, text } = colors.outcome[card.outcome];
  // Only an answer to act on fills the band; the other two would fade into the grey page.
  const loud = card.outcome === 'NOT_SUITABLE' || card.outcome === 'CAUTION';
  return (
    <Pressable
      testID="result-card"
      accessibilityRole="button"
      accessibilityLabel={spoken(card, note, who)}
      accessibilityHint={t('results.whyHint')}
      onPress={() => onOpen(card.conditionId)}
      style={({ pressed }) => [
        styles.banner, loud ? { backgroundColor: background } : [styles.quiet, { borderColor: colors.line }], pressed && styles.dimmed,
      ]}
    >
      <OutcomeIcon outcome={card.outcome} size={46} onBanner absent={card.open?.kind === 'absent'} />
      <View style={styles.fill}>
        <Text maxFontSizeMultiplier={1.6} style={[typography.note, styles.rowName, { color: text }]}>{personName ? t('results.forWho', { name: personName }) : t('results.forYou')}</Text>
        <Text maxFontSizeMultiplier={1.8} style={[styles.verdict, { color: text }]}>{card.headline ?? card.label}</Text>
        {card.headline && <Text style={[typography.body, styles.under, { color: text }]}>{card.label}</Text>}
        <Text style={[typography.body, { color: text }]}>
          {[!card.headline?.includes(card.shortName) && card.shortName, note ?? shortLine(card)].filter(Boolean).join(t('results.separator'))}
        </Text>
        {card.limitNote && <Text style={[typography.note, styles.gap, { color: text }]}>{card.limitNote}</Text>}
        {card.missingNutrition && <Text style={[typography.note, styles.gap, { color: text }]}>{card.missingNutrition.text}</Text>}
        {card.scopeNote && <Text style={[typography.note, styles.gap, { color: text }]}>{card.scopeNote}</Text>}
      </View>
      <Icon name="forward" color={text} />
    </Pressable>
  );
});

const ResultRow = memo(function ResultRow({ card, note, onOpen }: CardProps) {
  const { colors } = useTheme();
  const muted = [typography.note, { color: colors.muted }];
  return (
    <Pressable
      testID="result-card"
      accessibilityRole="button"
      accessibilityLabel={spoken(card, note)}
      accessibilityHint={t('results.whyHint')}
      onPress={() => onOpen(card.conditionId)}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
    >
      <ConditionImage conditionId={card.conditionId} size={48} />
      <View style={styles.fill}>
        <View style={styles.rowHead}>
          <Text style={[typography.heading, styles.rowName, { color: colors.text }]}>{card.shortName}</Text>
          <View style={styles.rowOutcome}>
            <OutcomeIcon outcome={card.outcome} absent={card.open?.kind === 'absent'} />
            <Text style={[styles.outcomeText, styles.rowName, { color: card.outcome === 'NOT_SUITABLE' ? colors.danger : colors.text }]}>{card.label}</Text>
          </View>
        </View>
        <Text style={muted}>{[card.headline, capitalize(note ?? shortLine(card))].filter(Boolean).join(t('results.separator'))}</Text>
        {card.limitNote && <Text style={muted}>{card.limitNote}</Text>}
        {card.missingNutrition && <Text style={muted}>{card.missingNutrition.text}</Text>}
        {card.scopeNote && <Text style={muted}>{card.scopeNote}</Text>}
      </View>
    </Pressable>
  );
});

function DetailRow({ label, icon, expanded, line = false, onPress }: { label: string; icon: 'forward' | 'up' | 'down'; expanded?: boolean; line?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded }}
      onPress={onPress}
      style={({ pressed }) => [styles.link, line && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line }, pressed && styles.dimmed]}
    >
      <Text style={[typography.body, styles.linkText, { color: colors.text }]}>{label}</Text>
      <Icon name={icon} size={18} color={colors.muted} />
    </Pressable>
  );
}

/** Small, beside the one main action. */
function SideButton({ label, text, onPress }: { label: string; text: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.next, { backgroundColor: colors.paper }, pressed && styles.dimmed]}
    >
      <Icon name="camera" size={26} color={colors.text} />
      <Text maxFontSizeMultiplier={1.4} style={[styles.nextText, { color: colors.text }]}>{text}</Text>
    </Pressable>
  );
}

export function ResultsScreen({ client = api, onNavigate }: ResultsScreenProps) {
  const [request, setRequest] = useState<Exclude<ResultsView, { status: 'content' }> | { status: 'answered' }>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [waiting, setWaiting] = useState(false);
  /** Conditions the service has retired, taken out while answering. */
  const [removed, setRemoved] = useState<string[]>([]);
  const [cooldown, setCooldown] = useState(0);
  const [groupOpen, setGroupOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [openShown, setOpenShown] = useState({ open: false, absent: false });
  const scrollRef = useRef<ScrollView>(null);
  /** Its own rows open more text later; only the first look moves the page. */
  const detailsSeen = useRef(false);
  const detailsTop = useRef(0);
  const session = useSession();
  const { ring: ringOn } = useSettings();
  const { revision, analysis: answer, draft, personName, selected, absent, catalog, personId } = session;
  // One answer holds everyone; changing the person only shows another part of it.
  const analysis = useMemo(() => answer && answerFor(answer, selected), [answer, selected]);
  const wordsTold = useWordVersion();
  const view = useMemo((): ResultsView => {
    if (request.status !== 'answered') return request;
    return analysis ? viewFromAnalysis(analysis, catalog, selected) : { status: 'loading' };
    // The meaning of a word can settle that something is not on the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis, catalog, request, selected, wordsTold]);

  useEffect(() => {
    if (answer?.results.some(({ outcome }) => outcome === 'UNVERIFIED')) void askWords(uncertainWords(answer.mentions), client);
  }, [answer, client]);
  const people = readyPeople(session);
  const activeName = personName ?? (people.length > 1 ? t('who.selfShort') : null);
  const who = people.length > 1 ? activeName : null;
  // Said out loud, or the result would look as if it held for everyone at home.
  const unfinished = unfinishedPeople(session);
  // Its place among the products looked at, for the heart and the comparison.
  const looked = useTrip().find(({ id }) => id === session.tripId);
  const keptId = storedUnchanged(session) ? session.stored?.id : undefined;
  const placeId = looked?.id ?? keptId;
  const checkedAt = looked?.at ?? (storedUnchanged(session) ? session.stored?.checkedAt : undefined);
  const old = checkedAt !== undefined && isOld({ checkedAt }) ? daysSince(checkedAt) : null;
  const asked = askedConditions(session).join();
  const photoLabel = usePhotoLabel();
  const { colors, isDark } = useTheme();
  const insets = useInsets();
  const reduceMotion = useReducedMotion();
  const { width, height, fontScale } = useWindowDimensions();

  useEffect(() => {
    // Taking over a new scan changes the revision, which runs this effect again with the new product.
    adoptScan();
    if (getSession().revision !== revision) return undefined;

    let active = true;
    setRequest({ status: 'loading' });
    setWaiting(false);
    setGroupOpen(false);
    setDetailsOpen(false);
    setOpenShown({ open: false, absent: false });
    updateSession({ analysis: null });
    const waitingTimer = setTimeout(() => {
      if (active) setWaiting(true);
    }, 2000);

    async function analyze() {
      try {
        const current = getSession();
        const body = buildAnalysisRequest(current.draft, askedConditions(current));
        const [received] = await Promise.all([
          client.createAnalysis(body),
          // Names come with the condition list. Without it the result is still right, so a failure here is not an error.
          current.catalog.length > 0 ? null : Promise.resolve(client.listConditions())
            .then((list) => updateSession({ catalog: list?.conditions ?? [] })).catch(() => undefined),
        ]);
        if (active) {
          const response = unreadLines(current) ? withUnreadLines(received, readFrom(current.record)) : received;
          const empty = response.results.length === 0;
          // A new product opens on the person it says most about. Later answers (a number typed for someone) stay with them.
          const warned = current.tripId === null && !current.stored?.opened && warnedMost(readyPeople(current), outcomesOf(response.results), current.personId);
          updateSession({
            analysis: empty ? null : response,
            ...(warned && { personId: warned.id, personName: warned.name, selected: warned.conditions }),
          });
          setRequest({ status: empty ? 'empty' : 'answered' });
          const item = rememberOpen();
          if (item && !empty) evaluator.learn(tripProduct(item), body.conditions, received);
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 422 && await dropRetired().catch(() => false)) {
          // Someone's conditions changed, so this effect is already running again with what is left.
          return;
        }
        // analysis was already cleared when this request started, so nothing stale is left for "Neden?".
        if (!active) return;
        setRequest(viewFromAnalysisError(error));
        // Without a connection the text is still worth keeping; it is asked again when opened.
        rememberOpen();
      } finally {
        clearTimeout(waitingTimer);
      }
    }

    async function dropRetired() {
      const { conditions } = await client.listConditions();
      if (conditions.length === 0) return false;
      const { catalog: before } = getSession();
      const gone = await dropUnsupported(conditions.map(({ condition_id }) => condition_id));
      updateSession({ catalog: conditions });
      setRemoved(gone.map(({ person, conditions: ids }) => t(person.guest ? 'results.retiredGuest' : 'results.retired', {
        name: displayName(person), conditions: conditionNames(ids, before).join(', '),
      })));
      return gone.length > 0 && askedConditions(getSession()).length > 0;
    }

    void analyze();
    return () => {
      active = false;
      clearTimeout(waitingTimer);
    };
  }, [client, attempt, revision, asked]);

  const retryAfter = view.status === 'error' ? view.retryAfterSeconds : undefined;
  useEffect(() => {
    if (retryAfter === undefined) {
      setCooldown(0);
      return undefined;
    }
    setCooldown(retryAfter);
    const timer = setInterval(() => {
      setCooldown((current) => {
        if (current <= 1) {
          clearInterval(timer);
          return 0;
        }
        return current - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [retryAfter, view]);

  const announced = view.status === 'error' ? `${view.title}. ${view.message}`
    : view.status === 'empty' ? t('results.empty')
      : view.status === 'content' ? [who && `${who}.`, `${view.cards[0].accessibilityLabel}.`].filter(Boolean).join(' ') : null;
  // By its words: the view is made anew with every word explained, also for another product.
  useEffect(() => {
    if (announced) AccessibilityInfo.announceForAccessibility(announced);
  }, [announced]);

  const words = useMemo(() => (analysis
    ? sortResults(analysis.results, selected).map((result) => (
      result.outcome === 'UNVERIFIED' ? [] : resultWords(result, analysis.mentions)
    )) : []), [analysis, selected]);
  const marked = useMemo(() => words.flat(), [words]);
  const { marks, focus } = useMemo(() => {
    if (!photoLabel) return { marks: noBoxes, focus: noBoxes };
    const place = (text: string) => locate(photoLabel, text);
    // The photo moves to the first word of the most important result that can be found on it.
    const first = words.flat().map(({ raw }) => place(raw)).find((boxes) => boxes.length > 0);
    return { marks: placeWords(words.flat(), place), focus: first ?? ingredientsBoxes(photoLabel) };
  }, [photoLabel, words]);

  const unknown = useWords(useMemo(() => (answer && !session.record ? unreadWords(analysis ?? answer) : []), [analysis, answer, session.record]), client);

  const openWhy = useCallback((conditionId: string) => onNavigate({ screen: 'why', conditionId }), [onNavigate]);
  const body = [typography.body, { color: colors.text }];
  const muted = [typography.note, { color: colors.muted }];
  const { pinned, disclaimer } = resultNotice(client, analysis);

  const strip = answer && people.length > 1 && <Panel order={1} style={styles.people}><PeopleStrip people={people} personId={personId} answer={answer} /></Panel>;

  function neededField(card: ResultCard): string | null {
    const action = card.missingNutrition?.action ?? card.line.action;
    return action?.kind === 'add_nutrient' ? action.field : null;
  }

  function noteFor(card: ResultCard): string | undefined {
    const field = neededField(card);
    // A result that already stands on other evidence keeps its own sentence.
    if (!field || card.missingNutrition) return undefined;
    return absent.has(field) ? t('results.absentNutrient') : undefined;
  }

  function renderAction(card: ResultCard) {
    const field = neededField(card);
    if (field) {
      const label = addNutrientLabel(field);
      if (!label || absent.has(field)) return null;
      return <Button variant="pill" align="start" label={label} onPress={() => onNavigate({ screen: 'value', field })} />;
    }
    return card.line.action && !unreadLines(session)
      ? <Button variant="pill" align="start" label={t('results.fixText')} onPress={() => onNavigate({ screen: 'text' })} />
      : null;
  }

  function renderGroup(cards: ResultCard[], noRules: boolean) {
    const [first] = cards;
    return (
      <>
      <Panel style={styles.hero}>
        <OpenProduct session={session} />
        <View testID="combined-result-card" style={[styles.banner, styles.quiet, { borderColor: colors.line }]}>
          <OutcomeIcon outcome={first.outcome} size={46} onBanner />
          <View style={styles.fill}>
            <Text maxFontSizeMultiplier={1.6} style={[typography.note, styles.rowName, { color: colors.text }]}>{activeName ? t('results.forWho', { name: activeName }) : t('results.forYou')}</Text>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.8} style={[styles.verdict, { color: colors.text }]}>{first.headline ?? first.label}</Text>
            {first.headline && <Text style={[body, styles.under]}>{first.label}</Text>}
            <Text style={body}>
              {noRules ? t('results.combinedNoRules', { count: cards.length }) : noteFor(first) ?? displaySentence(first.line.text)}
            </Text>
          </View>
        </View>
        <View testID="combined-reasons" style={styles.heroAction}>
        {renderAction(first)}
        <Button label={t('results.why')} expanded={groupOpen} variant="text" align="start" onPress={() => setGroupOpen(!groupOpen)} />
        {groupOpen && cards.map((card) => (
          <Button
            key={card.conditionId}
            label={card.name}
            accessibilityLabel={t('results.whyLabel', { name: card.name })}
            variant="text"
            align="start"
            onPress={() => openWhy(card.conditionId)}
          />
        ))}
        </View>
      </Panel>
      {strip}
      </>
    );
  }

  function renderMessage(icon: ReactNode, title: string, messages: string[], actions: ReactNode) {
    return (
      <View style={styles.message}>
        {icon}
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, styles.center, styles.messageTitle, { color: colors.text }]}>{title}</Text>
        {messages.map((message) => <Text key={message} accessibilityLiveRegion="polite" style={[body, styles.center]}>{message}</Text>)}
        <View style={styles.messageActions}>{actions}</View>
      </View>
    );
  }

  function renderContent() {
    if (view.status === 'loading') {
      return renderMessage(
        <ActivityIndicator
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={t('results.loading')}
          animating={!reduceMotion}
          hidesWhenStopped={false}
          color={colors.accent}
          size="large"
        />,
        t('results.loading'),
        waiting ? [t('results.waiting')] : [],
        <Button label={t('common.cancel')} variant="text" onPress={() => onNavigate({ screen: 'home' })} />,
      );
    }

    if (view.status === 'empty' || view.status === 'error') {
      const error = view.status === 'error' ? view : { title: t('results.empty'), message: t('errors.kept'), action: 'review', offline: false };
      return renderMessage(
        <Icon name={error.offline ? 'cloud-off' : 'retry'} size={40} color={colors.accent} />,
        error.title,
        [error.message, ...(error.action === 'retry' ? [t(photoLabel ? 'errors.keptPhoto' : 'errors.kept')] : [])],
        <>
          {error.action === 'retry' && (
            <Button
              label={cooldown > 0 ? t('results.retryIn', { seconds: cooldown }) : t('common.retry')}
              disabled={cooldown > 0}
              onPress={() => setAttempt((current) => current + 1)}
            />
          )}
          {error.action === 'profile' && <Button label={t('results.backToProfile')} onPress={() => onNavigate({ screen: 'profile' })} />}
          {error.action !== 'profile' && (session.record ? (
            <Button label={t('record.scan')} variant={error.action === 'retry' ? 'text' : 'primary'} onPress={() => onNavigate({ screen: 'retake' })} />
          ) : (
            <Button label={t('results.checkText')} variant={error.action === 'retry' ? 'text' : 'primary'} onPress={() => onNavigate({ screen: 'text' })} />
          ))}
        </>,
      );
    }

    // What was found comes first and alone. Conditions nothing was found for share one line: ten rows of "Doğrulanamadı"
    // would bury the one answer the user came for.
    // The strongest result stays on top: "Engel bulunmadı" never stands above a condition that is still open.
    const [first, ...below] = view.cards;
    const others = below.filter(({ outcome }) => outcome !== 'UNVERIFIED');
    const rest = below.filter(({ outcome }) => outcome === 'UNVERIFIED');
    // The answer comes first. Only when it is not settled yet do the lines that were missed explain it.
    const refused = first.outcome === 'NOT_SUITABLE';
    const ring = !ringOn ? 'off' : answer && ringAllowed(answer.results.map(({ outcome }) => outcome)) ? 'shown' : 'hidden';
    // Without a value and without a ring to fill there would be an empty card.
    const nutrition = ring === 'shown' || ringValues(draft).some(({ amount }) => amount !== null);
    // Of a product known by its name alone nothing was read; its back is the next step, not one number of its table.
    const nameOnly = session.record && (!session.record.ingredients_text || water) && Object.keys(draft.nutrition).length === 0;
    const unreadNotice = !session.record && unreadLines(session) && (
      <Panel order={1} testID="unread-lines">
        <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>{t('unread.title')}</Text>
        <Text style={body}>{t('unread.body')}</Text>
        <View style={styles.unreadActions}>
          <Button variant="pill" label={t('unread.retake')} onPress={() => onNavigate({ screen: 'retake' })} />
          <Button variant="text" label={t('results.fixText')} onPress={() => onNavigate({ screen: 'text' })} />
        </View>
      </Panel>
    );
    const action = renderAction(first);
    const listed = analysis && (!session.record || session.record.ingredients_text);
    return (
      <>
        {removed.map((line) => <Text key={line} accessibilityLiveRegion="polite" style={[muted, styles.retired]}>{line}</Text>)}
        {old !== null && <Panel><Text accessibilityLiveRegion="polite" style={[body, styles.openTitle]}>{t('product.old', { count: old })}</Text></Panel>}
        {!refused && unreadNotice}
        {view.sharedCause ? renderGroup(view.cards, view.sharedCause === 'no_rules') : (
          <>
            {/* What it is and what it means for this person are one thing, so they are one card. */}
            <Panel style={styles.hero}>
              <OpenProduct session={session} />
              <ResultBanner card={first} personName={activeName} who={who} note={noteFor(first)} onOpen={openWhy} />
              {action && <View style={styles.heroAction}>{action}</View>}
            </Panel>
            {strip}
            {below.length > 0 && (
              <Panel order={2} style={styles.rows}>
                {others.map((card, index) => (
                  <View key={card.conditionId} style={index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line }}>
                    <ResultRow card={card} personName={null} note={noteFor(card)} onOpen={openWhy} />
                    {renderAction(card) && <View style={styles.rowAction}>{renderAction(card)}</View>}
                  </View>
                ))}
                {[rest.filter(({ open }) => open?.kind !== 'absent'), rest.filter(({ open }) => open?.kind === 'absent')].map((cards, index, both) => cards.length > 0 && (
                  <View key={index ? 'absent' : 'open'}>{renderOpen(cards, first.outcome === 'UNVERIFIED', others.length > 0 || (index > 0 && both[0].length > 0))}</View>
                ))}
              </Panel>
            )}
          </>
        )}
        {!refused && !unreadNotice && <Misread misread={unknown.misread} fix={photoLabel ? { label: t('unread.retake'), onPress: () => onNavigate({ screen: 'retake' }) }
          : { label: t('results.fixText'), onPress: () => onNavigate({ screen: 'text' }) }} />}
        {session.record && !session.record.ingredients_text && <Panel order={3}><RecordNotice record={session.record} client={client} /></Panel>}
        {listed && (
          <Panel order={3}>
            <Ingredients text={session.record?.ingredients_text ?? draft.ingredientsText} mentions={analysis.mentions} words={marked} record={session.record} />
          </Panel>
        )}
        {!nameOnly && nutrition && (
          <Panel order={4}>
            <NutritionCard draft={draft} ring={ring} absent={absent} onAdd={(field) => onNavigate({ screen: 'value', field })} />
          </Panel>
        )}
        <View onLayout={({ nativeEvent: { layout } }) => { detailsTop.current = layout.y; }}>
        <Panel order={5} style={styles.rows}>
          {/* Said on the first look: the result would seem to hold for them too. */}
          {unfinished.length > 0 && (
            <DetailRow label={t('results.unfinished', { names: unfinished.map(displayName).join(', ') })} icon="forward" onPress={() => onNavigate({ screen: 'family' })} />
          )}
          <DetailRow label={t('results.details')} icon={detailsOpen ? 'up' : 'down'} expanded={detailsOpen} line={unfinished.length > 0} onPress={() => { detailsSeen.current = false; setDetailsOpen(!detailsOpen); }} />
          {detailsOpen && (
            // Opened below the fold it would look as if nothing happened.
            <View testID="details" onLayout={() => { if (!detailsSeen.current) { detailsSeen.current = true; scrollRef.current?.scrollTo({ y: detailsTop.current, animated: !reduceMotion }); } }}>
              {refused && unreadNotice}
              {renderDetails(view.explanation)}
            </View>
          )}
        </Panel>
        </View>
        {disclaimer && <Text style={[muted, styles.center]}>{disclaimer}</Text>}
      </>
    );
  }

  /** The conditions without a finding, in one line that opens. */
  function renderOpen(cards: ResultCard[], also: boolean, line: boolean) {
    const absentHere = cards[0].open?.kind === 'absent';
    const shown = openShown[absentHere ? 'absent' : 'open'];
    const names = cards.map(({ shortName, open }) => (absentHere && open?.food) || shortName).filter((name, index, all) => all.indexOf(name) === index);
    const [only] = cards;
    // The same words as the answer above would read as if it were said twice.
    const repeated = view.status === 'content' && view.cards[0].headline === only.headline;
    const title = cards.length === 1 && only.headline ? repeated ? only.shortName : only.headline
      : !absentHere ? t(also ? 'results.openAlso' : 'results.open', { count: cards.length })
        : names.length > 3 ? t('open.absentCount', { count: names.length }) : t('open.absentMany', { foods: names.join(', ') });
    const under = cards.length === 1 && only.headline ? shortLine(only) : absentHere && names.length <= 3 ? t('open.absentLine') : names.join(', ');
    return (
      <View testID="open-results" style={line && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title}. ${under}. ${t('outcome.UNVERIFIED')}.`}
          accessibilityState={{ expanded: shown }}
          onPress={() => setOpenShown({ ...openShown, [absentHere ? 'absent' : 'open']: !shown })}
          style={({ pressed }) => [styles.openHead, pressed && { opacity: 0.6 }]}
        >
          <OutcomeIcon outcome="UNVERIFIED" size={26} absent={absentHere} />
          <View style={styles.fill}>
            <Text maxFontSizeMultiplier={1.7} style={[typography.body, styles.openTitle, { color: colors.text }]}>{title}</Text>
            <Text maxFontSizeMultiplier={1.4} numberOfLines={shown ? undefined : 2} style={muted}>{under}</Text>
          </View>
          <Icon name={shown ? 'up' : 'down'} size={20} color={colors.muted} />
        </Pressable>
        {shown && cards.map((card) => (
          <View key={card.conditionId} style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line }}>
            <ResultRow card={card} personName={null} note={noteFor(card)} onOpen={openWhy} />
            {renderAction(card) && <View style={styles.rowAction}>{renderAction(card)}</View>}
          </View>
        ))}
      </View>
    );
  }

  /** Everything that is not the answer: one tap away, so the answer stands alone. */
  function renderDetails(explanation: string | null) {
    return (
      <>
        {explanation !== null && (
          <View style={styles.explanation}>
            <Text accessibilityRole="header" style={[typography.heading, { color: colors.text }]}>{t('results.explanationTitle')}</Text>
            <Text style={body}>{explanation}</Text>
          </View>
        )}
        <View>
          {[
            ...NUTRITION_FIELDS.filter(({ key }) => draft.nutrition[key] !== undefined).map(({ key }) => ({
              label: t('results.editNutrient', { name: capitalize(nutrientLabel(key, true)), value: shownAmount(draft.nutrition[key]!) }),
              to: { screen: 'value', field: key } as Destination,
            })),
            ...(placeId ? [{ label: t('compare.other'), to: { screen: 'compare', id: placeId } as Destination }] : []),
            ...(session.stored || session.record ? [] : [{ label: t('reply.open'), to: { screen: 'reply' } as Destination }]),
            { label: t(session.label ? 'results.misread' : 'results.editText'), to: { screen: 'text' } as Destination },
          ].map(({ label, to }) => <DetailRow key={label} label={label} icon="forward" line onPress={() => onNavigate(to)} />)}
        </View>
        <WordMeanings known={unknown.known} />
      </>
    );
  }

  // "Dolaba koy" right under "Uygun değil" would read as advice to take it.
  const water = session.record !== null && isWater(session.record);
  const unsuitable = view.status === 'content' && view.cards[0].outcome === 'NOT_SUITABLE';
  // The back of the pack could only confirm it: the next product is what someone in front of a shelf wants.
  const settled = session.record !== null && ((unsuitable && Boolean(session.record.ingredients_text)) || water);
  // Large text needs more of the screen; the photo gives way but never disappears.
  const share = fontScale > 1.3 ? 0.74 : view.status === 'content' && view.cards.length > 2 ? 0.6 : 0.54;
  const sheetHeight = Math.round(height * share);
  const photoHeight = height - sheetHeight + 28;
  const scroll = (
    <>
      <ScrollView ref={scrollRef} style={styles.fill} contentContainerStyle={styles.content}>{renderContent()}</ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        {view.status === 'content' && pinned && (
          <Text maxFontSizeMultiplier={1.4} style={[typography.note, styles.center, { color: colors.muted }]}>{pinned}</Text>
        )}
        {view.status === 'content' && (storedUnchanged(session) ? (
          <Button icon="camera" label={t('results.newLabel')} onPress={() => onNavigate({ screen: 'new' })} />
        ) : (
          <View style={styles.footerActions}>
            <View style={styles.footerMain}>
              {!session.record ? <Button
                label={session.stored?.name ? t('results.updateNamed', { name: session.stored.name })
                  : t(session.stored ? 'results.updateStored' : unsuitable ? 'results.saveUnsuitable' : 'results.save')}
                onPress={() => onNavigate({ screen: session.stored ? 'update' : 'save' })}
              /> : settled ? <Button icon="camera" label={t('results.newLabel')} onPress={() => onNavigate({ screen: 'new' })} />
                : <Button icon="camera" label={t('record.scan')} onPress={() => onNavigate({ screen: 'retake' })} />}
            </View>
            {settled && !water && <SideButton label={t('record.scan')} text={t('results.back')} onPress={() => onNavigate({ screen: 'retake' })} />}
            {!settled && <SideButton label={t('results.newLabel')} text={t('results.next')} onPress={() => onNavigate({ screen: 'new' })} />}
          </View>
        ))}
      </View>
    </>
  );
  // Cards need the grey page; a single message does not.
  const surface = view.status === 'content' ? colors.canvas : colors.paper;
  const close = <RoundButton icon="close" label={t('results.close')} overPhoto={photoLabel !== null} onPress={() => onNavigate({ screen: 'home' })} />;

  const heart = view.status !== 'content' ? null : looked ? <Heart target={{ id: looked.id, item: looked }} on={Boolean(looked.favourite)} overPhoto={photoLabel !== null} />
    : keptId ? <KeptHeart id={keptId} /> : null;

  if (photoLabel) {
    return (
      <View style={[styles.fill, { backgroundColor: fixed.night }]}>
        <StatusBar style="light" />
        <PhotoStage
          photo={photoLabel.photo}
          width={width}
          height={photoHeight}
          top={insets.top + 40}
          bottom={28}
          focus={focus}
          marks={marks}
          dimmed={view.status === 'error'}
          accessibilityLabel={marks.length > 0
            ? t('results.photoMarked', { words: [...new Set(words.flat().map((word) => word.name))].join(', ') })
            : t('results.photo')}
        />
        <View style={[styles.overPhoto, { top: insets.top + 4 }]}>{close}</View>
        {heart && <View style={[styles.overPhotoRight, { top: insets.top + 4 }]}>{heart}</View>}
        <Sheet height={sheetHeight} background={surface}>{scroll}</Sheet>
      </View>
    );
  }

  return (
    <View style={[styles.fill, { backgroundColor: surface, paddingTop: insets.top }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <TopBar left={close} title={view.status === 'content' ? undefined : t('results.title')} right={heart} />
      {scroll}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { textAlign: 'center' },
  gap: { marginTop: 4 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.md, paddingTop: 4, paddingBottom: spacing.md },
  footer: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.xs, gap: spacing.xs },
  retired: { marginBottom: spacing.xs },
  footerActions: { flexDirection: 'row', alignItems: 'stretch', gap: 10 },
  footerMain: { flex: 1, justifyContent: 'center' },
  next: { ...touchTarget, minWidth: 86, borderRadius: 16, alignItems: 'center', justifyContent: 'center', padding: 4 },
  nextText: { fontSize: 13, lineHeight: 17, fontWeight: '700' },
  overPhoto: { position: 'absolute', left: 14 },
  overPhotoRight: { position: 'absolute', right: 14 },
  hero: { padding: 0 },
  quiet: { borderTopWidth: StyleSheet.hairlineWidth },
  heroAction: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  people: { padding: 6 },
  rows: { paddingVertical: 4 },
  banner: { ...touchTarget, flexDirection: 'row', alignItems: 'center', gap: 14, padding: spacing.md },
  dimmed: { opacity: 0.6 },
  verdict: { fontSize: 29, lineHeight: 34, fontWeight: '800', letterSpacing: -0.4 },
  row: { ...touchTarget, minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 10 },
  rowHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.xs },
  rowName: { flexShrink: 1 },
  rowOutcome: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  outcomeText: { ...typography.note, fontWeight: '700' },
  openHead: { ...touchTarget, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  openTitle: { fontWeight: '600' },
  under: { fontWeight: '600', marginTop: 4, marginBottom: 2 },
  rowAction: { paddingLeft: 60, marginBottom: spacing.xs },
  explanation: { gap: 4, paddingVertical: spacing.sm },
  unreadActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md, marginTop: spacing.xs },
  message: { alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.xs, paddingTop: spacing.sm },
  messageTitle: { fontSize: 26, lineHeight: 31 },
  messageActions: { alignSelf: 'stretch', marginTop: spacing.sm },
  link: { ...touchTarget, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  linkText: { flex: 1, fontWeight: '600' },
});
