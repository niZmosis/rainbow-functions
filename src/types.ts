/**
 * Supported border styles that can be applied to the highlight decoration.
 */
export type BorderStyle = 'solid' | 'dashed' | 'dotted' | 'none'

/**
 * Configuration for how a function/class should be decorated in the editor.
 */
export type FunctionDecoration = {
  color: string
  borderStyle: BorderStyle
}

/**
 * Captures a single visible occurrence of a function or class in an editor.
 */
export type Position = {
  fileName: string
  line: number
  name: string
  type: 'call' | 'definition'
  editorId: number
  isVisible: boolean
}

/**
 * Represents a visible function or class definition.
 */
export type Definition = {
  name: string
  type: 'function' | 'class'
  fileName: string
  line: number
  editorId: number
  isVisible: boolean
}
