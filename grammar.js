/// <reference types="tree-sitter-cli/dsl" />
// Tree-sitter grammar for the Glyph programming language
// Spec: docs/superpowers/specs/2026-03-28-tree-sitter-glyph-design.md
//
// DESIGN NOTE: Follows the pattern used by stonebuddha/tree-sitter-sml and
// MatthewFluet/tree-sitter-sml — patterns and expressions are completely
// separate rule hierarchies, application is repeat1(atom), and infix
// operators have a fixed precedence table.

const PREC = {
  // Expression precedence (higher = tighter)
  FN:      1,
  CASE:    2,
  HANDLE:  3,
  IF:      4,
  ORELSE:  5,
  ANDALSO: 6,
  ASSIGN:  7,
  COMPARE: 8,
  CONS:    9,
  ADD:     10,
  MULT:    11,
  PIPE:    12,
  TYPED:   13,
  APP:     14,
  SAFE_NAV: 15,
  NEGATE:  16,
  // Pattern precedence
  PAT_OR:  1,
  PAT_AS:  2,
  PAT_TYPED: 3,
  PAT_CONS: 4,
  PAT_APP: 5,
};

function commaSep1(rule) {
  return seq(rule, repeat(seq(',', rule)));
}

function commaSep(rule) {
  return optional(commaSep1(rule));
}

function pipeSep1(rule) {
  return seq(optional('|'), rule, repeat(seq('|', rule)));
}

module.exports = grammar({
  name: 'glyph',

  extras: $ => [
    /\s/,
    $.comment,
    $.doc_comment,
  ],

  externals: $ => [
    $.comment,
    $.doc_comment,
    $.multiline_string,
    $._interpolated_string_start,
    $.interpolated_string_content,
    $._interpolated_string_end,
    $._interpolation_start,
    $._interpolation_end,
  ],

  word: $ => $.identifier,

  inline: $ => [
    $._literal,
  ],

  conflicts: $ => [
  ],

  rules: {
    source_file: $ => repeat(seq($._topdec, optional(';'))),

    // ──────────────────────────────────────────────
    // Top-level declarations
    // ──────────────────────────────────────────────

    _topdec: $ => $._dec,

    // Core declarations (includes module declarations for nesting)
    _dec: $ => choice(
      $.val_decl,
      $.fun_decl,
      $.type_decl,
      $.datatype_decl,
      $.datatype_repl,
      $.abstype_decl,
      $.exception_decl,
      $.local_decl,
      $.open_decl,
      $.fixity_decl,
      $.effect_decl,
      $.annotated_decl,
      $.structure_decl,
      $.signature_decl,
      $.functor_decl,
      $.import_decl,
      $.export_decl,
      // Modern syntax aliases
      $.module_decl,
      $.interface_decl,
    ),

    annotated_decl: $ => seq($.annotation, $._dec),

    // ──────────────────────────────────────────────
    // Import / Export
    // ──────────────────────────────────────────────

    import_decl: $ => seq('import', $.identifier),

    export_decl: $ => seq('export', $.identifier),

    // ──────────────────────────────────────────────
    // Modern syntax: module / interface / begin
    // ──────────────────────────────────────────────

    // `module Foo = begin ... end` is sugar for `structure Foo = struct ... end`
    module_decl: $ => seq(
      'module', field('name', $.identifier),
      optional(choice(seq(':', $._sigexp), seq(':>', $._sigexp))),
      '=', $._strexp,
    ),

    // `interface Foo = sig ... end` is sugar for `signature Foo = sig ... end`
    interface_decl: $ => seq(
      'interface', field('name', $.identifier), '=', $._sigexp,
    ),

    val_decl: $ => seq(
      'val', optional($.tyvar_seq), optional('rec'),
      $.valbind, repeat(seq('and', $.valbind)),
    ),

    valbind: $ => seq($._pat, '=', $._exp),

    fun_decl: $ => seq(
      'fun', optional($.tyvar_seq),
      $.funbind, repeat(seq('and', $.funbind)),
    ),

    funbind: $ => prec.right(pipeSep1($.fun_clause)),

    fun_clause: $ => choice(
      // Standard form: fun name pat+ [: ty] = exp
      seq(
        field('name', $.identifier),
        repeat1($._atpat),
        optional(seq(':', optional($.effect_annotation), $._ty)),
        '=',
        $._exp,
      ),
      // Infix form: fun pat <symbolic_vid> pat [: ty] = exp
      // DESIGN NOTE: Only symbolic identifiers in infix position — tree-sitter
      // cannot track `infix` declarations, so alphanumeric infix names (e.g.
      // `fun a plus b`) are structurally ambiguous with the standard form.
      // Use `fun op plus (a, b) = ...` for alphanumeric infix.
      seq(
        $._atpat,
        field('name', $.symbolic_identifier),
        $._atpat,
        optional(seq(':', optional($.effect_annotation), $._ty)),
        '=',
        $._exp,
      ),
    ),

    type_decl: $ => seq(
      'type', $.typbind, repeat(seq('and', $.typbind)),
    ),

    typbind: $ => seq(optional($.tyvar_seq), $.identifier, '=', $._ty),

    datatype_decl: $ => seq(
      'datatype', $.datbind,
      repeat(seq('and', $.datbind)),
      optional(seq('withtype', $.typbind, repeat(seq('and', $.typbind)))),
    ),

    datbind: $ => seq(
      optional($.tyvar_seq), $.identifier, '=',
      $.conbind, repeat(seq('|', $.conbind)),
    ),

    datatype_repl: $ => seq(
      'datatype', $.identifier, '=', 'datatype', $.longid,
    ),

    conbind: $ => seq(
      field('name', $.identifier),
      optional(seq('of', $._ty)),
    ),

    abstype_decl: $ => seq(
      'abstype', optional($.tyvar_seq), $.identifier, '=',
      $.conbind, repeat(seq('|', $.conbind)),
      optional(seq('withtype', $.typbind, repeat(seq('and', $.typbind)))),
      'with', repeat1($._dec), 'end',
    ),

    exception_decl: $ => choice(
      seq('exception', $.exbind, repeat(seq('and', $.exbind))),
      seq('exception', $.identifier, '=', $.longid),
    ),

    exbind: $ => seq($.identifier, optional(seq('of', $._ty))),

    local_decl: $ => seq(
      'local', repeat1($._dec), 'in', repeat($._dec), 'end',
    ),

    open_decl: $ => seq('open', repeat1($.longid)),

    fixity_decl: $ => seq(
      choice('infix', 'infixr', 'nonfix'),
      optional($.integer_literal),
      repeat1(choice($.identifier, $.symbolic_identifier)),
    ),

    effect_decl: $ => seq(
      'effect', $.identifier, '=', 'sig',
      repeat($.op_decl),
      'end',
    ),

    op_decl: $ => seq(
      choice('fun', 'ctl'), $.identifier, ':', $._ty,
    ),

    // ──────────────────────────────────────────────
    // Expressions
    // ──────────────────────────────────────────────

    _exp: $ => choice(
      $.infix_exp,
      $.typed_exp,
      $.handle_exp,
      $.raise_exp,
      $.perform_exp,
      $.resume_exp,
      $.if_exp,
      $.while_exp,
      $.case_exp,
      $.fn_exp,
      $.app_exp,
      $._atexp,
    ),

    // Application: f x y z  →  flat list of atoms
    app_exp: $ => prec(PREC.APP, seq($._atexp, repeat1($._atexp))),

    // Infix: all binary operators with fixed precedence
    infix_exp: $ => choice(
      prec.right(PREC.ORELSE, seq($._exp, field('operator', alias('orelse', $.operator)), $._exp)),
      prec.right(PREC.ANDALSO, seq($._exp, field('operator', alias('andalso', $.operator)), $._exp)),
      // SML 1997: exp handle match (exception handling as infix)
      prec.right(PREC.HANDLE, seq($._exp, 'handle', $.match)),
      prec.left(PREC.ASSIGN, seq($._exp, field('operator', alias(':=', $.operator)), $._exp)),
      // Comparison — includes modern aliases == and !=
      prec.left(PREC.COMPARE, seq($._exp, field('operator', alias(choice('=', '<>', '<', '>', '<=', '>=', '==', '!='), $.operator)), $._exp)),
      prec.right(PREC.CONS, seq($._exp, field('operator', alias(choice('::', '@'), $.operator)), $._exp)),
      prec.left(PREC.ADD, seq($._exp, field('operator', alias(choice('+', '-', '^'), $.operator)), $._exp)),
      prec.left(PREC.MULT, seq($._exp, field('operator', alias(choice('*', '/', 'div', 'mod'), $.operator)), $._exp)),
      // Pipe forward |> and reverse pipe <|
      prec.left(PREC.PIPE, seq($._exp, field('operator', alias(choice('|>', '<|'), $.operator)), $._exp)),
      // Postfix error propagation
      prec.left(PREC.APP, seq($._exp, field('operator', alias('?', $.operator)))),
      // Safe navigation
      prec.left(PREC.SAFE_NAV, seq($._exp, token(prec(3, '?.')), $.identifier)),
      // Postfix guards
      prec.left(2, seq($._exp, 'when', $._exp)),
      prec.left(2, seq($._exp, 'unless', $._exp)),
      // Range operators
      prec.left(PREC.ADD, seq($._exp, field('operator', alias(choice('..', '..='), $.operator)), $._exp)),
    ),

    typed_exp: $ => prec(PREC.TYPED, seq($._exp, ':', $._ty)),

    // Glyph-style: handle [<Effect>] exp with handler_arms
    // SML 1997-style `exp handle match` is handled via infix_exp to avoid GLR conflicts
    handle_exp: $ => prec(PREC.HANDLE, seq(
      'handle', optional($.effect_annotation), $._exp, 'with', $.handler_match,
    )),

    handler_match: $ => prec.right(pipeSep1($.handler_arm)),

    handler_arm: $ => choice(
      seq(choice('fun', 'ctl', 'perform'), $.identifier, repeat($._atpat), '=>', $._exp),
      seq('return', $._pat, '=>', $._exp),
    ),

    raise_exp: $ => prec.right(PREC.FN, seq('raise', $._exp)),
    perform_exp: $ => prec.right(PREC.FN, seq('perform', $._exp)),
    resume_exp: $ => prec.right(PREC.FN, seq('resume', $._exp)),

    if_exp: $ => prec.right(PREC.IF, seq(
      'if', $._exp, 'then', $._exp, optional(seq('else', $._exp)),
    )),

    while_exp: $ => prec(PREC.IF, seq('while', $._exp, 'do', $._exp)),

    case_exp: $ => prec(PREC.CASE, seq('case', $._exp, 'of', $.match)),

    fn_exp: $ => prec(PREC.FN, seq('fn', $.match)),

    // Atomic expressions
    _atexp: $ => choice(
      $._literal,
      $.vid_exp,
      $.deref_exp,
      $.op_exp,
      $.record_selector,
      $.unit_exp,
      $.paren_exp,
      $.tuple_exp,
      $.list_exp,
      $.record_exp,
      $.let_exp,
      $.sequence_exp,
      $.hole_exp,
      $.collection_exp,
      $.named_arg_exp,
    ),

    vid_exp: $ => $.longid,

    deref_exp: $ => prec(PREC.NEGATE, seq('!', $._atexp)),

    op_exp: $ => seq('op', choice($.identifier, $.symbolic_identifier)),

    record_selector: $ => seq('#', choice($.identifier, $.integer_literal)),

    unit_exp: $ => seq('(', ')'),

    paren_exp: $ => seq('(', $._exp, ')'),

    tuple_exp: $ => seq('(', $._exp, ',', commaSep1($._exp), ')'),

    list_exp: $ => seq('[', commaSep($._exp), ']'),

    record_exp: $ => seq('{', commaSep($.field_bind), '}'),

    let_exp: $ => seq(
      'let', repeat1($._dec), 'in',
      $._exp, repeat(seq(';', $._exp)),
      'end',
    ),

    sequence_exp: $ => seq('(', $._exp, ';', $._exp, repeat(seq(';', $._exp)), ')'),

    hole_exp: $ => choice(
      token(prec(2, '?')),
      seq(token(prec(2, '?')), token.immediate(/[a-zA-Z_][a-zA-Z0-9_']*/)),
    ),

    // DESIGN NOTE: Set{...} and Map{...} parse as app_exp(identifier, record_exp)
    // since { is ambiguous with record syntax. Highlighting handles these via
    // #match? on identifier names. Only Array[...] needs a dedicated rule since
    // [] is unambiguous.
    collection_exp: $ => choice(
      seq(field('name', $.identifier), '[', commaSep($._exp), ']'),
      seq(field('name', $.identifier), '[', $._exp, ';', $._exp, ']'),
    ),

    map_entry: $ => seq($._exp, '=>', $._exp),

    named_arg_exp: $ => seq('~', field('label', $.identifier), ':', $._exp),

    field_bind: $ => choice(
      seq(field('label', $.identifier), '=', $._exp),
      seq(field('label', $.identifier), ':', $._exp),
      field('label', $.identifier),
    ),

    interpolated_string: $ => seq(
      $._interpolated_string_start,
      repeat(choice(
        $.interpolated_string_content,
        $.interpolation,
      )),
      $._interpolated_string_end,
    ),

    interpolation: $ => seq(
      $._interpolation_start,
      $._exp,
      $._interpolation_end,
    ),

    // ──────────────────────────────────────────────
    // Patterns
    // ──────────────────────────────────────────────

    _pat: $ => choice(
      $.app_pat,
      $.infix_pat,
      $.typed_pat,
      $.layered_pat,
      $.or_pat,
      $._atpat,
    ),

    // Application pattern: SOME x, Cons(h, t)
    app_pat: $ => prec(PREC.PAT_APP, seq($._atpat, repeat1($._atpat))),

    infix_pat: $ => prec.right(PREC.PAT_CONS, seq($._pat, '::', $._pat)),

    typed_pat: $ => prec(PREC.PAT_TYPED, seq($._pat, ':', $._ty)),

    layered_pat: $ => prec.right(PREC.PAT_AS, seq($.identifier, 'as', $._pat)),

    or_pat: $ => prec(PREC.PAT_OR, seq('(', $._pat, repeat1(seq('|', $._pat)), ')')),

    _atpat: $ => choice(
      $.wildcard_pat,
      $.integer_literal,
      $.word_literal,
      $.string_literal,
      $.char_literal,
      $.vid_pat,
      $.op_pat,
      $.unit_pat,
      $.paren_pat,
      $.tuple_pat,
      $.list_pat,
      $.record_pat,
      $.hole_pat,
    ),

    wildcard_pat: $ => '_',

    vid_pat: $ => $.longid,

    op_pat: $ => seq('op', choice($.identifier, $.symbolic_identifier)),

    unit_pat: $ => seq('(', ')'),

    paren_pat: $ => seq('(', $._pat, ')'),

    tuple_pat: $ => seq('(', $._pat, ',', commaSep1($._pat), ')'),

    list_pat: $ => seq('[', commaSep($._pat), ']'),

    record_pat: $ => seq(
      '{',
      commaSep($.field_pattern),
      optional(seq(',', '...')),
      '}',
    ),

    field_pattern: $ => choice(
      seq(field('label', choice($.identifier, $.integer_literal)), '=', $._pat),
      seq(field('label', $.identifier), ':', $._ty),
      seq(field('label', $.identifier), 'as', $._pat),
      field('label', $.identifier),
    ),

    hole_pat: $ => choice(
      token(prec(2, '?')),
      seq(token(prec(2, '?')), token.immediate(/[a-zA-Z_][a-zA-Z0-9_']*/)),
    ),

    // DESIGN NOTE: prec.right so match greedily consumes all | arms
    // before the outer funbind can claim them. This is the same approach
    // used by stonebuddha/tree-sitter-sml and MatthewFluet/tree-sitter-sml.
    match: $ => prec.right(pipeSep1($.match_arm)),

    match_arm: $ => seq(
      $._pat, optional(seq('when', $._exp)), '=>', $._exp,
    ),

    // ──────────────────────────────────────────────
    // Types
    // ──────────────────────────────────────────────

    _ty: $ => choice(
      $.tyvar,
      $.tycon,
      $.tuple_ty,
      $.fun_ty,
      $.record_ty,
      $.paren_ty,
      $.wildcard_ty,
    ),

    tyvar: $ => token(seq(
      choice("'", "''"),
      /[a-zA-Z_][a-zA-Z0-9_']*/,
    )),

    // Type constructor — covers both bare names and postfix application
    // `int` → tycon(longid)
    // `int list` → tycon(tycon(longid=int), longid=list)
    // `'a option` → tycon(tyvar, longid=option)
    tycon: $ => choice(
      $.longid,                                            // bare: int, Foo.t
      prec.left(PREC.APP, seq($._ty, field('name', $.longid))),  // postfix: ty name
    ),

    tuple_ty: $ => prec.left(3, seq($._ty, '*', $._ty)),

    fun_ty: $ => prec.right(2, seq(
      $._ty, '->', optional($.effect_annotation), $._ty,
    )),

    record_ty: $ => seq('{', commaSep($.ty_field), '}'),

    ty_field: $ => seq($.identifier, ':', $._ty),

    paren_ty: $ => seq('(', commaSep1($._ty), ')'),

    wildcard_ty: $ => '_',

    effect_annotation: $ => seq('<', optional($.effect_row), '>'),

    effect_row: $ => choice(
      // Ground effects only: <IO, Exn>
      seq(commaSep1($.effect_name), optional(seq('|', $.tyvar))),
      // Row variable only: <'e>
      $.tyvar,
    ),

    // Effect names matching the lexer's actual keyword set
    effect_name: $ => choice(
      'IO', 'Exn', 'Pure',
      'Async', 'Spawn', 'Channel', 'Race',
      'Atomic', 'Actor',
      $.identifier,
    ),

    tyvar_seq: $ => choice(
      $.tyvar,
      seq('(', commaSep1($.tyvar), ')'),
    ),

    // ──────────────────────────────────────────────
    // Modules
    // ──────────────────────────────────────────────

    structure_decl: $ => seq(
      'structure', field('name', $.identifier),
      optional(choice(seq(':', $._sigexp), seq(':>', $._sigexp))),
      '=', $._strexp,
    ),

    signature_decl: $ => seq(
      'signature', field('name', $.identifier), '=', $._sigexp,
    ),

    functor_decl: $ => seq(
      'functor', $.functorbind,
      repeat(seq('and', $.functorbind)),
    ),

    functorbind: $ => seq(
      field('name', $.identifier),
      '(', $.identifier, ':', $._sigexp, ')',
      optional(choice(seq(':', $._sigexp), seq(':>', $._sigexp))),
      '=', $._strexp,
    ),

    _strexp: $ => choice(
      $.struct_strexp,
      $.begin_strexp,
      $.longid,
      $.ascription_strexp,
      $.opaque_ascription_strexp,
      $.functor_app_strexp,
      $.let_strexp,
    ),

    struct_strexp: $ => seq('struct', repeat(seq($._dec, optional(';'))), 'end'),

    // `begin ... end` is modern sugar for `struct ... end`
    begin_strexp: $ => seq('begin', repeat(seq($._dec, optional(';'))), 'end'),

    ascription_strexp: $ => prec.left(seq($._strexp, ':', $._sigexp)),

    opaque_ascription_strexp: $ => prec.left(seq($._strexp, ':>', $._sigexp)),

    functor_app_strexp: $ => seq($.identifier, '(', $._strexp, ')'),

    let_strexp: $ => seq('let', repeat1($._dec), 'in', $._strexp, 'end'),

    _sigexp: $ => choice(
      $.sig_sigexp,
      $.identifier,
      $.where_type_sigexp,
    ),

    sig_sigexp: $ => seq('sig', repeat($.spec), 'end'),

    where_type_sigexp: $ => prec.left(seq(
      $._sigexp, 'where', 'type',
      optional($.tyvar_seq), $.longid, '=', $._ty,
    )),

    spec: $ => choice(
      $.val_spec,
      $.type_spec,
      $.eqtype_spec,
      $.datatype_spec,
      $.datatype_repl_spec,
      $.exception_spec,
      $.structure_spec,
      $.include_spec,
      $.sharing_spec,
    ),

    val_spec: $ => seq('val', $.identifier, ':', $._ty),

    type_spec: $ => seq(
      'type', optional($.tyvar_seq), $.identifier, optional(seq('=', $._ty)),
    ),

    eqtype_spec: $ => seq('eqtype', optional($.tyvar_seq), $.identifier),

    datatype_spec: $ => seq(
      'datatype', optional($.tyvar_seq), $.identifier, '=',
      $.conbind, repeat(seq('|', $.conbind)),
    ),

    datatype_repl_spec: $ => seq('datatype', $.identifier, '=', 'datatype', $.longid),

    exception_spec: $ => seq('exception', $.identifier, optional(seq('of', $._ty))),

    structure_spec: $ => seq('structure', $.identifier, ':', $._sigexp),

    include_spec: $ => seq('include', $._sigexp),

    sharing_spec: $ => seq('sharing', 'type', $.longid, '=', $.longid),

    // ──────────────────────────────────────────────
    // Annotations
    // ──────────────────────────────────────────────

    annotation: $ => seq('@', '[', $.annotation_body, ']'),

    annotation_body: $ => seq(
      field('name', $.identifier),
      optional(seq('(', commaSep1($.identifier), ')')),
    ),

    // ──────────────────────────────────────────────
    // Identifiers and literals
    // ──────────────────────────────────────────────

    identifier: $ => /[a-zA-Z_][a-zA-Z0-9_']*/,

    symbolic_identifier: $ => /[!%&$#+\-/:<=>\?@\\~\^|*]+/,

    longid: $ => prec.left(choice(
      $.identifier,
      seq(repeat1(seq(field('module', $.identifier), '.')), $.identifier),
    )),

    integer_literal: $ => token(choice(
      /~?[0-9]+/,
      /~?0x[0-9a-fA-F]+/,
    )),

    word_literal: $ => token(choice(
      /0w[0-9]+/,
      /0wx[0-9a-fA-F]+/,
    )),

    real_literal: $ => token(choice(
      /~?[0-9]+\.[0-9]+([eE]~?[0-9]+)?/,
      /~?[0-9]+[eE]~?[0-9]+/,
    )),

    string_literal: $ => seq(
      '"',
      repeat(choice(
        $.escape_sequence,
        $.string_content,
      )),
      '"',
    ),

    string_content: $ => token.immediate(prec(-1, /[^"\\]+/)),

    escape_sequence: $ => token.immediate(seq(
      '\\',
      choice(
        /[abtnvfr\\"]/,
        /\^[@-_]/,
        /[0-9]{3}/,
        /u[0-9a-fA-F]{4}/,
        /\s+\\/,
      ),
    )),

    raw_string: $ => token(seq('r"', /[^"]*/, '"')),

    char_literal: $ => seq('#', '"', choice($.escape_sequence, $.char_content), '"'),

    char_content: $ => token.immediate(/[^"\\]/),

    _literal: $ => choice(
      $.integer_literal,
      $.word_literal,
      $.real_literal,
      $.string_literal,
      $.multiline_string,
      $.raw_string,
      $.interpolated_string,
      $.char_literal,
    ),
  },
});
