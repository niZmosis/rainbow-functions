import * as vscode from 'vscode'

import type { BorderStyle } from './types'

/**
 * Default set of highlight colors in RGB format.
 * Users can override these via the `rainbowFunctions.colors` setting.
 */
export const DEFAULT_COLORS = [
  'rgb(255, 85, 85)', // red
  'rgb(255, 170, 0)', // orange
  'rgb(255, 255, 85)', // yellow
  'rgb(0, 255, 85)', // green
  'rgb(0, 170, 170)', // teal
  'rgb(85, 255, 255)', // cyan
  'rgb(85, 170, 255)', // blue
  'rgb(170, 85, 255)', // violet
  'rgb(255, 85, 170)', // pink
  'rgb(170, 170, 170)', // grey
] as const

/**
 * Default border styles applied in the order they should be rotated through.
 */
export const DEFAULT_BORDER_STYLES: BorderStyle[] = [
  'solid',
  'dotted',
  'dashed',
]

/**
 * Additional border styles that can be opted into via settings.
 */
export const ADDITIONAL_BORDER_STYLES: BorderStyle[] = ['none']

const VALID_BORDER_STYLES = new Set<BorderStyle>([
  ...DEFAULT_BORDER_STYLES,
  ...ADDITIONAL_BORDER_STYLES,
])

/**
 * Normalizes the user-specified color list, ensuring valid strings and at most 100 entries.
 * @param value Configuration value retrieved from VS Code.
 * @returns Sanitized color list; defaults are used if the supplied value is invalid/empty.
 */
/**
 * Extracts and normalizes user-specified color strings from VS Code
 * configuration arrays while preserving insertion order.
 * @param value Raw configuration payload that may or may not be an array.
 * @returns A list of normalized color strings (possibly empty).
 */
function collectColors(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }
  const sanitized: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') {
      continue
    }
    const normalized = item.trim()
    if (normalized.length === 0) {
      continue
    }
    if (sanitized.includes(normalized)) {
      continue
    }
    sanitized.push(normalized)
    if (sanitized.length >= 100) {
      break
    }
  }
  return sanitized
}

export function sanitizeColors(value: unknown): string[] {
  const sanitized = collectColors(value)
  return sanitized.length > 0 ? sanitized : [...DEFAULT_COLORS]
}

/**
 * Sanitizes a user-provided color list and allows empty results so callers
 * can detect when no valid entries were provided.
 * @param value Raw configuration payload that may or may not be an array.
 * @returns Normalized color list that may be empty.
 */
export function sanitizeColorsAllowEmpty(value: unknown): string[] {
  return collectColors(value)
}

/**
 * Normalizes the user-specified border styles, keeping only supported values
 * and preserving the order in which they were provided.
 * @param value Configuration value retrieved from VS Code.
 * @returns Sanitized border-style list; defaults are used if the supplied value is invalid/empty.
 */
export function sanitizeBorderStyles(value: unknown): BorderStyle[] {
  if (!Array.isArray(value)) {
    return [...DEFAULT_BORDER_STYLES]
  }
  const seen = new Set<BorderStyle>()
  const sanitized: BorderStyle[] = []
  for (const item of value) {
    if (typeof item !== 'string') {
      continue
    }
    const normalized = item.trim() as BorderStyle
    if (!VALID_BORDER_STYLES.has(normalized) || seen.has(normalized)) {
      continue
    }
    seen.add(normalized)
    sanitized.push(normalized)
  }
  return sanitized.length > 0 ? sanitized : [...DEFAULT_BORDER_STYLES]
}

/**
 * Shallow equality check for two arrays, used to detect configuration changes.
 * @param a First array to compare.
 * @param b Second array to compare.
 */
export function arraysEqual<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a.length !== b.length) {
    return false
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false
    }
  }
  return true
}

/**
 * Parses the contents of a color file, supporting JSON arrays or simple lists.
 * @param raw File contents provided by the user.
 * @returns Sanitized color list derived from the file contents.
 */
export function parseColorFileContent(raw: string): string[] {
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    return []
  }

  try {
    const parsed = JSON.parse(trimmed)
    return sanitizeColorsAllowEmpty(parsed)
  } catch {
    const candidates = splitColorList(trimmed)
    return sanitizeColorsAllowEmpty(candidates)
  }
}

/**
 * Splits mixed newline/comma separated palettes while keeping rgb(...) tokens
 * intact so commas inside parentheses are ignored.
 * @param value Raw delimited list of colors.
 * @returns Individual color strings without empty entries.
 */
function splitColorList(value: string): string[] {
  const tokens: string[] = []
  let buffer = ''
  let parenDepth = 0

  const flush = () => {
    const normalized = buffer.trim()
    if (normalized.length > 0) {
      tokens.push(normalized)
    }
    buffer = ''
  }

  for (let i = 0; i < value.length; i += 1) {
    const char = value[i]

    if (char === '(') {
      parenDepth += 1
      buffer += char
      continue
    }
    if (char === ')' && parenDepth > 0) {
      parenDepth -= 1
      buffer += char
      continue
    }

    const isSeparator =
      parenDepth === 0 &&
      (char === ',' || char === ';' || char === '\n' || char === '\r')

    if (isSeparator) {
      flush()
      continue
    }

    buffer += char
  }

  flush()
  return tokens
}

type RGB = readonly [number, number, number]

const KNOWN_COLOR_SWATCHES: Array<{
  id: string
  fallback: string
  rgb: RGB
  aliases?: readonly string[]
}> = [
  { id: 'red', fallback: 'Red', rgb: [255, 85, 85], aliases: ['red', 'rojo'] },
  {
    id: 'orange',
    fallback: 'Orange',
    rgb: [255, 170, 0],
    aliases: ['orange', 'naranja'],
  },
  {
    id: 'yellow',
    fallback: 'Yellow',
    rgb: [255, 255, 85],
    aliases: ['yellow', 'amarillo'],
  },
  {
    id: 'green',
    fallback: 'Green',
    rgb: [0, 255, 85],
    aliases: ['green', 'lime', 'verde'],
  },
  {
    id: 'teal',
    fallback: 'Teal',
    rgb: [0, 170, 170],
    aliases: ['teal', 'aqua', 'turquesa'],
  },
  {
    id: 'cyan',
    fallback: 'Cyan',
    rgb: [85, 255, 255],
    aliases: ['cyan', 'cian'],
  },
  {
    id: 'blue',
    fallback: 'Blue',
    rgb: [85, 170, 255],
    aliases: ['blue', 'azul'],
  },
  {
    id: 'violet',
    fallback: 'Violet',
    rgb: [170, 85, 255],
    aliases: ['violet', 'purple', 'morado'],
  },
  {
    id: 'pink',
    fallback: 'Pink',
    rgb: [255, 85, 170],
    aliases: ['pink', 'magenta', 'rosa'],
  },
  {
    id: 'grey',
    fallback: 'Grey',
    rgb: [170, 170, 170],
    aliases: ['grey', 'gray', 'gris'],
  },
  {
    id: 'white',
    fallback: 'White',
    rgb: [255, 255, 255],
    aliases: ['white', 'blanco'],
  },
  {
    id: 'black',
    fallback: 'Black',
    rgb: [0, 0, 0],
    aliases: ['black', 'negro'],
  },
  {
    id: 'brown',
    fallback: 'Brown',
    rgb: [165, 42, 42],
    aliases: ['brown', 'marron'],
  },
  {
    id: 'gold',
    fallback: 'Gold',
    rgb: [255, 215, 0],
    aliases: ['gold', 'dorado'],
  },
  {
    id: 'navy',
    fallback: 'Navy',
    rgb: [0, 0, 128],
    aliases: ['navy', 'azul marino'],
  },
  {
    id: 'turquoise',
    fallback: 'Turquoise',
    rgb: [64, 224, 208],
    aliases: ['turquoise', 'turquesa'],
  },
] as const

const COLOR_ALIAS_LOOKUP = new Map<string, RGB>()
KNOWN_COLOR_SWATCHES.forEach((swatch) => {
  COLOR_ALIAS_LOOKUP.set(swatch.fallback.toLowerCase(), swatch.rgb)
  swatch.aliases?.forEach((alias) => {
    COLOR_ALIAS_LOOKUP.set(alias.toLowerCase(), swatch.rgb)
  })
})

/**
 * Converts a CSS hex string into RGB tuple form.
 * @param hex CSS hex literal in #rgb or #rrggbb form.
 * @returns Parsed RGB tuple or undefined if parsing failed.
 */
function parseHexColor(hex: string): RGB | undefined {
  const normalized = hex.replace('#', '').trim()
  if (/^[0-9a-f]{6}$/i.test(normalized)) {
    const r = parseInt(normalized.slice(0, 2), 16)
    const g = parseInt(normalized.slice(2, 4), 16)
    const b = parseInt(normalized.slice(4, 6), 16)
    return [r, g, b]
  }
  if (/^[0-9a-f]{3}$/i.test(normalized)) {
    const r = parseInt(normalized[0] + normalized[0], 16)
    const g = parseInt(normalized[1] + normalized[1], 16)
    const b = parseInt(normalized[2] + normalized[2], 16)
    return [r, g, b]
  }
  return undefined
}

/**
 * Parses `rgb()` / `rgba()` strings into RGB tuples, ignoring alpha channels.
 * @param fn CSS rgb/rgba function text.
 * @returns Parsed RGB tuple or undefined when invalid.
 */
function parseRgbFunction(fn: string): RGB | undefined {
  const match = fn
    .replace(/\s+/g, '')
    .match(/^rgba?\((\d{1,3}),(\d{1,3}),(\d{1,3})(?:,[\d.]+)?\)$/i)
  if (!match) {
    return undefined
  }
  const r = Number.parseInt(match[1], 10)
  const g = Number.parseInt(match[2], 10)
  const b = Number.parseInt(match[3], 10)
  if (
    [r, g, b].some(
      (channel) => Number.isNaN(channel) || channel < 0 || channel > 255,
    )
  ) {
    return undefined
  }
  return [r, g, b]
}

/**
 * Attempts to convert a CSS color string into an RGB tuple using the built-in
 * alias map, #hex, or rgb()/rgba() syntax.
 * @param value Arbitrary CSS color string.
 * @returns RGB tuple when recognized; otherwise undefined.
 */
function parseCssColor(value: string): RGB | undefined {
  const trimmed = value.trim().toLowerCase()
  if (trimmed.length === 0) {
    return undefined
  }
  const aliasRgb = COLOR_ALIAS_LOOKUP.get(trimmed)
  if (aliasRgb) {
    return aliasRgb
  }
  if (trimmed.startsWith('#')) {
    return parseHexColor(trimmed)
  }
  if (trimmed.startsWith('rgb')) {
    return parseRgbFunction(trimmed)
  }
  return undefined
}

/**
 * Computes the squared Euclidean distance between two RGB tuples.
 * @param a First color.
 * @param b Second color.
 * @returns Squared distance; lower values mean colors are more similar.
 */
function calculateDistance(a: RGB, b: RGB): number {
  const dr = a[0] - b[0]
  const dg = a[1] - b[1]
  const db = a[2] - b[2]
  return dr * dr + dg * dg + db * db
}

const APPROXIMATION_THRESHOLD = 5000

/**
 * Provides a human-friendly description for a CSS color by matching it to the
 * nearest known swatch.
 * @param value CSS color string the user provided.
 * @returns Friendly color label or undefined when the input cannot be parsed.
 */
export function describeColor(value: string): string | undefined {
  const rgb = parseCssColor(value)
  if (!rgb) {
    return undefined
  }

  let bestMatch = KNOWN_COLOR_SWATCHES[0]
  let bestDistance = Number.POSITIVE_INFINITY

  for (const swatch of KNOWN_COLOR_SWATCHES) {
    const distance = calculateDistance(rgb, swatch.rgb)
    if (distance < bestDistance) {
      bestDistance = distance
      bestMatch = swatch
    }
    if (distance === 0) {
      break
    }
  }

  const localizedName = vscode.l10n.t(bestMatch.fallback)

  if (bestDistance === 0) {
    return localizedName
  }

  if (bestDistance <= APPROXIMATION_THRESHOLD) {
    return vscode.l10n.t('Closest to {0}', localizedName)
  }

  return vscode.l10n.t('Nearest to {0}', localizedName)
}
