// app/components/BrandMark.tsx
// The FF Helper logo at any size (the football with a play-route arrow).

import React from 'react';
import { Image } from 'react-native';

export default function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <Image
      source={require('../../assets/brand/ext-128.png')}
      style={{ width: size, height: size, borderRadius: size * 0.22 }}
      accessibilityLabel="FF Helper"
    />
  );
}
