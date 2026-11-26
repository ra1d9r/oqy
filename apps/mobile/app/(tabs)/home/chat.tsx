import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { localChatFallback, localChatIntro, localQuickReplies } from '../../../src/data/l10n';
import type { ChatMessage } from '../../../src/data/schema';
import { useStore } from '../../../src/data/store';
import { colors, fonts, minTouch, radius, screenPadding, spacing, stroke } from '../../../src/theme';
import { Mascot } from '../../../src/ui/illustrations';
import { Tappable } from '../../../src/ui/Tappable';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';
import { useT, type T } from '../../../src/ui/useT';

const REPLY_DELAY_MS = 700;

/** «Мой разбор →» (not in Figma): dialogue with Листик and quick hints. */
export default function Chat() {
  const { online } = useStore();
  const t = useT();
  const [messages, setMessages] = useState<ChatMessage[]>(() => localChatIntro(t.lang));
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);

  const send = (text: string, answer: string) => {
    const body = text.trim();
    if (!body) return;
    const now = new Date().toISOString();
    setMessages((m) => [...m, { id: `u${m.length}`, role: 'user', text: body, created_at: now }]);
    setDraft('');
    if (!online) {
      setMessages((m) => [...m, { id: `l${m.length}`, role: 'listik', text: t('ui.chat.savedOffline'), created_at: now }]);
      return;
    }
    setTyping(true);
    setTimeout(() => {
      setTyping(false);
      setMessages((m) => [...m, { id: `l${m.length}`, role: 'listik', text: answer, created_at: new Date().toISOString() }]);
    }, REPLY_DELAY_MS);
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bgSurface }}>
      <TopBar left="back" title={t('ui.chat.kicker')} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scroll}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
          contentContainerStyle={{ padding: screenPadding, paddingTop: spacing.md, gap: spacing.md }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.sm }}>
            <Mascot width={56} />
            <View style={{ flex: 1 }}>
              <Txt variant="displayM">{t('ui.chat.name')}</Txt>
              <Txt variant="caption" color={colors.textSecondary}>
                {t(online ? 'ui.chat.online' : 'ui.chat.offline')}
              </Txt>
            </View>
          </View>
          {messages.map((m) => (
            <Bubble key={m.id} message={m} t={t} />
          ))}
          {typing ? (
            <Txt variant="caption" color={colors.textSecondary} accessibilityLiveRegion="polite">
              {t('ui.chat.typing')}
            </Txt>
          ) : null}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: screenPadding, paddingVertical: spacing.sm }} style={{ flexGrow: 0 }}>
          {localQuickReplies(t.lang).map((q) => (
            <Tappable
              key={q.id}
              label={q.label}
              onPress={() => send(q.label, q.answer)}
              style={{ paddingHorizontal: spacing.lg, justifyContent: 'center', borderRadius: radius.full, borderWidth: stroke, borderColor: colors.borderStrong, backgroundColor: colors.accentSkySoft }}
            >
              <Txt variant="labelM">{q.label}</Txt>
            </Tappable>
          ))}
        </ScrollView>

        <View style={{ flexDirection: 'row', gap: spacing.sm, paddingHorizontal: screenPadding, paddingBottom: spacing.md }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={t('ui.chat.placeholder')}
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel={t('ui.chat.inputA11y')}
            onSubmitEditing={() => send(draft, localChatFallback(t.lang))}
            returnKeyType="send"
            style={{
              flex: 1,
              minHeight: 48,
              borderWidth: stroke,
              borderColor: colors.borderStrong,
              borderRadius: radius.md,
              paddingHorizontal: spacing.md,
              fontFamily: fonts.nunitoSemiBold,
              fontSize: 16,
              color: colors.textPrimary,
              backgroundColor: colors.bgSurfaceWarm,
            }}
          />
          <Tappable
            label={t('ui.chat.send')}
            tactile
            disabled={!draft.trim()}
            onPress={() => send(draft, localChatFallback(t.lang))}
            style={{ width: 48, minHeight: minTouch, borderRadius: radius.md, borderWidth: stroke, borderColor: colors.borderStrong, backgroundColor: colors.lavender, alignItems: 'center', justifyContent: 'center' }}
          >
            <Txt variant="labelL">→</Txt>
          </Tappable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Bubble({ message, t }: { message: ChatMessage; t: T }) {
  const mine = message.role === 'user';
  return (
    <View
      accessible
      accessibilityLabel={`${t(mine ? 'ui.chat.you' : 'ui.chat.name')}: ${message.text}`}
      style={{
        alignSelf: mine ? 'flex-end' : 'flex-start',
        maxWidth: '85%',
        padding: spacing.md,
        borderWidth: stroke,
        borderColor: colors.borderStrong,
        borderRadius: radius.md,
        borderBottomRightRadius: mine ? 4 : radius.md,
        borderBottomLeftRadius: mine ? radius.md : 4,
        backgroundColor: mine ? colors.lavender : colors.accentMintSoft,
      }}
    >
      <Txt variant="bodyL">{message.text}</Txt>
    </View>
  );
}
