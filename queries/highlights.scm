; Tree-sitter highlight queries for Glyph
; Spec: docs/superpowers/specs/2026-03-28-tree-sitter-glyph-design.md

; ──────────────────────────────────────
; Keywords — SML 1997 core
; ──────────────────────────────────────

[
  "val" "fun" "fn" "let" "in" "end" "local" "if" "then" "else"
  "case" "of" "type" "datatype" "withtype" "abstype" "exception"
  "raise" "while" "do" "and" "as"
  "rec" "op" "open" "infix" "infixr" "nonfix" "with"
] @keyword

; ──────────────────────────────────────
; Keywords — SML 1997 modules
; ──────────────────────────────────────

[
  "structure" "struct" "signature" "sig" "functor" "include"
  "sharing" "where" "eqtype"
] @keyword

; ──────────────────────────────────────
; Keywords — Modern syntax (PRD-Syntax-Modern)
; ──────────────────────────────────────

[
  "interface" "module" "begin"
  "import" "export"
] @keyword

; ──────────────────────────────────────
; Keywords — Glyph extensions
; ──────────────────────────────────────

[
  "effect" "perform" "resume" "handle" "when" "unless"
  "ctl" "return"
] @keyword

; ──────────────────────────────────────
; Booleans
; ──────────────────────────────────────

((identifier) @boolean
  (#match? @boolean "^(true|false)$"))

; ──────────────────────────────────────
; Built-in constructors
; ──────────────────────────────────────

((identifier) @constructor
  (#match? @constructor "^(nil|NONE|SOME|LESS|EQUAL|GREATER|Ok|Err)$"))

; ──────────────────────────────────────
; Collection constructors
; ──────────────────────────────────────

((identifier) @type.builtin
  (#match? @type.builtin "^(Array|Map|Set|Tuple)$"))

; ──────────────────────────────────────
; Effect names in type annotations
; ──────────────────────────────────────

(effect_name) @type.builtin

; ──────────────────────────────────────
; Function definitions
; ──────────────────────────────────────

(fun_clause
  name: (identifier) @function)

; ──────────────────────────────────────
; Constructor definitions
; ──────────────────────────────────────

(conbind
  name: (identifier) @constructor)

; ──────────────────────────────────────
; Import / Export targets
; ──────────────────────────────────────

(import_decl (identifier) @module)
(export_decl (identifier) @module)

; ──────────────────────────────────────
; Module / Interface names (modern syntax)
; ──────────────────────────────────────

(module_decl
  name: (identifier) @module)
(interface_decl
  name: (identifier) @module)

; ──────────────────────────────────────
; Type variables
; ──────────────────────────────────────

(tyvar) @type

; ──────────────────────────────────────
; Type names in type constructors
; ──────────────────────────────────────

(tycon
  name: (longid) @type)

(tycon
  (longid
    (identifier) @type))

; ──────────────────────────────────────
; Literals
; ──────────────────────────────────────

(integer_literal) @number
(word_literal) @number
(real_literal) @number.float

(string_literal) @string
(multiline_string) @string
(raw_string) @string
(interpolated_string) @string
(interpolated_string_content) @string
(char_literal) @string.special

(escape_sequence) @string.escape

; ──────────────────────────────────────
; Comments
; ──────────────────────────────────────

(comment) @comment
(doc_comment) @comment.documentation

; ──────────────────────────────────────
; Operators
; ──────────────────────────────────────

(infix_exp
  operator: (operator) @operator)

[
  "=>" "->" ":>" "="
] @operator

; ──────────────────────────────────────
; Punctuation
; ──────────────────────────────────────

["(" ")" "[" "]" "{" "}"] @punctuation.bracket
["," ";" ":"] @punctuation.delimiter
["|"] @punctuation.delimiter

; ──────────────────────────────────────
; Module names in qualified paths
; ──────────────────────────────────────

(longid
  module: (identifier) @module)

; ──────────────────────────────────────
; Annotations
; ──────────────────────────────────────

(annotation "@" @attribute)
(annotation_body
  name: (identifier) @attribute)

; ──────────────────────────────────────
; Record field names
; ──────────────────────────────────────

(field_bind
  label: (identifier) @property)
(field_pattern
  label: (identifier) @property)

; ──────────────────────────────────────
; Named arguments
; ──────────────────────────────────────

(named_arg_exp
  label: (identifier) @label)

; ──────────────────────────────────────
; Signature/structure/functor names
; ──────────────────────────────────────

(structure_decl
  name: (identifier) @module)
(signature_decl
  name: (identifier) @module)
(functorbind
  name: (identifier) @module)
