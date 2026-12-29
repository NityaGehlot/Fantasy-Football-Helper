// components/ChatReply.tsx
// An assistant reply with light formatting: bold, bullet rows with a hanging indent, headings.

import React from 'react';
import { Text, View, type TextStyle } from 'react-native';
import { parseChatReply, type Span } from '../services/chatFormat';
import { useTheme } from '../context/ThemeContext';

export default function ChatReply({ text, style }: { text: string; style: TextStyle }) {
  const { colors } = useTheme();
  const lines = parseChatReply(text);
  const spans = (s: Span[]) => s.map((sp, i) => (sp.bold ? <Text key={i} style={{ fontWeight: '800', color: colors.text }}>{sp.text}</Text> : sp.text));
  return (
    <View>
      {lines.map((l, i) => {
        if (l.kind === 'gap') return <View key={i} style={{ height: 10 }} />;
        if (l.kind === 'heading') return <Text key={i} selectable style={[style, { fontWeight: '800', marginTop: i ? 4 : 0 }]}>{spans(l.spans)}</Text>;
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
