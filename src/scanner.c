// External scanner for tree-sitter-glyph
// Handles: nested block comments, doc comments, triple-quoted strings.
// `f"…"` is not a token (#3149, ADR-142): `f"x"` is `f` applied to `"x"`.

#include "tree_sitter/parser.h"
#include <string.h>

enum TokenType {
  COMMENT,
  DOC_COMMENT,
  MULTILINE_STRING,
};

// The scanner keeps no state between calls.
void *tree_sitter_glyph_external_scanner_create(void) {
  return NULL;
}

void tree_sitter_glyph_external_scanner_destroy(void *payload) {
  (void)payload;
}

unsigned tree_sitter_glyph_external_scanner_serialize(void *payload, char *buffer) {
  (void)payload;
  (void)buffer;
  return 0;
}

void tree_sitter_glyph_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  (void)payload;
  (void)buffer;
  (void)length;
}

static void advance(TSLexer *lexer) {
  lexer->advance(lexer, false);
}

static void skip_ws(TSLexer *lexer) {
  lexer->advance(lexer, true);
}

// Scan a (possibly nested) block comment: (* ... *)
// Returns true if a complete comment was scanned.
// Sets result_type to COMMENT or DOC_COMMENT.
static bool scan_block_comment(TSLexer *lexer, enum TokenType *result_type) {
  // We've already seen '(' — check for '*'
  if (lexer->lookahead != '*') return false;
  advance(lexer); // consume '*'

  // Check if this is a doc comment: (** but not (**) which is empty)
  bool is_doc = false;
  if (lexer->lookahead == '*') {
    is_doc = true;
    // Don't advance yet — could be end marker (**)
  }

  int depth = 1;
  while (depth > 0 && !lexer->eof(lexer)) {
    if (lexer->lookahead == '(') {
      advance(lexer);
      if (lexer->lookahead == '*') {
        advance(lexer);
        depth++;
      }
    } else if (lexer->lookahead == '*') {
      advance(lexer);
      if (lexer->lookahead == ')') {
        advance(lexer);
        depth--;
      }
    } else {
      advance(lexer);
    }
  }

  *result_type = is_doc ? DOC_COMMENT : COMMENT;
  return depth == 0;
}

// Scan a triple-quoted string: """..."""
static bool scan_triple_string(TSLexer *lexer) {
  // We've seen the first '"' — check for two more
  if (lexer->lookahead != '"') return false;
  advance(lexer); // second "
  if (lexer->lookahead != '"') return false;
  advance(lexer); // third " — opening """ consumed

  // Scan until closing """
  int quote_count = 0;
  while (!lexer->eof(lexer)) {
    if (lexer->lookahead == '"') {
      quote_count++;
      advance(lexer);
      if (quote_count >= 3) {
        return true;
      }
    } else {
      quote_count = 0;
      advance(lexer);
    }
  }
  return false;
}

bool tree_sitter_glyph_external_scanner_scan(
  void *payload,
  TSLexer *lexer,
  const bool *valid_symbols
) {
  (void)payload;

  // Skip whitespace for comment/string detection
  while (lexer->lookahead == ' ' || lexer->lookahead == '\t' ||
         lexer->lookahead == '\r' || lexer->lookahead == '\n') {
    skip_ws(lexer);
  }

  // Block comments: (* ... *)
  if (valid_symbols[COMMENT] || valid_symbols[DOC_COMMENT]) {
    if (lexer->lookahead == '(') {
      lexer->mark_end(lexer);
      advance(lexer);
      enum TokenType result_type;
      if (scan_block_comment(lexer, &result_type)) {
        lexer->mark_end(lexer);
        if (valid_symbols[result_type]) {
          lexer->result_symbol = result_type;
          return true;
        }
        // If doc_comment not valid but comment is, fall back
        if (result_type == DOC_COMMENT && valid_symbols[COMMENT]) {
          lexer->result_symbol = COMMENT;
          return true;
        }
      }
    }
  }

  // Triple-quoted string: """..."""
  if (valid_symbols[MULTILINE_STRING]) {
    if (lexer->lookahead == '"') {
      lexer->mark_end(lexer);
      advance(lexer);
      if (scan_triple_string(lexer)) {
        lexer->mark_end(lexer);
        lexer->result_symbol = MULTILINE_STRING;
        return true;
      }
    }
  }

  return false;
}
