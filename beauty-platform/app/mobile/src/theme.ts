// 設計基準：方向 A「暖陶」（08-design/design-system.md、hifi/style.css）
export const C = {
  bg: '#FBF9F6', surface: '#FFFFFF', sunken: '#F4F0EA',
  ink: '#1A1714', ink2: '#6B635B', ink3: '#A39A90', line: '#ECE6DE',
  clay: '#A8502F', clayPress: '#8E4026', claySoft: '#F6EBE4',
  sage: '#2F6B4F', sageSoft: '#E8F1EB',
  amber: '#8A5A0B', amberSoft: '#FBF1DC',
};

export const R = { sm: 10, md: 14, lg: 20 };

// 字體：使用手機內建字體（iPhone 蘋方／SF、Android Noto），中文粗細才會正確
export const T = {
  h1: { fontSize: 28, fontWeight: '700' as const, letterSpacing: -0.4, lineHeight: 34, color: C.ink },
  h2: { fontSize: 19, fontWeight: '700' as const, letterSpacing: -0.2, color: C.ink },
  body: { fontSize: 15, color: C.ink },
  sub: { fontSize: 13, color: C.ink2 },
  note: { fontSize: 12.5, color: C.ink2, lineHeight: 20 },
  eyebrow: { fontSize: 13, color: C.ink2, fontWeight: '500' as const },
};

export const shadow = {
  shadowColor: '#1A1714', shadowOpacity: 0.07, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2,
};
