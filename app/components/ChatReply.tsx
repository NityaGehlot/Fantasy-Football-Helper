// components/ChatReply.tsx
// An assistant reply with light formatting: bold, bullet rows with a hanging indent, headings.

import React from 'react';
import { Text, View, type TextStyle } from 'react-native';
import { parseChatReply, type Span } from '../services/chatFormat';
import { useTheme } from '../context/ThemeContext';

export default function ChatReply({ text, style }: { text: string; style: TextStyle }) {
  const { colors } = useTheme();
  const lines = parseChatReply(text);
  const toneColor = { good: colors.success, bad: colors.danger, warn: colors.warning } as const;
  // Bold names and labels in the accent color; gains green, losses and injuries red, warnings amber.
  const spans = (s: Span[], heading = false) =>
    s.map((sp, i) =>
      sp.tone ? (
        <Text key={i} style={{ fontWeight: '800', color: toneColor[sp.tone] }}>{sp.text}</Text>
      ) : sp.bold && !heading ? (
        <Text key={i} style={{ fontWeight: '800', color: colors.primary }}>{sp.text}</Text>
      ) : (
        sp.text
      )
    );
  return (
    <View>
      {lines.map((l, i) => {
        if (l.kind === 'gap') return <View key={i} style={{ height: 10 }} />;
        if (l.kind === 'heading')
          return (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: i ? 6 : 0, marginBottom: 2 }}>
              <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: colors.primary }} />
              <Text selectable style={[style, { fontWeight: '800', fontSize: 16, color: colors.text, flex: 1 }]}>{spans(l.spans, true)}</Text>
            </View>
          );
        if (l.kind === 'bullet')
          return (
            <View key={i} style={{ flexDirection: 'row', paddingLeft: 2, marginTop: 2 }}>
              <Text style={[style, { width: l.marker === '•' ? 16 : 22, color: colors.primary, fontWeight: '800' }]}>{l.marker}</Text>
              <Text selectable style={[style, { flex: 1 }]}>{spans(l.spans)}</Text>
            </View>
          );
        return <Text key={i} selectable style={style}>{spans(l.spans)}</Text>;
      })}
    </View>
  );
}
