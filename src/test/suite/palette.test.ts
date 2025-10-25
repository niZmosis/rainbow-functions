import * as assert from 'assert'

import {
  DEFAULT_BORDER_STYLES,
  DEFAULT_COLORS,
  arraysEqual,
  describeColor,
  parseColorFileContent,
  sanitizeBorderStyles,
  sanitizeColors,
} from '../../palette'

suite('Palette helpers', () => {
  suite('sanitizeColors', () => {
    test('returns defaults when value is not an array', () => {
      assert.deepStrictEqual(
        sanitizeColors(undefined),
        Array.from(DEFAULT_COLORS),
      )
      assert.deepStrictEqual(
        sanitizeColors('not an array'),
        Array.from(DEFAULT_COLORS),
      )
    })

    test('filters invalid entries and trims whitespace', () => {
      const sanitized = sanitizeColors([
        ' rgb(1,2,3) ',
        '',
        42,
        'rgb(4,5,6)',
        'rgb(1,2,3)',
      ])
      assert.deepStrictEqual(sanitized, ['rgb(1,2,3)', 'rgb(4,5,6)'])
    })

    test('caps results at 100 unique colors', () => {
      const colors = Array.from(
        { length: 101 },
        (_, i) => `#${i.toString(16).padStart(2, '0')}`,
      )
      const sanitized = sanitizeColors(colors)
      assert.strictEqual(sanitized.length, 100)
      assert.strictEqual(sanitized[0], '#00')
      assert.strictEqual(sanitized[99], '#63')
    })

    test('falls back to defaults if array becomes empty after sanitizing', () => {
      assert.deepStrictEqual(
        sanitizeColors(['   ', 123]),
        Array.from(DEFAULT_COLORS),
      )
    })
  })

  suite('sanitizeBorderStyles', () => {
    test('returns defaults when value is not an array', () => {
      assert.deepStrictEqual(
        sanitizeBorderStyles(undefined),
        Array.from(DEFAULT_BORDER_STYLES),
      )
    })

    test('filters unsupported styles and removes duplicates', () => {
      const sanitized = sanitizeBorderStyles([
        'solid',
        ' dotted ',
        'invalid',
        'solid',
        'none',
      ])
      assert.deepStrictEqual(sanitized, ['solid', 'dotted', 'none'])
    })

    test('falls back to defaults when all entries are invalid', () => {
      assert.deepStrictEqual(
        sanitizeBorderStyles(['invalid', 'also-wrong']),
        Array.from(DEFAULT_BORDER_STYLES),
      )
    })
  })

  suite('arraysEqual', () => {
    test('returns true for arrays with identical contents', () => {
      assert.strictEqual(arraysEqual(['a', 'b'], ['a', 'b']), true)
    })

    test('returns false when lengths differ', () => {
      assert.strictEqual(arraysEqual([1, 2, 3], [1, 2]), false)
    })

    test('returns false when elements differ', () => {
      assert.strictEqual(arraysEqual(['a', 'b'], ['a', 'c']), false)
    })
  })

  suite('parseColorFileContent', () => {
    test('parses JSON arrays', () => {
      const colors = parseColorFileContent('["#fff", "rgb(1,2,3)"]')
      assert.deepStrictEqual(colors, ['#fff', 'rgb(1,2,3)'])
    })

    test('parses newline and comma separated lists', () => {
      const colors = parseColorFileContent('rgb(1,2,3)\n#fff,#000')
      assert.deepStrictEqual(colors, ['rgb(1,2,3)', '#fff', '#000'])
    })

    test('returns empty list when file is blank', () => {
      const colors = parseColorFileContent('   \n')
      assert.deepStrictEqual(colors, [])
    })
  })

  suite('describeColor', () => {
    test('returns exact names for default palette entries', () => {
      assert.strictEqual(describeColor('rgb(255, 85, 85)'), 'Red')
      assert.strictEqual(describeColor('rgb(170, 170, 170)'), 'Grey')
    })

    test('understands hex values and approximates', () => {
      assert.strictEqual(describeColor('#ffb000'), 'Closest to Orange')
    })

    test('returns undefined for invalid colors', () => {
      assert.strictEqual(describeColor('not-a-color'), undefined)
    })
  })
})
