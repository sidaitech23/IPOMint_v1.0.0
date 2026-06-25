import React from "react";
import Svg, { Defs, LinearGradient as SvgLinearGradient, Stop, Text as SvgText } from "react-native-svg";

interface GradientMintTextProps {
  fontSize: number;
  letterSpacing?: number;
}

export function GradientMintText({ fontSize, letterSpacing = -0.3 }: GradientMintTextProps) {
  const width  = Math.ceil(fontSize * 3.2);
  const height = Math.ceil(fontSize * 1.2);

  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <Defs>
        <SvgLinearGradient id="mintHdrGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%"   stopColor="#22C55E" />
          <Stop offset="60%"  stopColor="#16A34A" />
          <Stop offset="100%" stopColor="#15803D" />
        </SvgLinearGradient>
      </Defs>
      <SvgText
        fill="url(#mintHdrGrad)"
        fontSize={fontSize}
        fontFamily="Inter_800ExtraBold"
        fontWeight="800"
        letterSpacing={letterSpacing}
        x={0}
        y={fontSize}
      >
        Mint
      </SvgText>
    </Svg>
  );
}
