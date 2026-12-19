/**
 * Paleta de Autenticador Drilo: fría, silenciosa y precisa. El vidrio se
 * reserva para la navegación; el contenido vive sobre superficies sólidas.
 */
export type ColorScheme = 'light' | 'dark';

export interface Palette {
  scheme: ColorScheme;
  bg: string;
  surface: string;
  surfaceSoft: string;
  surfaceSunken: string;
  ink: string;
  ink2: string;
  muted: string;
  faint: string;
  line: string;
  lineStrong: string;
  accent: string;
  accentInk: string;
  accentSoft: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  warn: string;
  warnSoft: string;
  overlay: string;
  header: string;
  tabbar: string;
  shadow: string;
}

export const light: Palette = {
  scheme: 'light',
  bg: '#F2F4F8',
  surface: '#FFFFFF',
  surfaceSoft: '#F6F8FB',
  surfaceSunken: '#EDF1F6',
  ink: '#0B1018',
  ink2: '#2B3543',
  muted: '#677182',
  faint: '#8D97A6',
  line: 'rgba(11,16,24,0.08)',
  lineStrong: 'rgba(11,16,24,0.14)',
  accent: '#7A6A58',
  accentInk: '#5F5142',
  accentSoft: 'rgba(128,112,96,0.10)',
  danger: '#CF2E24',
  dangerSoft: 'rgba(207,46,36,0.08)',
  success: '#0B7F68',
  successSoft: 'rgba(11,127,104,0.08)',
  warn: '#9A5B00',
  warnSoft: 'rgba(154,91,0,0.09)',
  overlay: 'rgba(5,8,12,0.48)',
  header: 'rgba(255,255,255,0.66)',
  tabbar: 'rgba(255,255,255,0.74)',
  shadow: 'rgba(9,14,22,0.16)',
};

export const dark: Palette = {
  scheme: 'dark',
  bg: '#080A0E',
  surface: '#10141B',
  surfaceSoft: '#0D1117',
  surfaceSunken: '#151A22',
  ink: '#F2F5F9',
  ink2: '#C6CFDB',
  muted: '#8B95A5',
  faint: '#6D7787',
  line: 'rgba(255,255,255,0.075)',
  lineStrong: 'rgba(255,255,255,0.15)',
  accent: '#F0D0B0',
  accentInk: '#F7E2CB',
  accentSoft: 'rgba(240,208,176,0.14)',
  danger: '#FF7B72',
  dangerSoft: 'rgba(255,123,114,0.11)',
  success: '#45CBAE',
  successSoft: 'rgba(69,203,174,0.10)',
  warn: '#E2AB63',
  warnSoft: 'rgba(226,171,99,0.11)',
  overlay: 'rgba(3,5,8,0.62)',
  header: 'rgba(14,18,25,0.64)',
  tabbar: 'rgba(16,20,27,0.78)',
  shadow: 'rgba(0,0,0,0.55)',
};

export type PaletteKey = 'castor' | 'cocodrilo' | 'perla' | 'bosque' | 'zapote' | 'lavanda' | 'oceano' | 'durazno';

type Overrides = Partial<Omit<Palette, 'scheme'>>;
type PaletteOption = { label: string; swatch: { light: string; dark: string }; light: Overrides; dark: Overrides };

export const PALETTES: Record<PaletteKey, PaletteOption> = {
  // Colores del 🦫 de Google (Noto): pelaje #B38A6D, sombra #694D42,
  // hocico #825B4E y dientes #FFECB3. La paleta de Castor: madera y crema.
  castor: {
    label: 'Castor', swatch: { light: '#B38A6D', dark: '#E8C4A8' },
    light: {
      accent: '#8A5E3C', accentInk: '#6E492D', accentSoft: 'rgba(179,138,109,0.16)',
      bg: '#F6F0E7', surface: '#FFFCF6', surfaceSoft: '#FAF4EB', surfaceSunken: '#EDE2D3',
      line: 'rgba(33,24,18,0.09)', lineStrong: 'rgba(33,24,18,0.16)',
      warn: '#B4551F', warnSoft: 'rgba(242,106,53,0.10)',
    },
    dark: {
      accent: '#E0B894', accentInk: '#F0D3B4', accentSoft: 'rgba(224,184,148,0.16)',
      bg: '#0D0A07', surface: '#17120D', surfaceSoft: '#120E0A', surfaceSunken: '#211A13',
      warn: '#F0A072', warnSoft: 'rgba(242,106,53,0.13)',
    },
  },
  // Colores del 🐊 de Google (Noto): verde oliva #70853C, oscuro #5A6415,
  // claro #97A927 y naranja de la boca #F26A35.
  cocodrilo: {
    label: 'Cocodrilo', swatch: { light: '#70853C', dark: '#B8CC7E' },
    light: {
      accent: '#70853C', accentInk: '#55661F', accentSoft: 'rgba(112,133,60,0.12)',
      bg: '#F1F4E9', surface: '#FDFEF9', surfaceSoft: '#F5F8EE', surfaceSunken: '#E6ECD9',
      warn: '#B4551F', warnSoft: 'rgba(242,106,53,0.10)',
    },
    dark: {
      accent: '#B8CC7E', accentInk: '#D6E5AC', accentSoft: 'rgba(184,204,126,0.15)',
      bg: '#0A0D07', surface: '#12160D', surfaceSoft: '#0E120A', surfaceSunken: '#1A2012',
      warn: '#F0A072', warnSoft: 'rgba(242,106,53,0.13)',
    },
  },
  perla: { label: 'Perla', swatch: { light: '#7A6A58', dark: '#F0D0B0' }, light: {}, dark: {} },
  bosque: {
    label: 'Bosque', swatch: { light: '#2F7D5A', dark: '#8FD8B4' },
    light: { accent: '#2F7D5A', accentInk: '#256349', accentSoft: 'rgba(47,125,90,0.10)', bg: '#EEF5F0', surface: '#FBFDFB', surfaceSoft: '#F3F8F4', surfaceSunken: '#E6F0E9' },
    dark: { accent: '#8FD8B4', accentInk: '#B5E8CD', accentSoft: 'rgba(143,216,180,0.14)', bg: '#080E0B', surface: '#101913', surfaceSoft: '#0D1510', surfaceSunken: '#16211A' },
  },
  zapote: {
    label: 'Zapote', swatch: { light: '#B8503F', dark: '#F2A48F' },
    light: { accent: '#B8503F', accentInk: '#964133', accentSoft: 'rgba(184,80,63,0.10)', bg: '#F7F0EE', surface: '#FFFCFB', surfaceSoft: '#FBF5F3', surfaceSunken: '#F2E7E3' },
    dark: { accent: '#F2A48F', accentInk: '#F7C4B6', accentSoft: 'rgba(242,164,143,0.14)', bg: '#0F0A09', surface: '#1B1311', surfaceSoft: '#150F0D', surfaceSunken: '#241A17' },
  },
  lavanda: {
    label: 'Lavanda', swatch: { light: '#7457B5', dark: '#C6B0F2' },
    light: { accent: '#7457B5', accentInk: '#5F4699', accentSoft: 'rgba(116,87,181,0.10)', bg: '#F3F1F9', surface: '#FDFCFF', surfaceSoft: '#F8F6FC', surfaceSunken: '#ECE7F5' },
    dark: { accent: '#C6B0F2', accentInk: '#DCCDF7', accentSoft: 'rgba(198,176,242,0.14)', bg: '#0B0910', surface: '#16121E', surfaceSoft: '#120E19', surfaceSunken: '#1E1828' },
  },
  oceano: {
    label: 'Océano', swatch: { light: '#1F7A8C', dark: '#8FD3E0' },
    light: { accent: '#1F7A8C', accentInk: '#17616F', accentSoft: 'rgba(31,122,140,0.10)', bg: '#EDF4F6', surface: '#FBFEFF', surfaceSoft: '#F3F9FA', surfaceSunken: '#E3EEF1' },
    dark: { accent: '#8FD3E0', accentInk: '#B7E6EE', accentSoft: 'rgba(143,211,224,0.14)', bg: '#081013', surface: '#0F1A1D', surfaceSoft: '#0C1517', surfaceSunken: '#152225' },
  },
  durazno: {
    label: 'Durazno', swatch: { light: '#C06A2E', dark: '#F3B98C' },
    light: { accent: '#C06A2E', accentInk: '#9E5624', accentSoft: 'rgba(192,106,46,0.10)', bg: '#F8F2EC', surface: '#FFFDFB', surfaceSoft: '#FCF7F2', surfaceSunken: '#F2E8DE' },
    dark: { accent: '#F3B98C', accentInk: '#F8D2B3', accentSoft: 'rgba(243,185,140,0.14)', bg: '#100C08', surface: '#1D1610', surfaceSoft: '#17110C', surfaceSunken: '#271D15' },
  },
};

export const PALETTE_OPTIONS = (Object.keys(PALETTES) as PaletteKey[]).map(key => ({ key, label: PALETTES[key].label, swatch: PALETTES[key].swatch }));

export function paletteFor(scheme: ColorScheme, key: PaletteKey): Palette {
  const base = scheme === 'dark' ? dark : light;
  const extra = PALETTES[key]?.[scheme];
  if (!extra) return base;
  return { ...base, ...extra, scheme };
}